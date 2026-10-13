"""Premier essai du « cerveau » du groupe : l'Anticipatory Music Transformer de Stanford (Apache 2.0),
appris sur plus de 170 000 morceaux en MIDI, joue une grille de jazz en trio (batterie, contrebasse, piano).

On lui donne deux mesures d'introduction (pour qu'il sache qui joue et dans quel style) et la grille,
jouée par un « guide » discret qu'il entend à l'avance mais qui ne sonne pas. Il écrit la suite.
Le rendu audio utilise les sons de l'appli, avec une petite salle et de la stéréo.

    uv run python cerveau.py misty       # → %LOCALAPPDATA%\\jam-ia\\essais\\misty.mid et .mp3
    uv run python cerveau.py autumn
"""

import os
import random
import sys
import time
from pathlib import Path

import numpy as np
import soundfile as sf
import torch
from anticipation import sample as tirage
from anticipation.convert import events_to_midi
from anticipation.sample import generate
from anticipation.vocab import CONTROL_OFFSET, DUR_OFFSET, NOTE_OFFSET, TIME_OFFSET
from transformers import AutoModelForCausalLM

from reseau import APPLI

ESSAIS = Path(os.environ.get("LOCALAPPDATA", Path.home())) / "jam-ia" / "essais"
PIANO, CONTREBASSE, GUIDE, BATTERIE = 0, 32, 48, 128  # instruments General MIDI (128 = batterie)
RACINES = {"C": 0, "Db": 1, "D": 2, "Eb": 3, "E": 4, "F": 5, "Gb": 6, "G": 7, "Ab": 8, "A": 9, "Bb": 10, "B": 11}
TYPES = {"maj7": [0, 4, 7, 11], "6": [0, 4, 7, 9], "7": [0, 4, 7, 10], "m7": [0, 3, 7, 10],
         "m7b5": [0, 3, 6, 10], "dim7": [0, 3, 6, 9], "m6": [0, 3, 7, 9], "mmaj7": [0, 3, 7, 11], "7sus4": [0, 5, 7, 10]}
# Une suite d'accords n'est en général pas protégée (la mélodie l'est) : seules les grilles sont ici.
MORCEAUX = {
    "misty": {"tempo": 66, "style": "ballade", "grille":
              "Ebmaj7 | Bbm7 Eb7 | Abmaj7 | Abm7 Db7 | Ebmaj7 Cm7 | Fm7 Bb7 | Gm7 C7 | Fm7 Bb7 |"
              "Ebmaj7 | Bbm7 Eb7 | Abmaj7 | Abm7 Db7 | Ebmaj7 Cm7 | Fm7 Bb7 | Eb6 | Bbm7 Eb7"},
    "autumn": {"tempo": 140, "style": "swing", "grille":
               "Cm7 | F7 | Bbmaj7 | Ebmaj7 | Am7b5 | D7 | Gm7 | Gm7 |"
               "Cm7 | F7 | Bbmaj7 | Ebmaj7 | Am7b5 | D7 | Gm7 | Gm7 |"
               "Am7b5 | D7 | Gm7 | Gm7 | Cm7 | F7 | Bbmaj7 | Ebmaj7"},
}


def lire_grille(texte: str):
    """« Ebmaj7 | Bbm7 Eb7 | … » → une liste de mesures, chacune une liste d'accords (racine, type)."""
    mesures = []
    for mesure in texte.split("|"):
        accords = []
        for nom in mesure.split():
            racine = nom[:2] if nom[:2] in RACINES else nom[0]
            accords.append((RACINES[racine], nom[len(racine):]))
        mesures.append(accords)
    return mesures


def note(t: float, duree: float, instrument: int, hauteur: int):
    return [TIME_OFFSET + round(100 * t), DUR_OFFSET + max(1, round(100 * duree)), NOTE_OFFSET + 128 * instrument + hauteur]


def voicing(racine: int, type_: str):
    """Accord sans fondamentale à la main gauche du piano (tierce, quinte ou 13e, septième, 9e), vers le médium."""
    t = TYPES[type_]
    notes = [t[1], t[2], t[3], 14]
    return sorted(48 + (racine + n - 48) % 12 + (12 if (racine + n) % 12 < 5 else 0) for n in notes)


def introduction(grille, tempo: int, style: str):
    """Deux mesures jouées par des règles simples : elles disent au modèle qui joue et dans quel style."""
    temps = 60 / tempo
    ev = []
    for m, mesure in enumerate(grille[:2]):
        debut = 4 * m * temps
        for k in range(4):
            t = debut + k * temps
            ev += note(t, 0.2, BATTERIE, 51)  # ride sur chaque temps
            if k in (1, 3):
                ev += note(t, 0.1, BATTERIE, 44)  # charleston au pied sur 2 et 4
                ev += note(t + (2 / 3) * temps, 0.15, BATTERIE, 51)  # le « ga » swingué
        for i, (racine, type_) in enumerate(mesure):
            part = 4 / len(mesure)
            t = debut + i * part * temps
            if style == "swing":
                for k in range(int(part)):  # walking : fondamentale, tierce, quinte, approche
                    ev += note(t + k * temps, 0.9 * temps, CONTREBASSE, 36 + (racine + [0, 4, 7, 10][k % 4]) % 12)
                for h in voicing(racine, type_):
                    ev += note(t + 1.67 * temps, 0.5 * temps, PIANO, h)
            else:
                ev += note(t, 0.95 * part * temps, CONTREBASSE, 36 + racine % 12)
                for h in voicing(racine, type_):
                    ev += note(t, 0.95 * part * temps, PIANO, h)
    return ev


def guide(grille, tempo: int, depuis: int):
    """La grille jouée en accords tenus par un instrument que le modèle entend à l'avance (contrôles)."""
    temps = 60 / tempo
    ev = []
    for m, mesure in enumerate(grille):
        if m < depuis:
            continue
        for i, (racine, type_) in enumerate(mesure):
            part = 4 / len(mesure)
            t = (4 * m + i * part) * temps
            for n in TYPES[type_]:
                ev += note(t, 0.98 * part * temps, GUIDE, 60 + (racine + n) % 12)
    return [CONTROL_OFFSET + x for x in ev]


def jouer(nom: str, taille: str = "small"):
    morceau = MORCEAUX[nom]
    grille, tempo = lire_grille(morceau["grille"]), morceau["tempo"]
    debut, fin = 2 * 4 * 60 / tempo, len(grille) * 4 * 60 / tempo
    # Le modèle n'écrit que pour la batterie, la contrebasse et le piano.
    permis = {PIANO, CONTREBASSE, BATTERIE}

    def seulement_le_trio(logits, historique):
        for instrument in range(129):
            if instrument not in permis:
                logits[NOTE_OFFSET + 128 * instrument:NOTE_OFFSET + 128 * (instrument + 1)] = -float("inf")
        return logits

    tirage.instr_logits = seulement_le_trio
    modele = AutoModelForCausalLM.from_pretrained(f"stanford-crfm/music-{taille}-800k").cuda().eval()
    modele.config.use_cache = False  # la bibliothèque relit tout le contexte à chaque note : pas de mémoire à garder
    # Seule la prédiction du dernier jeton sert : sans cela, chaque pas calcule 1 020 × 55 028 valeurs, et la
    # carte graphique de l'ordi de Vincent finit par refuser (« out of memory ») au bout de quelques centaines de pas.
    complet = modele.forward
    modele.forward = lambda *a, **k: complet(*a, logits_to_keep=1, **k)
    random.seed(0), torch.manual_seed(0)
    t0 = time.time()
    intro = introduction(grille, tempo, morceau["style"])
    suite = generate(modele, debut, fin, inputs=intro, controls=guide(grille, tempo, 2), top_p=0.95)
    duree = time.time() - t0
    evenements = [x for x in suite if x < CONTROL_OFFSET]  # sans le guide
    ESSAIS.mkdir(parents=True, exist_ok=True)
    events_to_midi(evenements).save(ESSAIS / f"{nom}.mid")
    print(f"{nom} : {len(evenements) // 3} notes pour {fin:.0f} s de musique, écrites en {duree:.0f} s")
    rendre(evenements, ESSAIS / f"{nom}.mp3", fin + 2)


# ---------- Rendu audio avec les sons de l'appli ----------

TAUX = 44100
SONS = APPLI / "public"
BATTERIE_GM = {35: "kick_snoff", 36: "kick_snoff", 38: "snare_center", 40: "snare_center", 37: "snare_crossstick",
               42: "hh_closed", 44: "hh_pedal", 46: "hh_open", 51: "ride_ride", 59: "ride_ride", 53: "ride_bell",
               49: "crash_crash", 52: "crash_crash", 55: "crash_crash", 57: "crash_crash",
               41: "ltom_center", 43: "ltom_center", 45: "ltom_center", 47: "htom_center", 48: "htom_center", 50: "htom_center"}


def lire(chemin: Path):
    x, taux = sf.read(chemin, dtype="float32", always_2d=True)
    x = x.mean(1)
    if taux != TAUX:
        x = np.interp(np.arange(0, len(x), taux / TAUX), np.arange(len(x)), x).astype(np.float32)
    return x


def sons_de_batterie():
    sons = {}
    for nom in set(BATTERIE_GM.values()):
        fichiers = sorted((SONS / "batterie").glob(f"oh_{nom}_*.flac"))
        sons[nom] = [lire(f) for f in fichiers]  # du plus doux au plus fort (ordre des couches vl)
        sons[nom].sort(key=lambda x: float(np.sqrt(np.mean(x[:TAUX // 3] ** 2))))
    return sons


def notes_echantillonnees(dossier: str):
    return {int("".join(c for c in f.stem if c.isdigit())): lire(f) for f in sorted((SONS / dossier).glob("*.wav"))}


def poser(piste, x, t: float, gain: float):
    i = int(t * TAUX)
    n = min(len(x), len(piste) - i)
    if n > 0:
        piste[i:i + n] += gain * x[:n]


def transposer(x, demi_tons: float, duree: float, fondu: float):
    """Joue l'enregistrement plus haut ou plus bas, coupé après `duree` avec un fondu."""
    pas = 2 ** (demi_tons / 12)
    n = min(int((duree + fondu) * TAUX), int(len(x) / pas) - 1)
    y = np.interp(np.arange(n) * pas, np.arange(len(x)), x).astype(np.float32)
    f = min(int(fondu * TAUX), n)
    y[n - f:] *= np.linspace(1, 0, f) ** 2
    return y


def rendre(evenements, sortie: Path, duree: float):
    rng = np.random.default_rng(0)
    n = int(duree * TAUX)
    pistes = {k: np.zeros(n, np.float32) for k in ("batterie", "contrebasse", "piano")}
    batterie, basse, piano = sons_de_batterie(), notes_echantillonnees("contrebasse"), notes_echantillonnees("piano")
    for t, d, x in zip(evenements[0::3], evenements[1::3], evenements[2::3]):
        t, d, x = (t - TIME_OFFSET) / 100, (d - DUR_OFFSET) / 100, x - NOTE_OFFSET
        instrument, hauteur = divmod(x, 128)
        nuance = float(np.clip(rng.normal(0.6, 0.08), 0.2, 1))  # le modèle ne donne pas de nuances
        if instrument == BATTERIE and hauteur in BATTERIE_GM:
            couches = batterie[BATTERIE_GM[hauteur]]
            if couches:
                poser(pistes["batterie"], couches[min(len(couches) - 1, int(nuance * len(couches)))], t, nuance ** 2)
        elif instrument == CONTREBASSE:
            proche = min(basse, key=lambda m: abs(m - (hauteur % 24 + 28)))
            poser(pistes["contrebasse"], transposer(basse[proche], hauteur % 24 + 28 - proche, min(d, 1.4), 0.08), t, nuance)
        elif instrument == PIANO:
            proche = min(piano, key=lambda m: abs(m - hauteur))
            poser(pistes["piano"], transposer(piano[proche], hauteur - proche, min(d, 3), 0.25), t, nuance * 0.7)
    # Mixage : chaque musicien à son niveau (dB d'énergie moyenne), placé dans l'espace, puis une salle.
    niveaux, places = {"batterie": -24, "contrebasse": -21, "piano": -23}, {"batterie": -0.25, "contrebasse": 0, "piano": 0.35}
    stereo = np.zeros((n, 2), np.float32)
    for k, x in pistes.items():
        rms = np.sqrt(np.mean(x ** 2)) or 1
        x = x * 10 ** (niveaux[k] / 20) / rms
        stereo[:, 0] += x * np.sqrt(0.5 - places[k] / 2)
        stereo[:, 1] += x * np.sqrt(0.5 + places[k] / 2)
    rep = (rng.standard_normal((int(0.8 * TAUX), 2)) * np.exp(-np.arange(int(0.8 * TAUX)) / (0.18 * TAUX))[:, None]).astype(np.float32)
    taille = 1 << int(np.ceil(np.log2(n + len(rep))))
    salle = np.fft.irfft(np.fft.rfft(stereo, taille, axis=0) * np.fft.rfft(rep, taille, axis=0), taille, axis=0)[:n]
    mix = stereo + salle * (0.18 * np.sqrt(np.mean(stereo ** 2)) / (np.sqrt(np.mean(salle ** 2)) or 1))
    mix *= 0.89 / np.abs(mix).max()
    sf.write(sortie, mix, TAUX)
    print("écrit :", sortie)


if __name__ == "__main__":
    jouer(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else "small")
