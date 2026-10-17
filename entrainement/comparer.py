"""Écoute à l'aveugle : deux versions du cerveau jouent le même extrait (16 mesures d'un morceau tiré au sort), tirées au
sort en A et B. Tu dis laquelle tu préfères, puis on te dit qui était qui. Chaque avis s'ajoute à
%USERPROFILE%\\jam-ia\\essais\\ecoutes.json : c'est ton oreille qui juge les versions, pas seulement l'examen.

    uv run python comparer.py            # les deux dernières versions (par exemple v1 et v2)
    uv run python comparer.py v0 v2      # deux versions au choix (v0 : le modèle de Stanford tel quel)
"""

import json
import os
import random
import sys
from datetime import datetime

import cerveau as c
import serveur
from atelier import appli_ouverte
from direct import BASE, MODELES

ECOUTES = c.ESSAIS / "ecoutes.json"


def comparer(a: str, b: str, choisir=input):
    if appli_ouverte():
        sys.exit("L'appli tourne encore (la fenêtre « Cerveau du groupe ») : ferme-la d'abord.")
    paire = random.sample([a, b], 2)
    titre = random.choice(list(c.MORCEAUX))  # un morceau au hasard : une version peut briller sur l'un et pas l'autre
    extraits = []
    for lettre, v in zip("AB", paire):
        print(f"{lettre} : l'extrait se prépare…")
        mp3, _ = serveur.essai(BASE if v == "v0" else MODELES / v, f"aveugle-{lettre}", titre)
        mp3.with_suffix(".mid").unlink(missing_ok=True)  # son nom ne trahit rien, mais le MIDI ne sert pas ici
        extraits.append(mp3.name)
    print(f"\nÉcoute les deux, dans l'ordre que tu veux, dans {c.ESSAIS} : {extraits[0]} et {extraits[1]}")
    if os.name == "nt":
        os.startfile(c.ESSAIS)
    choix = ""
    while choix not in ("A", "B", "="):
        choix = choisir("Tu préfères A ou B ? (= si c'est pareil) ").strip().upper()
    prefere = {"A": paire[0], "B": paire[1], "=": "pareil"}[choix]
    print(f"A était {paire[0]}, B était {paire[1]}." + ("" if choix == "=" else f" Tu as préféré {prefere}."))
    ecoutes = json.loads(ECOUTES.read_text(encoding="utf-8")) if ECOUTES.exists() else []
    ecoutes.append({"date": f"{datetime.now():%d/%m/%Y %H:%M}", "morceau": titre, "A": paire[0], "B": paire[1], "prefere": prefere})
    ECOUTES.write_text(json.dumps(ecoutes, ensure_ascii=False, indent=2), encoding="utf-8")
    return prefere


if __name__ == "__main__":
    versions = ["v0"] + sorted((p.name for p in MODELES.glob("v*") if p.name[1:].isdigit()), key=lambda v: int(v[1:]))
    a, b = sys.argv[1:3] if len(sys.argv) >= 3 else versions[-2:]
    for v in (a, b):
        if v not in versions:
            sys.exit(f"La version {v} n'existe pas (disponibles : {', '.join(versions)}).")
    comparer(a, b)
