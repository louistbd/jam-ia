"""Les mains des pianistes : dans les 41 h de trios de la Jazz Trio Database, chaque demi-mesure d'accompagnement
(la main gauche de Kenny Barron, Bill Evans, Keith Jarrett, Oscar Peterson…) est relevée telle qu'elle a été jouée :
les notes de l'accord, leur placement exact par rapport aux temps (le swing, le jeu en avance ou en arrière), leur
durée et leur toucher. Chaque fragment est rangé avec l'accord sur lequel il a été joué, écrit par rapport à sa
fondamentale : l'appli (piano.ts) le rejoue transposé sur ta grille. Seuls les fragments dont les notes vont avec
l'accord sont gardés.

    uv run python mains.py      # écrit src/mains.json
"""

import csv
import json
import random
from bisect import bisect_left

import langage as L
import usine
from reseau import APPLI

SORTIE = APPLI / "src" / "mains.json"
PAR_TYPE = 1500  # fragments gardés au plus par type d'accord (le fichier reste léger)
JUSTES = 0.9  # part des notes dans l'accord ou ses tensions


def comping(notes):
    """Un accompagnement de pianiste derrière un soliste : des accords (au moins deux notes ensemble, trois en
    moyenne : deux notes seules sonnent maigre derrière un sax), quatre
    attaques au plus par demi-mesure, une seule main (une dixième d'écart au plus… et un peu de marge), et pas de
    fondamentale en bas (la contrebasse la joue déjà)."""
    attaques = []
    for p, _, h, _ in sorted(notes):
        if attaques and p - attaques[-1][0] < 0.08:
            attaques[-1][1].append(h)
        else:
            attaques.append((p, [h]))
    return (all(len(a) >= 2 for _, a in attaques) and len(notes) >= 3 * len(attaques) and len(attaques) <= 4
            and max(h for _, _, h, _ in notes) - min(h for _, _, h, _ in notes) <= 19
            and min(h for _, _, h, _ in notes) % 12 != 0)


def fragments():
    """[(type, [(placement en temps, durée en temps, hauteur par rapport à la fondamentale, toucher 0 à 1)…])…]"""
    sortie = []
    for dossier in sorted(p for p in usine.JTD.iterdir() if p.is_dir()):
        if json.loads((dossier / "metadata.json").read_text(encoding="utf-8")).get("time_signature") != 4:
            continue
        temps = []
        for ligne in csv.DictReader(open(dossier / "beats.csv", encoding="utf-8")):
            try:
                temps.append((float(ligne["beats"]), float(ligne["metre_auto"])))
            except ValueError:
                pass
        notes = sorted((a, d, h, v) for a, d, h, v in usine.notes_midi(dossier / "piano_midi.mid"))
        _, gauche = usine.mains([(round(usine.CH * a), round(usine.CH * d), h, v) for a, d, h, v in notes])
        gauche = sorted((a / usine.CH, d / usine.CH, h, v) for a, d, h, v in gauche)
        heures = [t for t, _ in temps]
        for k in range(len(temps) - 4):
            if temps[k][1] not in (1.0, 3.0):  # une demi-mesure commence sur le 1 ou le 3
                continue
            b = heures[k:k + 3]
            par_temps = (b[2] - b[0]) / 2
            if not 0.2 < par_temps < 1.5:
                continue
            # Les notes de la demi-mesure, un peu en avance comprise (un accord poussé juste avant le temps).
            debut, fin = b[0] - 0.12 * par_temps, b[2] - 0.12 * par_temps
            dedans = gauche[bisect_left(gauche, (debut,)):bisect_left(gauche, (fin,))]
            if len(dedans) < 2:
                continue
            # L'accord : toutes les notes qui sonnent dans la demi-mesure (les deux mains), la main gauche comptée double.
            profil = [0.0] * 12
            for a, d, h, v in notes[bisect_left(notes, (b[0] - 4,)):bisect_left(notes, (b[2],))]:
                recouvre = min(a + d, b[2]) - max(a, b[0])
                if recouvre > 0:
                    profil[h % 12] += recouvre * v / 64
            for a, d, h, v in dedans:
                profil[h % 12] += max(0.0, min(a + d, b[2]) - max(a, b[0])) * v / 64
            accord = usine.accord_de(profil)
            if accord is None:
                continue
            racine, type_ = accord
            permises = {(racine + n) % 12 for n in L.TYPES[type_] + usine.TENSIONS[type_]}
            if sum(h % 12 in permises for _, _, h, _ in dedans) < JUSTES * len(dedans):
                continue
            if not comping([(a, d, h - racine, v) for a, d, h, v in dedans]):
                continue
            place = lambda t: (t - b[0]) / par_temps if t < b[1] else 1 + (t - b[1]) / (b[2] - b[1])
            sortie.append((type_, [(round(place(a), 3), round(min(d / par_temps, 2.0), 2), h - racine, round(v / 127, 2))
                                   for a, d, h, v in dedans]))
    return sortie


if __name__ == "__main__":
    random.seed(0)
    tous = fragments()
    par_type = {}
    for type_, notes in tous:
        par_type.setdefault(type_, []).append(notes)
    banque = {t: random.sample(f, min(PAR_TYPE, len(f))) for t, f in par_type.items()}
    SORTIE.write_text(json.dumps(banque, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"{len(tous)} demi-mesures d'accompagnement gardées ; par type d'accord : "
          + ", ".join(f"{t} {len(f)}" for t, f in sorted(par_type.items(), key=lambda x: -len(x[1]))))
    print(f"src/mains.json : {SORTIE.stat().st_size // 1024} Ko")
