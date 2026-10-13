"""Le batteur-agent : apprend à jouer sur 13,6 h de vrais batteurs (Groove MIDI Dataset, CC BY 4.0).

Chaque temps est une grille de 12 pas (triolets et doubles croches) pour 11 voix de batterie. Pour
chaque case, le batteur dit s'il frappe, à quelle nuance, et avec quel petit décalage (le swing et le
placement humain). Il joue temps après temps, en se souvenant de ce qu'il vient de jouer.

Il reçoit aussi une intention pour la mesure : énergie, densité de ponctuations, cymbale qui tient le
tempo (ride ou charleston), break ou non. Ici, l'intention est mesurée sur ce que le vrai batteur a joué ;
dans l'appli, c'est la « tête » du batteur qui la choisit, mesure après mesure.

    uv run python batteur.py preparer    # fichiers MIDI → donnees/batteur.npz
    uv run python batteur.py entrainer   # entraîne sur la carte graphique, note, exporte vers public/modeles/
"""

import csv
import json
import math
import os
import sys
import time
from pathlib import Path

import mido
import numpy as np
import torch
import torch.nn.functional as F

from reseau import APPLI, Agent, exporter

DONNEES = Path(os.environ.get("JAMIA_DONNEES", Path(os.environ.get("LOCALAPPDATA", Path.home())) / "jam-ia" / "donnees"))
GROOVE = DONNEES / "groove" / "groove"  # groove-v1.0.0-midionly.zip, décompressé dans donnees/groove

PAS = 12  # pas par temps : triolets (0, 4, 8) et doubles croches (0, 3, 6, 9)
VOIX = ["grosse caisse", "caisse claire", "cercle", "charleston fermé", "charleston pied",
        "charleston ouvert", "ride", "cloche", "crash", "tom aigu", "tom grave"]
V = len(VOIX)
CASES = V * PAS
# Notes MIDI de la batterie Roland TD-11 du Groove MIDI Dataset → nos voix.
NOTE_VERS_VOIX = {36: 0, 38: 1, 40: 1, 37: 2, 42: 3, 22: 3, 44: 4, 46: 5, 26: 5, 51: 6, 59: 6, 53: 7,
                  49: 8, 55: 8, 57: 8, 52: 8, 48: 9, 50: 9, 45: 10, 47: 10, 43: 10, 58: 10}
STYLES = ["jazz", "swing", "binaire", "funk", "monde"]
FAMILLE = {"jazz": "jazz", "blues": "swing", "neworleans": "swing", "gospel": "swing",
           "rock": "binaire", "pop": "binaire", "punk": "binaire", "country": "binaire", "dance": "binaire",
           "funk": "funk", "soul": "funk", "hiphop": "funk",
           "latin": "monde", "afrocuban": "monde", "afrobeat": "monde", "highlife": "monde",
           "middleeastern": "monde", "reggae": "monde"}
TENUES = ["ride", "charleston", "charleston ouvert", "autre"]
PONCTUATIONS = [0, 1, 2, 9, 10]  # grosse caisse, caisse claire, cercle, toms : ce qui dialogue
# Conditions d'un temps : temps dans la mesure (4), tempo (1), style (5),
# intention de la mesure (énergie, densité, tenue ×4, break, pied sur 2 et 4), mesure dans la phrase de 8 (8).
CONDITIONS = 4 + 1 + len(STYLES) + 2 + len(TENUES) + 1 + 1 + 8
ENTREES = 3 * CASES + CONDITIONS
SORTIES = 3 * CASES
ENERGIE = 3 * CASES + 4 + 1 + len(STYLES)  # place de l'énergie dans les entrées


def lire_midi(chemin: Path):
    """Coups (temps, voix, nuance 0-1). Les batteurs jouaient au clic : un temps MIDI = un temps.
    Chaque batteur joue un peu devant ou derrière le clic (de -27 à +17 ms selon les batteurs) :
    on recale le morceau pour que ses coups sur les temps tombent en moyenne sur le temps."""
    mid = mido.MidiFile(chemin)
    coups = []
    for piste in mid.tracks:
        t = 0
        for m in piste:
            t += m.time
            if m.type == "note_on" and m.velocity > 0 and m.note in NOTE_VERS_VOIX:
                coups.append((t / mid.ticks_per_beat, NOTE_VERS_VOIX[m.note], m.velocity / 127))
    ecarts = [p - round(p) for p, v, _ in coups if v in (0, 4, 6) and abs(p - round(p)) < 0.2]
    recalage = float(np.median(ecarts)) if len(ecarts) >= 8 else 0.0
    return [(p - recalage, v, f) for p, v, f in coups]


def famille(style: str):
    """Famille de jeu : le jazz-funk et la fusion jouent droit, on les range avec le funk."""
    if style in ("jazz/funk", "jazz/fusion", "jazz/linear"):
        return "funk"
    return FAMILLE[style.split("/")[0]]


def en_grille(coups, nb_temps: int):
    """→ frappe, nuance, décalage (en pas, de -0,5 à 0,5), chacun de forme (temps, voix, pas)."""
    frappe = np.zeros((nb_temps, V, PAS), np.float32)
    nuance = np.zeros_like(frappe)
    decalage = np.zeros_like(frappe)
    for pos, v, f in coups:
        q = round(pos * PAS)
        b, s = divmod(q, PAS)
        if 0 <= b < nb_temps and f > nuance[b, v, s]:
            frappe[b, v, s], nuance[b, v, s], decalage[b, v, s] = 1, f, pos * PAS - q
    return frappe, nuance, decalage


def intentions(frappe, nuance, est_un_break: bool):
    """Pour chaque mesure : énergie, densité, tenue (indice dans TENUES), break, pied.
    Break : une mesure chargée (au moins 4 ponctuations) d'un enregistrement de break, ou une mesure
    bien plus chargée que le reste du morceau avec des toms.
    Pied : le charleston au pied sur le 2 ou le 4 (le pied gauche du batteur de jazz)."""
    nb = len(frappe) // 4
    coups = frappe[:nb * 4].reshape(nb, 4, V, PAS).sum((1, 3))
    habituel = np.median(coups.sum(1)) if nb else 0
    res = []
    for m in range(nb):
        fr, nu = frappe[4 * m:4 * m + 4], nuance[4 * m:4 * m + 4]
        n = fr.sum()
        energie = float(nu.sum() / n) if n else 0.0
        densite = min(1.0, float(fr[:, PONCTUATIONS].sum()) / 16)
        tenue_coups = [fr[:, [6, 7]].sum(), fr[:, 3].sum(), fr[:, 5].sum()]
        tenue = int(np.argmax(tenue_coups)) if max(tenue_coups) >= 3 else 3
        ponctue = coups[m, PONCTUATIONS].sum()
        brk = (est_un_break and ponctue >= 4) or (coups[m, [9, 10]].sum() >= 3 and n >= 1.4 * habituel)
        pied = fr[[1, 3], 4, :2].sum() + fr[[0, 2], 4, 11].sum() > 0  # au temps, ou juste avant
        res.append((energie, densite, tenue, float(brk), float(pied)))
    return res


def conditions(nb_temps: int, bpm: float, style: str, intent, premiere_place: int = 0):
    """premiere_place : place de la première mesure dans la phrase de 8 (0 à 7)."""
    c = np.zeros((nb_temps, CONDITIONS), np.float32)
    for t in range(nb_temps):
        m = t // 4
        energie, densite, tenue, brk, pied = intent[m]
        k = 0
        c[t, t % 4] = 1; k += 4
        c[t, k] = (bpm - 120) / 60; k += 1
        c[t, k + STYLES.index(style)] = 1; k += len(STYLES)
        c[t, k], c[t, k + 1] = energie, densite; k += 2
        c[t, k + int(tenue)] = 1; k += len(TENUES)
        c[t, k], c[t, k + 1] = brk, pied; k += 2
        c[t, k + (premiere_place + m) % 8] = 1
    return c


def morceau(info: dict, frappe, nuance, decalage, intent, premiere_place: int = 0):
    nb_temps = len(frappe)
    return {**info, "grille": np.concatenate([frappe, nuance, decalage], axis=1).reshape(nb_temps, SORTIES),
            "conditions": conditions(nb_temps, info["bpm"], info["style"], intent, premiere_place),
            "intentions": np.array(intent, np.float32)}


def preparer():
    lignes = list(csv.DictReader(open(GROOVE / "info.csv", encoding="utf-8")))
    bruts, ignores = [], 0
    for l in lignes:
        if l["time_signature"] != "4-4":
            ignores += 1
            continue
        coups = lire_midi(GROOVE / l["midi_filename"])
        if not coups:
            continue
        nb_temps = 4 * math.ceil((max(p for p, _, _ in coups) + 0.5) / 4)
        info = {"style": famille(l["style"]), "sous_style": l["style"], "bpm": float(l["bpm"]), "type": l["beat_type"],
                "split": l["split"], "batteur": l["drummer"]}
        bruts.append((info, *en_grille(coups, nb_temps)))
    morceaux = []
    for info, fr, nu, de in bruts:
        intent = intentions(fr, nu, info["type"] == "fill")
        # Un break joué seul est placé en fin de phrase : sa dernière mesure est la 8e.
        premiere = (8 - len(intent) % 8) % 8 if info["type"] == "fill" else 0
        morceaux.append(morceau(info, fr, nu, de, intent, premiere))
    # Breaks en situation : chaque break est aussi glissé en fin de phrase dans un groove du même batteur
    # et de la même famille, avec 4 mesures de groove après (seulement pour l'entraînement).
    rng = np.random.default_rng(0)
    grooves = [b for b in bruts if b[0]["type"] == "beat" and b[0]["split"] == "train"]
    places = 0
    for info, fr, nu, de in bruts:
        if info["type"] != "fill" or info["split"] != "train":
            continue
        n_break = len(fr) // 4
        avant = 8 - n_break % 8 if n_break % 8 else 8
        voisins = [g for g in grooves if g[0]["batteur"] == info["batteur"] and g[0]["style"] == info["style"]
                   and abs(g[0]["bpm"] / info["bpm"] - 1) < 0.2 and len(g[1]) >= 4 * (avant + 4)]
        for _ in range(min(2, len(voisins))):
            g = voisins[rng.integers(len(voisins))]
            debut = 8 * int(rng.integers(0, (len(g[1]) // 4 - avant - 4) // 8 + 1))
            a, b = 4 * (debut + avant), 4 * (debut + avant + 4)
            colle = [np.concatenate([x[4 * debut:a], y[:4 * n_break], x[a:b]]) for x, y in zip(g[1:], (fr, nu, de))]
            intent = (intentions(colle[0][:4 * avant], colle[1][:4 * avant], False)
                      + intentions(fr, nu, True) + intentions(colle[0][-16:], colle[1][-16:], False))
            morceaux.append(morceau({**g[0], "type": "break en situation"}, *colle, intent))
            places += 1
    np.save(DONNEES / "batteur.npy", np.array(morceaux, dtype=object), allow_pickle=True)
    print(f"{len(bruts)} morceaux en 4/4 ({ignores} autres mesures ignorés), {places} breaks remis en situation")
    resume(morceaux)


def reperes_jazz(morceaux):
    """Déciles 1, 5 et 9 de l'énergie et de la densité des vrais batteurs de jazz, à la ride, hors breaks :
    la tête du batteur s'en sert pour viser des intentions réalistes."""
    i = np.concatenate([x["intentions"] for x in morceaux if x["style"] == "jazz"])
    b = np.concatenate([x["intentions"] for x in morceaux if x["style"] in ("jazz", "swing")])
    b = b[b[:, 3] == 1]
    i = i[(i[:, 2] == 0) & (i[:, 3] == 0)]
    return {"energie": np.percentile(i[:, 0], [10, 50, 90]).round(3).tolist(),
            "densite": np.percentile(i[:, 1], [10, 50, 90]).round(3).tolist(),
            "break": {"energie": round(float(np.median(b[:, 0])), 3), "densite": round(float(np.median(b[:, 1])), 3)}}


def resume(morceaux):
    for s in STYLES:
        m = [x for x in morceaux if x["style"] == s]
        temps = sum(len(x["grille"]) for x in m)
        heures = sum(len(x["grille"]) * 60 / x["bpm"] for x in m) / 3600
        print(f"  {s:8s} {len(m):4d} morceaux, {temps // 4:6d} mesures, {heures:5.2f} h")
    jazz = np.concatenate([x["intentions"] for x in morceaux if x["style"] == "jazz"])
    print("  jazz : tenue", {TENUES[i]: int((jazz[:, 2] == i).sum()) for i in range(len(TENUES))},
          " breaks", int(jazz[:, 3].sum()), " repères à la ride", reperes_jazz(morceaux))


def entrees_de(grille, cond):
    """Entrées de chaque temps : la grille du temps précédent (zéros au début) + les conditions du temps."""
    precedente = np.concatenate([np.zeros((1, SORTIES), np.float32), grille[:-1]])
    return np.concatenate([precedente, cond], axis=1)


def fenetres(morceaux, longueur, rng):
    """Découpe chaque morceau en fenêtres de `longueur` temps, départ sur une barre de mesure au hasard."""
    res = []
    for m in morceaux:
        x, y = entrees_de(m["grille"], m["conditions"]), m["grille"]
        n = len(y)
        debut = int(rng.integers(0, 4)) * 4 if n > longueur else 0
        for d in range(debut, max(1, n - 3), longueur):
            xs, ys = x[d:d + longueur], y[d:d + longueur]
            masque = np.zeros(longueur, np.float32)
            masque[:len(ys)] = 1
            pad = longueur - len(ys)
            res.append((np.pad(xs, ((0, pad), (0, 0))), np.pad(ys, ((0, pad), (0, 0))), masque))
    return res


def perte(sortie, y, masque):
    n = CASES
    frappe, nuance, decalage = y[..., :n], y[..., n:2 * n], y[..., 2 * n:]
    bce = F.binary_cross_entropy_with_logits(sortie[..., :n], frappe, reduction="none").sum(-1)
    err_nuance = ((torch.sigmoid(sortie[..., n:2 * n]) - nuance) ** 2 * frappe).sum(-1)
    err_decalage = ((0.5 * torch.tanh(sortie[..., 2 * n:]) - decalage) ** 2 * frappe).sum(-1)
    return ((bce + err_nuance + err_decalage) * masque).sum() / masque.sum()


def evaluer(agent, morceaux, appareil):
    """Perte et justesse des coups (F1) en écoutant la vraie partie temps par temps."""
    agent.eval()
    tp = fp = fn = 0
    total, poids = 0.0, 0
    with torch.no_grad():
        for m in morceaux:
            x = torch.tensor(entrees_de(m["grille"], m["conditions"]), device=appareil)[None]
            y = torch.tensor(m["grille"], device=appareil)[None]
            sortie, _ = agent(x)
            total += perte(sortie, y, torch.ones(1, y.shape[1], device=appareil)).item() * y.shape[1]
            poids += y.shape[1]
            pred = sortie[0, :, :CASES] > 0
            vrai = y[0, :, :CASES] > 0.5
            tp += (pred & vrai).sum().item(); fp += (pred & ~vrai).sum().item(); fn += (~pred & vrai).sum().item()
    agent.train()
    return total / poids, 2 * tp / max(1, 2 * tp + fp + fn)


def entrainer(epoques=30, memoire=256, etages=2, longueur=64, lot=32):
    morceaux = list(np.load(DONNEES / "batteur.npy", allow_pickle=True))
    app, val, test = ([m for m in morceaux if m["split"] == s] for s in ("train", "validation", "test"))
    appareil = "cuda" if torch.cuda.is_available() else "cpu"
    torch.manual_seed(0)
    rng = np.random.default_rng(0)
    agent = Agent(ENTREES, memoire, etages, SORTIES, abandon=0.2).to(appareil)
    opt = torch.optim.AdamW(agent.parameters(), lr=2e-3, weight_decay=1e-4)
    etapes = epoques * math.ceil(len(fenetres(app, longueur, rng)) / lot)
    plan = torch.optim.lr_scheduler.OneCycleLR(opt, max_lr=2e-3, total_steps=etapes)
    meilleur, debut = (math.inf, None, 0), time.time()
    for e in range(epoques):
        f = fenetres(app, longueur, rng)
        ordre = rng.permutation(len(f))
        for i in range(0, len(f), lot):
            paquet = [f[j] for j in ordre[i:i + lot]]
            x, y, masque = (torch.tensor(np.stack(c), device=appareil) for c in zip(*paquet))
            # Tout un passage joué un peu plus doux ou plus fort : le batteur apprend toutes les nuances.
            facteur = torch.empty(x.shape[0], 1, 1, device=appareil).uniform_(0.8, 1.2)
            x[..., CASES:2 * CASES] = (x[..., CASES:2 * CASES] * facteur).clamp(max=1)
            y[..., CASES:2 * CASES] = (y[..., CASES:2 * CASES] * facteur).clamp(max=1)
            x[..., ENERGIE] = (x[..., ENERGIE] * facteur[..., 0]).clamp(max=1)
            sortie, _ = agent(x)
            p = perte(sortie, y, masque)
            opt.zero_grad()
            p.backward()
            torch.nn.utils.clip_grad_norm_(agent.parameters(), 1.0)
            opt.step()
            plan.step()
        perte_val, f1_val = evaluer(agent, val, appareil)
        if perte_val < meilleur[0]:
            meilleur = (perte_val, {k: v.detach().clone() for k, v in agent.state_dict().items()}, e)
        print(f"époque {e + 1:3d}  perte {p.item():7.3f}  validation {perte_val:7.3f}  coups justes {f1_val:.3f}"
              f"  ({time.time() - debut:.0f} s)", flush=True)
        if e - meilleur[2] >= 8:  # plus de progrès sur les morceaux de validation : il apprendrait par cœur
            break
    agent.load_state_dict(meilleur[1])
    perte_test, f1_test = evaluer(agent, test, appareil)
    perte_jazz, f1_jazz = evaluer(agent, [m for m in test if m["style"] == "jazz"], appareil)
    print(f"test : perte {perte_test:.3f}, coups justes {f1_test:.3f} (jazz : {f1_jazz:.3f})")
    exporter(agent.cpu().eval(), APPLI / "public" / "modeles", "batteur", {
        "pas": PAS, "voix": VOIX, "styles": STYLES, "tenues": TENUES,
        "conditions": ["temps dans la mesure ×4", "tempo (bpm-120)/60", "style ×5", "énergie", "densité",
                       "tenue ×4", "break", "pied sur 2 et 4", "mesure dans la phrase de 8 ×8"],
        "jazz": reperes_jazz(morceaux),
        "donnees": "Groove MIDI Dataset (Google Magenta), CC BY 4.0 : magenta.tensorflow.org/datasets/groove",
        "resultats": {"coups justes (F1, test)": round(f1_test, 3), "dont jazz": round(f1_jazz, 3),
                      "perte test": round(perte_test, 3), "époques": meilleur[2] + 1},
    })
    print("exporté : public/modeles/batteur.json et batteur.bin")


def exemple():
    """Conditions de 8 mesures variées, que src/batteur.test.ts compare à celles de l'appli."""
    intent = [(0.3 + 0.05 * m, 0.1 * m, m % len(TENUES), float(m % 3 == 2), float(m % 2 == 0)) for m in range(8)]
    c = conditions(32, 150, "jazz", intent)
    (APPLI / "src" / "batteur.exemple.json").write_text(json.dumps({
        "bpm": 150, "intentions": intent, "conditions": c.round(6).tolist()}), encoding="utf-8")
    print("exemple écrit")


if __name__ == "__main__":
    {"preparer": preparer, "entrainer": entrainer, "exemple": exemple}[sys.argv[1]]()
