"""Le juge : il note une mesure écrite par le cerveau avec ce que sait un musicien de jazz.

Le cerveau propose plusieurs mesures ; le juge garde la meilleure (serveur.py). Plus tard, ses notes serviront
aussi à l'entraîner. Ce qu'il regarde :
- l'harmonie : les notes de l'accord comptent pleinement, les tensions (un ton au-dessus d'une note de l'accord :
  9e, 11e augmentée, 13e) un peu moins ; une note un demi-ton au-dessus d'une note de l'accord (la « note à
  éviter », comme le Fa sur Do majeur) est pénalisée, surtout sur les temps forts ;
- le registre de l'instrument, et une densité de musicien (pas trois notes par seconde de basse, pas un piano
  qui remplit tout) ; moins de notes encore quand le soliste est très chargé ;
- la contrebasse : une note de l'accord sur les temps 1 et 3, la fondamentale sur le 1 de préférence, et des
  intervalles qu'on peut chanter ;
- le piano : des accords qui bougent peu d'un voicing à l'autre (conduite des voix) ;
- le soliste : des phrases qui respirent (pas deux mesures pleines de suite), un motif repris et varié d'une
  mesure à l'autre (ni tout nouveau, ni recopié), des intervalles qu'on peut chanter.
"""

REGISTRE = {0: (48, 84), 32: (28, 55), 1: (55, 88)}  # piano, contrebasse, piano soliste
DENSITE = {0: (3, 14), 32: (2, 8), 1: (2, 16)}  # notes par mesure


def classe(hauteur: int, accord):
    """'accord', 'tension' ou 'eviter' : le rôle d'une note sur un accord (classes de hauteur, fondamentale d'abord)."""
    pc = hauteur % 12
    if pc in accord:
        return "accord"
    if any((pc - a) % 12 == 1 for a in accord):
        return "eviter"
    return "tension"


def rythme(notes, mesure):
    """Les croches de la mesure où une note commence."""
    return {round(t / (mesure / 8)) for t, _, _ in notes}


def noter(notes, accords, instrument: int, mesure: int, notes_du_soliste: int = 0, precedente=()):
    """notes : [(début, durée, hauteur)…] en centièmes depuis le début de la mesure ; accords : [(début, fin, classes)…]
    pour cette mesure ; mesure : sa durée ; notes_du_soliste : ce que tu as joué dans la dernière mesure ;
    precedente : ce que ce musicien a joué dans la mesure d'avant (mêmes heures, depuis son début).
    Rend une note : plus elle est haute, mieux c'est."""
    if not notes:
        return -1.0
    temps = mesure / 4
    accord_a = lambda t: next((c for d, f, c in accords if d <= t < f), accords[-1][2] if accords else [])
    poids = {"accord": 1.0, "tension": 0.5, "eviter": -1.0}
    harmonie = total = 0.0
    for t, d, h in notes:
        fort = 2.0 if abs(t / temps - round(t / temps)) < 0.12 and round(t / temps) % 2 == 0 else 1.0  # temps 1 et 3
        p = min(d, temps) * fort
        harmonie += poids[classe(h, accord_a(t))] * p
        total += p
    score = 2 * harmonie / total
    bas, haut = REGISTRE[instrument]
    score += sum(bas <= h <= haut for _, _, h in notes) / len(notes)
    lo, hi = DENSITE[instrument]
    if instrument == 0 and notes_du_soliste >= 8:
        hi = max(lo, hi // 2)  # le soliste est chargé : on lui laisse la place
    score -= max(0, lo - len(notes), len(notes) - hi) / 4
    if instrument == 1:
        silences = lambda ns: max([b[0] - (a[0] + a[1]) for a, b in zip(ns, ns[1:])] + [mesure - (ns[-1][0] + ns[-1][1]), ns[0][0]]) if ns else mesure
        if precedente and silences(sorted(notes)) < temps and silences(sorted(precedente)) < temps:
            score -= 0.3  # deux mesures sans respirer
        if precedente:
            a, b = rythme(notes, mesure), rythme(precedente, mesure)
            ressemblance = len(a & b) / len(a | b)
            pareil = [h for _, _, h in sorted(notes)] == [h for _, _, h in sorted(precedente)]
            score += -0.5 if pareil else 0.3 if 0.3 <= ressemblance <= 0.8 else 0  # reprendre l'idée, la varier
        sauts = [abs(b - a) for (_, _, a), (_, _, b) in zip(sorted(notes), sorted(notes)[1:])]
        score -= 0.1 * sum(s > 9 for s in sauts)
    elif instrument == 32:
        un = [h for t, _, h in notes if t < 0.12 * temps]
        if un and accord_a(0) and un[0] % 12 == accord_a(0)[0]:
            score += 0.5  # la fondamentale sur le 1
        sauts = [abs(b - a) for (_, _, a), (_, _, b) in zip(notes, notes[1:])]
        score -= 0.1 * sum(s > 7 for s in sauts)
    else:
        grappes = {}
        for t, _, h in notes:
            grappes.setdefault(round(t / (temps / 2)), []).append(h)
        centres = [sum(g) / len(g) for _, g in sorted(grappes.items())]
        if len(centres) > 1:
            mouvement = sum(abs(b - a) for a, b in zip(centres, centres[1:])) / (len(centres) - 1)
            score -= max(0, mouvement - 5) / 10
    return score


if __name__ == "__main__":
    do_maj7 = [(0, 200, [0, 4, 7, 11])]
    # Piano : un voicing propre (Mi Sol Si Ré) contre un amas qui monte à l'aigu avec des notes à éviter.
    propre = [(0, 50, 64), (0, 50, 67), (0, 50, 71), (0, 50, 74), (100, 50, 64), (100, 50, 67), (100, 50, 71), (100, 50, 74)]
    emballe = [(t, 10, 77 + (t // 6) % 20) for t in range(0, 200, 6)]
    assert noter(propre, do_maj7, 0, 200) > noter(emballe, do_maj7, 0, 200)
    # Contrebasse : Do Mi Sol Si contre Fa Do♯ Fa Do♯ (notes à éviter, sauts).
    walking = [(0, 50, 36), (50, 50, 40), (100, 50, 43), (150, 50, 47)]
    faux = [(0, 50, 41), (50, 50, 49), (100, 50, 41), (150, 50, 49)]
    assert noter(walking, do_maj7, 32, 200) > noter(faux, do_maj7, 32, 200)
    # Un soliste chargé : un piano qui en fait autant perd des points.
    dense = [(t, 20, 64 + (t // 25) % 3 * 3) for t in range(0, 200, 25)] * 2
    assert noter(dense, do_maj7, 0, 200, notes_du_soliste=12) < noter(dense, do_maj7, 0, 200)
    # Soliste : un motif varié vaut mieux que la même phrase recopiée.
    motif = [(0, 25, 72), (25, 25, 74), (50, 50, 76), (150, 50, 79)]
    varie = [(0, 25, 74), (25, 25, 76), (50, 50, 79), (150, 50, 76)]
    assert noter(varie, do_maj7, 1, 200, precedente=motif) > noter(motif, do_maj7, 1, 200, precedente=motif)
    print("juge : tout est juste")
