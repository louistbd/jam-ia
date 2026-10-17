"""L'oreille de l'usine audio : dans un enregistrement, trouver les temps, et relever la ligne de contrebasse
(une fois la contrebasse séparée du reste par Demucs). Rien à télécharger : seulement du calcul.

- Les temps : on repère chaque attaque (le son qui monte d'un coup), on cherche l'écart qui revient le plus
  souvent (le tempo), puis la suite de temps réguliers qui tombe le mieux sur les attaques.
- La basse : pour chaque centième de seconde, on cherche la période du son (méthode YIN, de Cheveigné et
  Kawahara, 2002), donc sa hauteur ; une note, c'est une suite de centièmes à la même hauteur.

    uv run python oreille.py verifier   # sur un trio fabriqué dont on connaît les notes : tempo et basse retrouvés ?
"""

import sys

import numpy as np

PAS = 0.01  # secondes entre deux analyses


def trames(x, taux: int, taille: int):
    """Des tranches de `taille` échantillons, une par centième, la tranche i centrée sur i centièmes."""
    pas = round(PAS * taux)
    x = np.pad(x, (taille // 2, taille - taille // 2))
    n = 1 + max(0, len(x) - taille) // pas
    return np.lib.stride_tricks.sliding_window_view(x, taille)[::pas][:n]


def attaques(x, taux: int):
    """La force des attaques, centième par centième : ce qui monte d'un coup dans chaque bande du spectre."""
    spectre = np.log1p(100 * np.abs(np.fft.rfft(trames(x, taux, 2048) * np.hanning(2048), axis=1)))
    montee = np.maximum(0, np.diff(spectre, axis=0)).sum(1)
    montee -= np.convolve(montee, np.ones(50) / 50, "same")  # on retire le fond, qui varie lentement
    return np.concatenate([[0], np.maximum(0, montee)])


def temps(x, taux: int, bpm_min=60, bpm_max=240):
    """Les heures des temps (en secondes) et le tempo, d'après les attaques (méthode d'Ellis, 2007)."""
    force = attaques(x, taux)
    auto = np.correlate(force, force, "full")[len(force) - 1:]
    ecarts = np.arange(round(60 / bpm_max / PAS), round(60 / bpm_min / PAS) + 1)
    poids = np.exp(-0.5 * (np.log2(ecarts * PAS / 0.5) / 1.0) ** 2)  # on préfère autour de 120 à la noire
    # Le temps revient à 1, 2, 3 et 4 temps d'écart : sans cela, le charleston sur 2 et 4 ferait choisir la blanche.
    peigne = sum(auto[np.minimum(k * ecarts, len(auto) - 1)] for k in range(1, 5))
    periode = ecarts[np.argmax(peigne * poids)]
    # Chaque centième garde le meilleur temps précédent, à une période près (un peu plus ou moins coûte).
    score, avant = force.astype(float).copy(), np.full(len(force), -1)
    fenetre = np.arange(-2 * periode, -periode // 2)
    cout = -100 * np.log(-fenetre / periode) ** 2
    for i in range(len(force)):
        j = i + fenetre
        ok = j >= 0
        if ok.any():
            k = np.argmax(score[j[ok]] + cout[ok] * force.mean())
            score[i] += score[j[ok][k]] + cout[ok][k] * force.mean()
            avant[i] = j[ok][k]
    i = len(force) - 1 - np.argmax(score[::-1][:periode])  # le dernier temps
    suite = []
    while i >= 0:
        suite.append(i)
        i = avant[i]
    return np.array(suite[::-1]) * PAS, 60 / (periode * PAS)


def yin(tranches, taille: int):
    """YIN, tranche par tranche : à chaque décalage, l'écart entre le son et lui-même décalé, normalisé.
    Par paquets de 512 tranches, pour qu'un morceau de 5 minutes tienne en mémoire."""
    n = 1 << int(np.ceil(np.log2(2 * len(tranches[0]))))
    for i in range(0, len(tranches), 512):
        f = tranches[i:i + 512].astype(np.float64)
        f -= f.mean(1, keepdims=True)
        auto = np.fft.irfft(np.fft.rfft(f, n, axis=1) * np.conj(np.fft.rfft(f[:, :taille], n, axis=1)), n, axis=1)[:, :taille]
        carres = np.cumsum(f ** 2, 1)
        debuts = np.concatenate([np.zeros((len(f), 1)), carres[:, :-1]], 1)
        ecart = carres[:, [taille - 1]] + carres[:, taille - 1:2 * taille - 1] - debuts[:, :taille] - 2 * auto
        ecart[:, 1:] *= np.arange(1, taille) / np.maximum(np.cumsum(ecart[:, 1:], 1), 1e-12)
        ecart[:, 0] = 1
        yield from ecart


def basse(x, taux: int, plus_bas=38.0, plus_haut=400.0, seuil=0.3, duree_min=0.06):
    """Les notes de la contrebasse : [(début en s, durée en s, hauteur MIDI)]."""
    taille = int(2 * taux / plus_bas)  # deux périodes de la note la plus grave
    tranches = trames(x, taux, 2 * taille)
    energie = np.concatenate([np.sqrt(np.mean(tranches[i:i + 512] ** 2, 1)) for i in range(0, len(tranches), 512)])
    plus_court, plus_long = int(taux / plus_haut), int(taux / plus_bas)
    hauteurs = np.full(len(tranches), -1)
    for i, e in enumerate(yin(tranches, taille)):
        if energie[i] < 0.05 * energie.max():
            continue
        sous = np.flatnonzero(e[plus_court:plus_long] < seuil)
        if not len(sous):
            continue
        t = sous[0] + plus_court
        while t + 1 < plus_long and e[t + 1] < e[t]:
            t += 1
        # La contrebasse a souvent un fondamental faible : un creux bien plus net une période plus loin
        # veut dire qu'on a pris l'octave du dessus.
        if 2 * t + 2 < plus_long:
            double = 2 * t - 2 + np.argmin(e[2 * t - 2:2 * t + 3])
            if e[double] < 0.6 * e[t]:
                t = double
        if 0 < t < taille - 1:  # le creux exact, entre deux échantillons
            a, b, c = e[t - 1:t + 2]
            t = t + 0.5 * (a - c) / (a - 2 * b + c or 1)
        if t > 0:
            hauteurs[i] = round(69 + 12 * np.log2(taux / t / 440))
    # Une note commence à une attaque et garde la hauteur la plus entendue juste après (la tranche centrée sur
    # l'attaque entend encore la note d'avant : on commence à la lire 60 ms plus loin).
    force = attaques(x, taux)[:len(hauteurs)]
    seuil_attaque = 0.25 * np.percentile(force, 99)
    pics = []
    for i in range(1, len(force) - 1):
        if force[i] > seuil_attaque and force[i] >= force[i - 1] and force[i] > force[i + 1]:
            if pics and i - pics[-1] < 8:  # deux attaques à moins de 80 ms : la plus forte
                if force[i] > force[pics[-1]]:
                    pics[-1] = i
            else:
                pics.append(i)
    notes = []
    for a, b in zip(pics, pics[1:] + [len(hauteurs)]):
        lues = hauteurs[min(a + 6, b - 3):min(b, a + 30)]
        lues = lues[lues >= 0]
        if len(lues) < 3:
            continue
        m = int(np.bincount(lues).argmax())
        fin = a + np.flatnonzero(hauteurs[a:b] == m)[-1] + 1
        if (fin - a) * PAS >= duree_min:
            notes.append((a * PAS, (fin - a) * PAS, m))
    return notes


def profils(x, taux: int, temps):
    """Pour chaque temps, le poids de chacune des 12 notes (Do, Do#, Ré…) entre 55 et 2000 Hz : de quoi deviner
    l'accord (usine.accord_de). Chaque profil est ramené à un total de 1 ; un temps muet reste à zéro."""
    sortie = []
    for debut, fin in zip(temps, temps[1:]):
        bout = x[int(debut * taux):int(fin * taux)]
        spectre = np.abs(np.fft.rfft(bout * np.hanning(len(bout)))) ** 2
        f = np.fft.rfftfreq(len(bout), 1 / taux)
        garde = (f > 55) & (f < 2000)
        classe = np.round(69 + 12 * np.log2(f[garde] / 440)).astype(int) % 12
        p = np.bincount(classe, spectre[garde], 12)
        sortie.append(p / p.sum() if p.sum() > 1e-9 else p)
    return np.array(sortie)


def verifier():
    """Un trio fabriqué (les sons de l'appli, une salle) dont on connaît chaque note : l'oreille les retrouve ?"""
    import tempfile
    from pathlib import Path

    import cerveau as c
    import langage as L
    from anticipation.vocab import NOTE_OFFSET

    rng = np.random.default_rng(1)
    tempo, mesures = 140, 16
    s = 60 / tempo
    cs = lambda t: round(100 * t * s)
    ev, vraies = [], []
    for b in range(4 * mesures):
        ev += L.note(cs(b), 20, L.BATTERIE, 51)
        if b % 2:
            ev += L.note(cs(b), 10, L.BATTERIE, 44) + L.note(cs(b + 2 / 3), 15, L.BATTERIE, 51)
        h = int(rng.choice([31, 33, 34, 36, 38, 40, 41, 43, 45, 46]))
        vraies.append((b * s, h % 24 + 28))  # le rendu replie la contrebasse ainsi (cerveau.rendre)
        ev += L.note(cs(b), cs(0.9), L.CONTREBASSE, h)
        if b % 4 in (1, 3):
            for p in rng.choice(range(55, 72), 3, replace=False):
                ev += L.note(cs(b + 0.5), cs(0.4), L.PIANO, int(p))
    dossier = Path(tempfile.mkdtemp())
    contrebasse = [v for i in range(0, len(ev), 3) if (ev[i + 2] - NOTE_OFFSET) // 128 == L.CONTREBASSE for v in ev[i:i + 3]]
    c.rendre(ev, dossier / "trio.wav", 4 * mesures * s + 1)
    c.rendre(contrebasse, dossier / "basse.wav", 4 * mesures * s + 1)  # ce que Demucs rendra, en mieux
    x = c.lire(dossier / "trio.wav")
    t, bpm = temps(x, c.TAUX)
    proches = [np.min(np.abs(t - b * s)) for b in range(4, 4 * mesures - 4)]
    sur_le_temps = np.mean(np.array(proches) < 0.05)
    print(f"Tempo trouvé {bpm:.1f} (vrai {tempo}) ; {100 * sur_le_temps:.0f} % des vrais temps retrouvés à 50 ms près.")
    notes = basse(c.lire(dossier / "basse.wav"), c.TAUX)
    justes = sum(any(abs(d - v) < 0.07 and abs(h - m) % 12 == 0 for d, _, m in notes) for v, h in vraies)
    exactes = sum(any(abs(d - v) < 0.07 and h == m for d, _, m in notes) for v, h in vraies)
    print(f"Basse : {len(notes)} notes relevées pour {len(vraies)} jouées ; {100 * exactes / len(vraies):.0f} % exactes, "
          f"{100 * justes / len(vraies):.0f} % à l'octave près.")
    assert abs(bpm - tempo) / tempo < 0.03 and sur_le_temps > 0.9, "les temps ne sont pas retrouvés"
    assert exactes / len(vraies) > 0.7 and justes / len(vraies) > 0.9, "la basse n'est pas retrouvée"
    import usine
    grille = [(5, "m7"), (10, "7"), (3, "maj7"), (8, "maj7")]  # Fa-7, Sib7, Mibmaj7, Labmaj7 : une mesure chacun
    ev = []
    for m, (racine, type_) in enumerate(grille):
        for i, n in enumerate(L.TYPES[type_]):
            ev += L.note(cs(4 * m), cs(3.9), L.PIANO, 55 + (racine + n - 7) % 12 + (12 if i > 1 else 0))
        ev += L.note(cs(4 * m), cs(1.8), L.CONTREBASSE, 24 + (racine - 4) % 12)  # rendu : hauteur % 24 + 28, donc la fondamentale
    c.rendre(ev, dossier / "accords.wav", 16 * s + 1)
    p = profils(c.lire(dossier / "accords.wav"), c.TAUX, np.arange(17) * s)
    trouves = [usine.accord_de(p[4 * m:4 * m + 4].sum(0)) for m in range(len(grille))]
    print(f"Accords : {trouves} (joués : {grille})")
    assert sum(a == b for a, b in zip(trouves, grille)) >= 3, "les accords ne sont pas retrouvés"
    print("L'oreille entend juste.")


if __name__ == "__main__":
    if sys.argv[1:2] == ["verifier"]:
        verifier()
