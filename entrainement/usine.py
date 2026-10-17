"""L'usine à données : transforme les enregistrements gratuits déjà sur l'ordi en exemples pour le cerveau.

Deux sources, chacune pour un musicien du groupe :
- Jazz Trio Database (1 294 extraits de vrais trios, 44 h ; le piano relevé note à note par ordinateur) :
  la main droite du pianiste tient le rôle du soliste, sa main gauche (l'accompagnement) est ce que le
  cerveau apprend à jouer au piano. Les accords sont déduits des notes, demi-mesure par demi-mesure.
- Weimar Jazz Database (456 solos de grands soufflants, relevés à la main, avec l'accord et la note de
  contrebasse de chaque temps) : le cerveau apprend la contrebasse, avec la grille et le soliste.
  La note de basse y a été relevée automatiquement : on ne garde que les solos dont la ligne est crédible.
- Les solos eux-mêmes : les 456 solos de la Weimar Jazz Database et la main droite des pianistes des trios.
  Le cerveau y apprend un troisième rôle, le soliste : inventer une phrase sur une grille.
Les morceaux en 3/4 sont écartés (l'appli joue en 4/4). Chaque morceau est aussi transposé dans trois
autres tonalités tirées au hasard, pour que le cerveau connaisse les douze. Un morceau sur vingt est mis
de côté (un sur huit pour les solos), jamais appris : c'est sur eux qu'on note le cerveau.

Sortie, dans %USERPROFILE%\\jam-ia\\donnees\\cerveau : exemples.npy et validation.npy (des exemples de
1 024 jetons), leurs rôles (0 piano, 1 contrebasse) et rapport.json.

    uv run python usine.py              # ne refait rien si c'est déjà fait
    uv run python usine.py --refaire
    uv run python usine.py verifier     # vérifie la séparation des mains et la lecture des accords
"""

import csv
import hashlib
import json
import math
import random
import sqlite3
import sys
import time
from bisect import bisect_right

import mido
import numpy as np
from tqdm import tqdm

import langage as L
from reseau import DONNEES

JTD = DONNEES / "jtd" / "jazz-trio-database-v02"
WJAZZD = DONNEES / "wjazzd" / "wjazzd.db"
SORTIE = DONNEES / "cerveau"
VERSION = 4  # à changer quand la fabrication change : les exemples seront refaits
TRANSPOSITIONS = 3
BASSE_CREDIBLE = 0.75  # part des notes de basse dans l'accord, ou à un ton au plus de la note suivante
CH = 100  # centièmes de seconde : l'unité de temps du modèle
ROLES = {L.PIANO: 0, L.CONTREBASSE: 1, L.SOLO: 2}
# Ce que tolère chaque type d'accord sans le contredire (9e, 11e, 13e…), comme dans l'appli (harmonie.ts).
TENSIONS = {"maj7": [2, 6, 9], "6": [2], "7": [1, 2, 3, 6, 8, 9], "m7": [2, 5, 9], "m6": [2, 5], "m(maj7)": [2, 5],
            "m7♭5": [2, 5, 8], "dim7": [2, 5, 8, 11], "7sus4": [2, 9]}


class Morceau:
    """Un morceau, avant d'être écrit dans la langue du modèle (heures en centièmes de seconde)."""

    def __init__(self, nom, instrument, notes, accords, solo, mesures, fin, rare=False, transpositions=TRANSPOSITIONS):
        self.nom, self.instrument = nom, instrument
        self.rare = rare  # une source peu fournie : on en garde plus pour l'examen (un sur huit)
        self.transpositions = transpositions
        self.notes = notes  # [(t, duree, hauteur)…] : ce que joue le musicien appris
        self.accords = accords  # [(t, duree, classes de hauteur)…] : la grille
        self.solo = solo  # [(t, duree, hauteur, mesure)…] : le soliste
        self.mesures = mesures  # heure du début de chaque mesure
        self.fin = fin

    def jetons(self, transposition=0):
        ev = [x for t, d, h in self.notes for x in L.note(t, d, self.instrument, h + transposition)]
        grille = [(t, d, [(pc + transposition) % 12 for pc in classes]) for t, d, classes in self.accords]
        solo = [(t, d, h + transposition, m) for t, d, h, m in self.solo]
        debut = lambda m: self.mesures[m] if 0 <= m < len(self.mesures) else None
        return L.morceau(ev, L.guide(grille) + L.soliste(solo, debut), self.fin)

    def transposable(self, s):
        bas, haut = {L.PIANO: (21, 108), L.CONTREBASSE: (28, 67), L.SOLO: (40, 100)}[self.instrument]
        return all(bas <= h + s <= haut for _, _, h in self.notes)


# ---------- Jazz Trio Database : le piano ----------

def notes_midi(chemin):
    """[(début s, durée s, hauteur, vélocité)…], triées."""
    notes, ouvertes, t = [], {}, 0.0
    for msg in mido.MidiFile(chemin):
        t += msg.time
        if msg.type == "note_on" and msg.velocity > 0:
            ouvertes.setdefault(msg.note, []).append((t, msg.velocity))
        elif msg.type in ("note_on", "note_off") and ouvertes.get(msg.note):
            debut, v = ouvertes[msg.note].pop(0)
            notes.append((debut, t - debut, msg.note, v))
    return sorted(notes)


def mains(notes):
    """Sépare la main droite (la ligne du soliste) de l'accompagnement.

    Des notes attaquées ensemble (à 35 ms près) forment une grappe. Sa note du haut est la ligne si elle
    dépasse le Mi du milieu et se détache de l'accord (une quarte au moins au-dessus de la suivante) ;
    le reste est l'accompagnement. Deux notes hautes à l'octave sont la ligne doublée. Une note seule est la
    ligne à partir du Ré du milieu. C'est une approximation : un pianiste joue parfois des accords serrés
    à la main droite."""
    droite, gauche, i = [], [], 0
    while i < len(notes):
        j = i
        while j + 1 < len(notes) and notes[j + 1][0] - notes[i][0] <= 3:  # centièmes de seconde
            j += 1
        grappe = sorted(notes[i:j + 1], key=lambda n: n[2])
        haut = grappe[-1]
        if len(grappe) == 1:
            (droite if haut[2] >= 62 else gauche).append(haut)
        elif len(grappe) == 2 and grappe[0][2] >= 60 and haut[2] - grappe[0][2] >= 10:
            droite += grappe
        elif haut[2] >= 64 and (haut[2] - grappe[-2][2] >= 5 or (len(grappe) == 2 and haut[2] >= 67)):
            droite.append(haut)
            gauche += grappe[:-1]
        else:
            gauche += grappe
        i = j + 1
    return droite, gauche


def accord_de(profil):
    """L'accord (fondamentale, type) dont les notes expliquent le mieux un profil de 12 poids ; None si silence."""
    if sum(profil) < 0.05:
        return None
    meilleur, score_max = None, -math.inf
    for racine in range(12):
        for type_, notes in L.TYPES.items():
            dans = {(racine + n) % 12 for n in notes}
            tension = {(racine + n) % 12 for n in TENSIONS[type_]}
            score = sum(profil[pc] if pc in dans else -0.2 * profil[pc] if pc in tension else -0.7 * profil[pc]
                        for pc in range(12))
            if score > score_max + 1e-9:
                meilleur, score_max = (racine, type_), score
    return meilleur


def accords_estimes(notes, gauche, segments):
    """La grille déduite du piano : un accord par segment (demi-mesure), l'accompagnement compté double.
    Un segment presque muet garde l'accord d'avant ; deux segments pareils n'en font qu'un."""
    accompagnement = set(gauche)
    grille, avant = [], None
    for debut, fin in segments:
        profil = [0.0] * 12
        for n in notes[bisect_right(notes, (debut - 400,)):bisect_right(notes, (fin,))]:  # tenues de 4 s au plus
            recouvre = min(n[0] + n[1], fin) - max(n[0], debut)
            if recouvre > 0:
                profil[n[2] % 12] += recouvre / CH * n[3] / 64 * (2 if n in accompagnement else 1)
        accord = accord_de(profil) or avant
        if accord is None:
            continue
        if grille and grille[-1][2] == accord and grille[-1][1] == debut:
            grille[-1][1] = fin
        else:
            grille.append([debut, fin, accord])
        avant = accord
    return [(debut, fin - debut, sorted({(r + n) % 12 for n in L.TYPES[t]})) for debut, fin, (r, t) in grille]


def morceaux_jtd():
    for dossier in sorted(p for p in JTD.iterdir() if p.is_dir()):
        infos = json.loads((dossier / "metadata.json").read_text(encoding="utf-8"))
        if infos.get("time_signature") != 4:
            yield dossier.name, "en 3/4"
            continue
        temps = []
        for ligne in csv.DictReader(open(dossier / "beats.csv", encoding="utf-8")):
            try:
                temps.append((float(ligne["beats"]), float(ligne["metre_auto"])))
            except ValueError:
                pass
        mesures = [t for t, place in temps if place == 1.0]
        notes = notes_midi(dossier / "piano_midi.mid")
        if len(mesures) < 8 or len(notes) < 100:
            yield dossier.name, "trop court"
            continue
        t0 = mesures[0]
        notes = [(round(CH * (a - t0)), round(CH * d), h, v) for a, d, h, v in notes if a >= t0]
        mesures = [round(CH * (t - t0)) for t in mesures]
        temps = [round(CH * (t - t0)) for t, _ in temps if t >= t0]
        # Segments : deux temps (demi-mesure) dans une mesure de 4 temps, sinon la mesure entière.
        segments = []
        for a, b in zip(mesures, mesures[1:]):
            dedans = [t for t in temps if a <= t < b]
            segments += [(a, dedans[2]), (dedans[2], b)] if len(dedans) == 4 else [(a, b)]
        droite, gauche = mains(notes)
        accords = accords_estimes(notes, gauche, segments)
        mesure_de = lambda t: bisect_right(mesures, t) - 1
        yield Morceau(dossier.name, L.PIANO, [(a, d, h) for a, d, h, _ in gauche], accords,
                      [(a, d, h, mesure_de(a)) for a, d, h, _ in droite], mesures, mesures[-1])
        # Le même pianiste en soliste : sa main droite, sur la grille (une seule autre tonalité : il y en a beaucoup).
        yield Morceau(dossier.name, L.SOLO, [(a, d, h) for a, d, h, _ in droite], accords, [], mesures, mesures[-1],
                      transpositions=1)


# ---------- Weimar Jazz Database : la contrebasse ----------

RACINES = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}


def lire_accord(etiquette):
    """« Bb7 », « C-7 », « Ebj7 », « Am7b5 », « Fsus7 »… → (fondamentale, type) ; None si pas d'accord.
    Mêmes règles que outils/wjazzd.mjs."""
    if not etiquette or etiquette == "NC" or etiquette[0] not in RACINES:
        return None
    alteration = etiquette[1:2] if etiquette[1:2] in ("b", "#") else ""
    racine = (RACINES[etiquette[0]] + {"b": 11, "#": 1, "": 0}[alteration]) % 12
    q = etiquette[1 + len(alteration):].split("/")[0]
    for debut, type_ in (("m7b5", "m7♭5"), ("o", "dim7"), ("-j", "m(maj7)"), ("-6", "m6"), ("-", "m7"),
                         ("sus", "7sus4"), ("j", "maj7"), ("6", "6"), ("7", "7"), ("+7", "7"), ("9", "7"), ("13", "7")):
        if q.startswith(debut):
            return racine, type_
    return (racine, "maj7") if q == "" or q.startswith("+") else None


def credibilite(temps):
    """Part des notes de basse dans l'accord, ou à un ton au plus de la note suivante (une approche)."""
    bonnes = total = 0
    for i, (_, _, accord, basse) in enumerate(temps):
        if basse is None or accord is None:
            continue
        total += 1
        suivante = temps[i + 1][3] if i + 1 < len(temps) else None
        dans = (basse - accord[0]) % 12 in L.TYPES[accord[1]]
        bonnes += dans or (suivante is not None and 0 < abs(suivante - basse) <= 2)
    return bonnes / total if total > 50 else 0


def morceaux_wjazzd():
    db = sqlite3.connect(WJAZZD)
    for melid, interprete, titre, signature in db.execute("select melid, performer, title, signature from solo_info"):
        nom = f"{interprete} - {titre} ({melid})"
        if signature != "4/4":
            yield nom, "pas en 4/4"
            continue
        temps, accord = [], None
        for onset, mesure, place, etiquette, basse in db.execute(
                "select onset, bar, beat, chord, bass_pitch from beats where melid = ? order by onset", (melid,)):
            if etiquette == "NC":
                accord = None
            elif etiquette:
                accord = lire_accord(etiquette) or accord
            temps.append((onset, (mesure, place), accord, round(basse) if basse and basse > 0 else None))
        credible = credibilite(temps) >= BASSE_CREDIBLE
        if not credible:
            yield nom, "ligne de basse peu crédible (le solo est gardé)"
        t0 = temps[0][0]
        c = lambda t: round(CH * (t - t0))
        fin_de = lambda i: temps[i + 1][0] if i + 1 < len(temps) else temps[i][0] + (temps[i][0] - temps[i - 1][0])
        # La basse : une note par temps ; la même note sur deux temps de suite est une blanche.
        basse = []
        for i, (onset, _, _, h) in enumerate(temps):
            if h is None:
                continue
            if basse and basse[-1][2] == h and basse[-1][3] == i - 1 and not basse[-1][4]:
                basse[-1][1] = c(fin_de(i)) - basse[-1][0]
                basse[-1][3], basse[-1][4] = i, True
            else:
                basse.append([c(onset), c(fin_de(i)) - c(onset), h, i, False])
        # La grille : un accord dure jusqu'au changement suivant.
        accords = []
        for i, (onset, _, a, _) in enumerate(temps):
            if accords and accords[-1][2] == a:
                accords[-1][1] = c(fin_de(i)) - accords[-1][0]
            else:
                accords.append([c(onset), c(fin_de(i)) - c(onset), a])
        accords = [(t, d, sorted({(a[0] + n) % 12 for n in L.TYPES[a[1]]})) for t, d, a in accords if a]
        debuts = {m: onset for onset, (m, place), _, _ in temps if place == 1}
        premiere = min(debuts)
        mesures = [c(debuts[m]) if m in debuts else None for m in range(premiere, max(debuts) + 1)]
        solo = [(c(onset), max(1, round(CH * duree)), round(hauteur), mesure - premiere)
                for onset, duree, hauteur, mesure in db.execute(
                    "select onset, duration, pitch, bar from melody where melid = ? order by onset", (melid,))
                if onset >= t0 and mesure is not None and mesure >= premiere]
        fin = c(fin_de(len(temps) - 1))
        if credible:
            yield Morceau(nom, L.CONTREBASSE, [(t, d, h) for t, d, h, _, _ in basse], accords, solo, mesures, fin, rare=True)
        yield Morceau(nom, L.SOLO, [(t, d, h) for t, d, h, _ in solo], accords, [], mesures, fin, rare=True)


def morceaux_jamendo():
    """Les enregistrements passés par l'usine audio (usine_audio.py), s'il y en a."""
    import usine_audio
    yield from usine_audio.morceaux()


# ---------- L'usine ----------

class Pile:
    """Exemples d'un rôle, découpés au fil de l'eau (les morceaux mis bout à bout)."""

    def __init__(self):
        self.reste, self.exemples, self.ecartes = [], [], 0

    def ajouter(self, flux):
        self.reste += flux
        n = len(self.reste) // 1023 * 1023
        if n:
            exemples, ecartes = L.decouper(self.reste[:n])
            self.reste = self.reste[n:]
            self.exemples += [np.array(e, np.uint16) for e in exemples]
            self.ecartes += ecartes


def de_cote(m):
    """Quelques morceaux, toujours les mêmes, ne sont jamais appris : ils servent à l'examen. Un trio sur
    vingt ; un solo sur huit, car les solos sont moins nombreux."""
    return int(hashlib.md5(m.nom.encode()).hexdigest(), 16) % (8 if m.rare else 20) == 0


def fabriquer():
    random.seed(0)
    piles = {(role, examen): Pile() for role in ROLES for examen in (False, True)}
    rapport = {"version": VERSION, "date": time.strftime("%d/%m/%Y %H:%M"), "sources": {}}
    for source, morceaux, total in (("Jazz Trio Database (piano)", morceaux_jtd, 2 * sum(1 for p in JTD.iterdir() if p.is_dir())),
                                    ("Weimar Jazz Database (contrebasse)", morceaux_wjazzd, 2 * 456),
                                    ("Jamendo (contrebasse séparée par Demucs)", morceaux_jamendo, None)):
        compte = {"gardés": 0, "heures": 0.0, "notes apprises": {}, "écartés": {}}
        vus = set()
        for m in tqdm(morceaux(), total=total, desc=source, unit=" morceau"):
            if isinstance(m, tuple):
                compte["écartés"][m[1]] = compte["écartés"].get(m[1], 0) + 1
                continue
            examen = de_cote(m)
            if m.nom not in vus:  # un morceau compte une fois, même s'il sert à plusieurs rôles
                vus.add(m.nom)
                compte["gardés"] += 1
                compte["heures"] += m.fin / CH / 3600
            role = ["piano", "contrebasse", "soliste"][ROLES[m.instrument]]
            compte["notes apprises"][role] = compte["notes apprises"].get(role, 0) + len(m.notes)
            pile = piles[(m.instrument, examen)]
            pile.ajouter(m.jetons())
            if not examen:
                possibles = [s for s in range(-5, 7) if s and m.transposable(s)]
                for s in random.sample(possibles, min(m.transpositions, len(possibles))):
                    pile.ajouter(m.jetons(s))
        compte["heures"] = round(compte["heures"], 1)
        rapport["sources"][source] = compte
    SORTIE.mkdir(parents=True, exist_ok=True)
    for examen, fichier in ((False, "exemples"), (True, "validation")):
        exemples, roles = [], []
        for role, numero in ROLES.items():
            pile = piles[(role, examen)]
            exemples += pile.exemples
            roles += [numero] * len(pile.exemples)
        np.save(SORTIE / f"{fichier}.npy", np.stack(exemples))
        np.save(SORTIE / f"{fichier}-roles.npy", np.array(roles, np.uint8))
        rapport[fichier] = {"piano": roles.count(0), "contrebasse": roles.count(1), "soliste": roles.count(2),
                            "écartés (plus de 100 s)": sum(piles[(r, examen)].ecartes for r in ROLES)}
    (SORTIE / "rapport.json").write_text(json.dumps(rapport, ensure_ascii=False, indent=2), encoding="utf-8")
    return rapport


def a_jour():
    try:
        rapport = json.loads((SORTIE / "rapport.json").read_text(encoding="utf-8"))
        return rapport if rapport["version"] == VERSION and (SORTIE / "exemples.npy").exists() else None
    except (OSError, ValueError, KeyError):
        return None


def verifier():
    # Main gauche en accord (Mi Sol Si), main droite en ligne au-dessus, et une octave haute à droite.
    notes = sorted([(0, 50, 52, 60), (1, 50, 55, 60), (2, 50, 59, 60), (0, 20, 72, 80),
                    (25, 20, 74, 80), (50, 20, 64, 70), (51, 20, 76, 70)])
    droite, gauche = mains(notes)
    assert [n[2] for n in sorted(gauche)] == [52, 55, 59], gauche
    assert sorted(n[2] for n in droite) == [64, 72, 74, 76], droite
    # Accords : Do maj7 sans fondamentale (Mi Sol Si Ré) reste un accord de la famille, Sol7 (Fa Si Mi La) aussi.
    profil = lambda *pcs: [1.0 if pc in pcs else 0.0 for pc in range(12)]
    assert accord_de(profil(4, 7, 11, 2)) in ((4, "m7"), (7, "6"), (0, "maj7"), (7, "maj7")), accord_de(profil(4, 7, 11, 2))
    assert accord_de(profil(0, 4, 7, 10)) == (0, "7")
    assert accord_de(profil(9, 0, 4, 7)) in ((9, "m7"), (0, "6"))
    assert accord_de([0.0] * 12) is None
    assert lire_accord("Bb7") == (10, "7") and lire_accord("C-7") == (0, "m7") and lire_accord("F#m7b5") == (6, "m7♭5")
    assert lire_accord("Ebj7911#") == (3, "maj7") and lire_accord("NC") is None and lire_accord("Bsus") == (11, "7sus4")
    print("usine : tout est juste")


if __name__ == "__main__":
    if sys.argv[1:] == ["verifier"]:
        verifier()
    elif "--refaire" not in sys.argv and (deja := a_jour()):
        print("Les exemples sont déjà prêts (", deja["date"], ") : rien à refaire.")
    else:
        print(json.dumps(fabriquer(), ensure_ascii=False, indent=2))
