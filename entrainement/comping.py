"""Les rythmes de comping des vrais pianistes : dans les 41 h de trios de la Jazz Trio Database, chaque mesure de
main gauche est relevée (où tombent les accords, combien de temps ils sont tenus), et les rythmes qui reviennent
le plus sont écrits dans src/comping.json pour le piano de l'appli (piano.ts). Les notes restent aux règles :
seul le rythme vient des pianistes.

    uv run python comping.py
"""

import csv
import json
from collections import Counter

import usine
from reseau import APPLI

SORTIE = APPLI / "src" / "comping.json"
MINIMUM = 8  # un rythme doit revenir au moins autant de fois pour être gardé


def place(t, temps):
    """L'heure t en temps de la mesure (0 à 4), arrondie à la croche : 0 sur le temps, 0,5 sur le « et »
    (swingué, donc souvent aux deux tiers du temps) ; juste avant un temps, c'est ce temps (une anticipation)."""
    for b in range(4):
        if temps[b] <= t < temps[b + 1]:
            f = (t - temps[b]) / (temps[b + 1] - temps[b])
            return b + (0 if f < 0.25 else 0.5 if f < 0.85 else 1)
    return None


def rythmes():
    compte, mesures = Counter(), 0
    for dossier in sorted(p for p in usine.JTD.iterdir() if p.is_dir()):
        if json.loads((dossier / "metadata.json").read_text(encoding="utf-8")).get("time_signature") != 4:
            continue
        temps = []
        for ligne in csv.DictReader(open(dossier / "beats.csv", encoding="utf-8")):
            try:
                temps.append((float(ligne["beats"]), float(ligne["metre_auto"])))
            except ValueError:
                pass
        notes = [(round(usine.CH * a), round(usine.CH * d), h, v) for a, d, h, v in usine.notes_midi(dossier / "piano_midi.mid")]
        _, gauche = usine.mains(notes)
        # Les attaques d'accord : au moins deux notes de la main gauche ensemble (à 35 ms près).
        attaques, i = [], 0
        while i < len(gauche):
            j = i
            while j + 1 < len(gauche) and gauche[j + 1][0] - gauche[i][0] <= 3:
                j += 1
            if j > i:
                attaques.append((gauche[i][0] / usine.CH, sum(n[1] for n in gauche[i:j + 1]) / (j + 1 - i) / usine.CH))
            i = j + 1
        heures = [t for t, _ in temps]
        for k, (t, place_dans_mesure) in enumerate(temps[:-4]):
            if place_dans_mesure != 1.0 or temps[k + 4][1] != 1.0:
                continue
            mesure = heures[k:k + 5]
            par_temps = (mesure[4] - mesure[0]) / 4
            motif = []
            for a, d in attaques:
                p = place(a, mesure)
                if p is not None and p < 4 and (not motif or motif[-1][0] != p):
                    motif.append((p, max(0.5, min(4 - p, round(2 * d / par_temps) / 2))))
            mesures += 1
            compte[tuple(motif)] += 1
    return compte, mesures


if __name__ == "__main__":
    compte, mesures = rythmes()
    gardes = sorted(((list(map(list, m)), n) for m, n in compte.items() if m and n >= MINIMUM), key=lambda x: (len(x[0]), -x[1]))
    SORTIE.write_text(json.dumps([{"motif": m, "fois": n} for m, n in gardes]), encoding="utf-8")
    print(f"{mesures} mesures relevées, {compte[()]} sans accord ; {len(gardes)} rythmes gardés "
          f"(au moins {MINIMUM} fois), qui couvrent {sum(n for _, n in gardes) / mesures:.0%} des mesures.")
    for m, n in sorted(gardes, key=lambda x: -x[1])[:12]:
        print(f"{n:5d} × {m}")
