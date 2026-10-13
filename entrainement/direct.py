"""Le cerveau en direct : le modèle de Stanford écrit la mesure suivante du groupe pendant que tu joues.

La bibliothèque de Stanford relit tout le passé pour chaque note qu'elle écrit (trois passages complets
du modèle par note). Ici, le modèle garde en mémoire ce qu'il a déjà lu (cache) : il ne lit que les
nouveautés, ce qui rend l'écriture d'une mesure assez rapide pour le temps réel.

    uv run python direct.py essai     # écrit 8 mesures de Misty mesure par mesure, et chronomètre chacune
"""

import sys
import time

import torch
import torch.nn.functional as F
from anticipation import ops
from anticipation.config import DELTA, TIME_RESOLUTION
from anticipation.vocab import (ANTICIPATE, ATIME_OFFSET, CONTROL_OFFSET, DUR_OFFSET, MAX_DUR, MAX_NOTE,
                                MAX_TIME, NOTE_OFFSET, SPECIAL_OFFSET, TIME_OFFSET)
from transformers import AutoModelForCausalLM

HISTOIRE_MAX = 690  # jetons de passé relus au début de chaque mesure (il reste de la place pour écrire)
CONTEXTE = 1024


def charger(taille: str = "small"):
    """Le modèle de Stanford, dans le moteur léger (moteur.py)."""
    from moteur import Moteur
    modele = AutoModelForCausalLM.from_pretrained(f"stanford-crfm/music-{taille}-800k").cuda().eval()
    return Moteur(modele)


def masque_permis(instruments, appareil):
    """Notes autorisées : seulement celles des instruments du groupe."""
    m = torch.full((MAX_NOTE,), -float("inf"), device=appareil)
    for i in instruments:
        m[128 * i:128 * (i + 1)] = 0
    return m


@torch.no_grad()
def ecrire(moteur, passe, a_venir, debut: int, fin: int, instruments, top_p=0.95):
    """Écrit les notes du groupe entre `debut` et `fin` (en centièmes de seconde).

    passe : le flux déjà lu par le modèle, dans l'ordre (notes du groupe, de toi, guides déjà annoncés).
    a_venir : jetons de contrôle (la grille à venir), triés par temps ; annoncés DELTA s à l'avance.
    Rend le flux ajouté (annonces et notes, dans l'ordre), les notes écrites seules, et les contrôles restants."""
    histoire = passe[-HISTOIRE_MAX:]  # HISTOIRE_MAX est un multiple de 3 : on coupe entre deux notes
    # Le modèle compte le temps sur 100 s au plus : on oublie ce qui date de plus de 90 s.
    temps_abs = lambda t, n: t - ATIME_OFFSET if n >= CONTROL_OFFSET else t
    garde = [k for k in range(0, len(histoire), 3) if temps_abs(histoire[k], histoire[k + 2]) >= debut - 9000]
    histoire = [x for k in garde for x in histoire[k:k + 3]]
    decalage = ops.min_time(histoire, seconds=False) if histoire else debut
    relatif = lambda toks: [t - decalage if k % 3 == 0 else t for k, t in enumerate(toks)]
    moteur.oublier()
    logits = moteur.lire([ANTICIPATE] + relatif(histoire))
    longueur = moteur.n
    permis = masque_permis(instruments, "cuda")
    ecrits, flux, maintenant, controles = [], [], debut, list(a_venir)

    def nourrir(jetons, absolus):
        nonlocal logits, longueur
        for j in jetons:
            logits = moteur.pas(j)
        longueur = moteur.n
        flux.extend(absolus)

    def tirer(lg, de, a, plancher=0):
        """Tire un jeton entre `de` et `a` (le noyau de probabilité top_p), à partir de `de + plancher`."""
        lg = lg[de:a].clone()
        lg[:plancher] = -float("inf")
        if top_p < 1:
            tri, ordre = torch.sort(lg, descending=True)
            enlever = torch.cumsum(F.softmax(tri, -1), -1) > top_p
            enlever[1:] = enlever[:-1].clone()
            enlever[0] = False
            lg[ordre[enlever]] = -float("inf")
        return de + int(torch.multinomial(F.softmax(lg, -1), 1))

    while longueur + 6 < CONTEXTE:
        # La grille à venir est annoncée au modèle DELTA secondes avant de sonner.
        while controles and controles[0] - ATIME_OFFSET <= maintenant + DELTA * TIME_RESOLUTION:
            nourrir(relatif(controles[:3]), controles[:3])
            controles = controles[3:]
            if longueur + 6 >= CONTEXTE:
                break
        t = tirer(logits, TIME_OFFSET, TIME_OFFSET + MAX_TIME, plancher=max(0, maintenant - decalage))  # pas dans le passé
        if t + decalage >= fin:
            break
        nourrir([t], [])
        d = tirer(logits, DUR_OFFSET, DUR_OFFSET + MAX_DUR)
        nourrir([d], [])
        lg = logits.clone()
        lg[NOTE_OFFSET:NOTE_OFFSET + MAX_NOTE] += permis
        n = tirer(lg, NOTE_OFFSET, NOTE_OFFSET + MAX_NOTE)
        nourrir([n], [t + decalage, d, n])
        maintenant = t + decalage
        ecrits += [t + decalage, d, n]
    return flux, ecrits, controles


def essai():
    """Misty, mesure par mesure : chaque mesure est écrite à partir de tout ce qui précède."""
    import cerveau as c
    from anticipation.convert import events_to_midi

    modele = charger()
    torch.manual_seed(0)
    morceau = c.MORCEAUX["misty"]
    grille, tempo = c.lire_grille(morceau["grille"]), morceau["tempo"]
    mesure = round(4 * 60 / tempo * TIME_RESOLUTION)
    passe = ops.sort(c.introduction(grille, tempo, morceau["style"]))
    a_venir = ops.sort(c.guide(grille, tempo, 2))
    instruments = {c.PIANO, c.CONTREBASSE, c.BATTERIE}
    notes = []
    for m in range(2, 10):
        t0 = time.time()
        flux, ecrits, a_venir = ecrire(modele, passe, a_venir, m * mesure, (m + 1) * mesure, instruments)
        torch.cuda.synchronize()
        duree = time.time() - t0
        passe += flux
        notes += ecrits
        print(f"mesure {m + 1} : {len(ecrits) // 3:3d} notes écrites en {1000 * duree:5.0f} ms (la mesure dure {mesure * 10} ms)")
    evenements = ops.sort(c.introduction(grille, tempo, morceau["style"]) + notes)
    events_to_midi(evenements).save(c.ESSAIS / "misty-direct.mid")
    c.rendre(evenements, c.ESSAIS / "misty-direct.mp3", 10 * mesure / 100 + 2)


if __name__ == "__main__":
    {"essai": essai}[sys.argv[1]]()
