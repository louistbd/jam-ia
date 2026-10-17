"""L'usine audio : de vrais enregistrements de jazz sous licence libre deviennent des données pour le cerveau.

Pour chaque morceau :
1. on le télécharge depuis Jamendo (musique sous licence Creative Commons), choisi dans la liste publique
   MTG-Jamendo (Bogdanov et coll., 2019) : du jazz acoustique avec contrebasse, piano ou batterie ;
2. Demucs (Défossez, licence MIT) sépare la contrebasse, la batterie et « le reste » (piano, souffleurs) ;
3. l'oreille (oreille.py) trouve les temps sur la batterie, relève la ligne de contrebasse et entend les accords ;
4. le contrôle qualité dit s'il est gardé : tempo régulier, contrebasse bien présente, une note par temps
   environ (le jeu walking), dans le registre de la contrebasse.
Tout se range dans %USERPROFILE%\\jam-ia\\donnees\\jamendo ; le bilan est dans rapport.md.

    uv run python usine_audio.py        # 50 morceaux (reprend où il en était)
    uv run python usine_audio.py 10     # 10 morceaux seulement
"""

import csv
import json
import sys
import time
import urllib.request
from collections import Counter

import numpy as np
import soundfile as sf

import oreille
from reseau import DONNEES

DOSSIER = DONNEES / "jamendo"
LISTE = "https://raw.githubusercontent.com/MTG/mtg-jamendo-dataset/master/data/raw_30s_cleantags.tsv"
SON = "https://prod-1.storage.jamendo.com/?trackid={}&format=mp32"
EXCLUS = ("electro", "hiphop", "lounge", "chillout", "pop", "rock", "ambient", "funk", "drummachine", "synthesizer",
          "computer", "voice", "easylistening", "soundtrack", "nujazz", "triphop", "acid", "dance", "house", "downtempo",
          "reggae", "fusion")  # essayé : le « nu jazz » et l'« electro jazz » ne marchent pas sur les temps


def choisir(nombre: int):
    """Du jazz acoustique avec contrebasse, de 1 min 30 à 10 min, dix morceaux au plus par artiste (la liste en compte peu)."""
    liste = DOSSIER / "raw_30s_cleantags.tsv"
    if not liste.exists():
        urllib.request.urlretrieve(LISTE, liste)
    par_artiste, choisis = Counter(), []
    with liste.open(encoding="utf-8") as f:
        for ligne in csv.reader(f, delimiter="\t"):
            if ligne[0] == "TRACK_ID":
                continue
            tags = " ".join(ligne[5:])
            if ("genre---jazz" in tags and ("instrument---bass" in tags or "instrument---doublebass" in tags)
                    and ("instrument---piano" in tags or "instrument---drums" in tags)
                    and not any(x in tags for x in EXCLUS) and 90 < float(ligne[4]) < 600 and par_artiste[ligne[1]] < 10):
                par_artiste[ligne[1]] += 1
                choisis.append(int(ligne[0].removeprefix("track_")))
    return choisis[:nombre]


def analyser(numero: int, separateur):
    """Sépare, écoute, et juge un morceau ; rend sa fiche."""
    mp3 = DOSSIER / f"{numero}.mp3"
    if not mp3.exists():
        urllib.request.urlretrieve(SON.format(numero), mp3)
    import torch
    x, taux = sf.read(mp3, dtype="float32", always_2d=True)
    _, pistes = separateur.separate_tensor(torch.from_numpy(x.T.copy()), taux)
    taux = separateur.samplerate
    mono = {k: v.mean(0).cpu().numpy() for k, v in pistes.items()}
    temps, bpm = oreille.temps(mono["drums"], taux)
    notes = oreille.basse(mono["bass"], taux)
    duree = len(mono["bass"]) / taux
    energie = {k: float(np.sqrt(np.mean(v ** 2))) for k, v in mono.items()}
    ecarts = np.diff(temps)
    fiche = {
        "numero": numero, "duree": round(duree), "tempo": round(bpm, 1),
        "regularite": round(float(np.std(ecarts) / np.mean(ecarts)), 3),  # 0 : métronome
        "presence_basse": round(energie["bass"] / sum(energie.values()), 3),
        "notes_par_temps": round(len(notes) / max(1, len(temps)), 2),
        "registre": round(float(np.mean([28 <= m <= 60 for _, _, m in notes])) if notes else 0, 2),
        "notes": notes, "temps": [round(float(t), 2) for t in temps],
        # Les 12 notes entendues à chaque temps (piano, souffleurs et basse) : de quoi deviner les accords.
        "profils": np.round(oreille.profils(mono["other"] + mono["bass"], taux, temps), 3).tolist(),
    }
    fiche["verdict"] = juger(fiche)
    return fiche


def juger(f):
    """Gardé, ou la raison pour laquelle il est écarté."""
    if f["regularite"] > 0.08:
        return "écarté : tempo irrégulier (rubato, ou batterie absente)"
    if f["presence_basse"] < 0.12:
        return "écarté : contrebasse trop discrète"
    if not 0.5 <= f["notes_par_temps"] <= 1.6:
        return "écarté : la basse ne marche pas sur les temps"
    if f["registre"] < 0.8:
        return "écarté : notes hors du registre de la contrebasse"
    return "gardé"


def morceaux():
    """Les fiches de l'usine audio, prêtes pour usine.py : la contrebasse relevée, sur les accords entendus.
    Le temps 1 est celui où les accords changent le plus souvent ; un accord par demi-mesure (4/4 supposé)."""
    import langage as L
    import usine
    for chemin in sorted(DOSSIER.glob("*.json")):
        f = json.loads(chemin.read_text(encoding="utf-8"))
        nom = f"Jamendo {f['numero']}"
        if f["verdict"] != "gardé" or "profils" not in f:
            yield nom, f["verdict"].removeprefix("écarté : ") if f["verdict"] != "gardé" else "pas d'accords relevés"
            continue
        temps, profils = np.array(f["temps"]), np.array(f["profils"])
        par_temps = [usine.accord_de(profils[max(0, i - 1):i + 1].sum(0)) for i in range(len(profils))]
        changements = [i for i in range(1, len(par_temps)) if par_temps[i] != par_temps[i - 1]]
        un = max(range(4), key=lambda p: sum(i % 4 == p for i in changements))
        t0 = temps[un]
        c = lambda t: round(usine.CH * (t - t0))
        accords = []
        for i in range(un, len(profils) - 1, 2):
            a = usine.accord_de(profils[i:i + 2].sum(0)) or (accords[-1][2] if accords else None)
            if a is None:
                continue
            if accords and accords[-1][2] == a:
                accords[-1][1] = c(temps[i + 2]) - accords[-1][0]
            else:
                accords.append([c(temps[i]), c(temps[i + 2]) - c(temps[i]), a])
        accords = [(t, d, sorted({(a[0] + n) % 12 for n in L.TYPES[a[1]]})) for t, d, a in accords]
        notes = [(c(debut), max(1, round(usine.CH * duree)), h) for debut, duree, h in f["notes"] if debut >= t0]
        mesures = [c(t) for t in temps[un::4]]
        yield usine.Morceau(nom, L.CONTREBASSE, notes, accords, [], mesures, c(temps[-1]), rare=True)


def fabriquer(nombre=50):
    from demucs.api import Separator
    DOSSIER.mkdir(parents=True, exist_ok=True)
    separateur = Separator("htdemucs")
    fiches = []
    for i, numero in enumerate(choisir(nombre)):
        sortie = DOSSIER / f"{numero}.json"
        if sortie.exists() and "profils" in (fiche := json.loads(sortie.read_text(encoding="utf-8"))):
            fiches.append(fiche)
            continue
        t0 = time.time()
        try:
            fiche = analyser(numero, separateur)
        except Exception as e:  # un morceau introuvable ou illisible n'arrête pas l'usine
            print(f"{i + 1:2d}. {numero} : {e}")
            continue
        sortie.write_text(json.dumps(fiche), encoding="utf-8")
        fiches.append(fiche)
        print(f"{i + 1:2d}. {numero} : {fiche['tempo']} à la noire, {len(fiche['notes'])} notes de basse, "
              f"{fiche['verdict']} ({time.time() - t0:.0f} s)")
    gardes = [f for f in fiches if f["verdict"] == "gardé"]
    raisons = Counter(f["verdict"] for f in fiches if f["verdict"] != "gardé")
    lignes = ["# L'usine audio : bilan", "",
              f"{len(fiches)} morceaux de jazz (Jamendo, Creative Commons) passés par Demucs et l'oreille ; "
              f"**{len(gardes)} gardés**, {sum(f['duree'] for f in gardes) / 3600:.1f} h de contrebasse relevée.", ""]
    lignes += [f"- {n} {raison}" for raison, n in raisons.most_common()]
    lignes += ["", "| Morceau | Durée | Tempo | Régularité | Présence de la basse | Notes par temps | Verdict |",
               "| --- | --- | --- | --- | --- | --- | --- |"]
    lignes += [f"| [{f['numero']}](https://www.jamendo.com/track/{f['numero']}) | {f['duree'] // 60} min {f['duree'] % 60:02d} | "
               f"{f['tempo']} | {f['regularite']} | {f['presence_basse']} | {f['notes_par_temps']} | {f['verdict']} |" for f in fiches]
    (DOSSIER / "rapport.md").write_text("\n".join(lignes) + "\n", encoding="utf-8")
    print("\n".join(lignes[:6 + len(raisons)]))


if __name__ == "__main__":
    fabriquer(int(sys.argv[1]) if len(sys.argv) > 1 else 50)
