"""Le cerveau en direct : le modèle écrit la mesure suivante d'un musicien pendant que tu joues.

La bibliothèque de Stanford relit tout le passé pour chaque note qu'elle écrit (trois passages complets
du modèle par note). Ici, le modèle garde en mémoire ce qu'il a déjà lu (moteur.py) : il ne lit que les
nouveautés, ce qui rend l'écriture d'une mesure assez rapide pour le temps réel.
Le flux qu'il lit est écrit dans la langue de l'entraînement (langage.py).
"""

import torch
import torch.nn.functional as F
from anticipation import ops
from anticipation.vocab import (ANTICIPATE, ATIME_OFFSET, CONTROL_OFFSET, DUR_OFFSET, MAX_DUR, MAX_NOTE, MAX_TIME,
                                NOTE_OFFSET, REST, TIME_OFFSET)
from transformers import AutoModelForCausalLM

from reseau import JAMIA

BASE = "stanford-crfm/music-small-800k"  # le modèle de Stanford, tel quel : la version 0
MODELES = JAMIA / "modeles" / "cerveau"  # les versions entraînées par atelier.py (v1, v2…)
HISTOIRE_MAX = 690  # jetons de passé relus au début de chaque mesure (il reste de la place pour écrire)
CONTEXTE = 1024


def version_actuelle():
    """(nom, dossier) de la dernière version entraînée ; sinon le modèle de Stanford (v0)."""
    try:
        nom = (MODELES / "actuel.txt").read_text(encoding="utf-8").strip()
        if (MODELES / nom / "config.json").exists():
            return nom, MODELES / nom
    except OSError:
        pass
    return "v0", BASE


def charger(chemin=None):
    """Le modèle (la version actuelle, sauf autre chemin), dans le moteur léger (moteur.py)."""
    from moteur import Moteur
    modele = AutoModelForCausalLM.from_pretrained(chemin or version_actuelle()[1]).cuda().eval()
    moteur = Moteur(modele)  # garde sa propre copie des poids
    del modele
    torch.cuda.empty_cache()
    return moteur


@torch.no_grad()
def ecrire(moteur, passe, a_venir, debut: int, fin: int, instrument: int, se_taire=True, tessiture=(0, 127), notes_max=64, top_p=0.95):
    """Écrit ce que joue `instrument` entre `debut` et `fin` (en centièmes de seconde).

    passe : le flux déjà joué (langage.entrelacer) ; a_venir : les contrôles pas encore lus, [(clé, jetons)…]
    triés. Le modèle peut aussi « se taire » (un REST) : rien n'est joué. Sans se_taire, il doit jouer : un
    musicien resté muet plus d'une mesure s'enfermerait sinon dans le silence. tessiture : les notes permises ;
    notes_max : au-delà, la mesure s'arrête (un musicien ne remplit pas tout). Rend les notes écrites (jetons)."""
    histoire = passe[-HISTOIRE_MAX:]  # HISTOIRE_MAX est un multiple de 3 : on coupe entre deux notes
    # Le modèle compte le temps sur 100 s au plus : on oublie ce qui date de plus de 75 s (une note du
    # soliste peut encore arriver, jouée trois mesures plus tôt).
    heure = lambda t, n: t - ATIME_OFFSET if n >= CONTROL_OFFSET else t - TIME_OFFSET
    garde = [k for k in range(0, len(histoire), 3) if heure(histoire[k], histoire[k + 2]) >= debut - 7500]
    histoire = [x for k in garde for x in histoire[k:k + 3]]
    a_venir = [c for c in a_venir if c[1][0] - ATIME_OFFSET >= debut - 7500]
    # Les heures sont comptées depuis la plus ancienne du flux, contrôles à lire compris (comme à l'entraînement).
    decalage = min([ops.min_time(histoire, seconds=False) if histoire else debut]
                   + [c[1][0] - ATIME_OFFSET for c in a_venir if c[0] < fin])
    relatif = lambda jetons: [t - decalage if k % 3 == 0 else t for k, t in enumerate(jetons)]
    # Heure de la dernière note du flux : un contrôle entre dès qu'elle atteint sa clé (comme à l'entraînement).
    dernier = next((passe[k] - TIME_OFFSET for k in range(len(passe) - 3, -1, -3) if passe[k + 2] < CONTROL_OFFSET), 0)
    moteur.oublier()
    logits = moteur.lire([ANTICIPATE] + relatif(histoire))
    permis = torch.full((MAX_NOTE + 1,), -float("inf"), device="cuda")
    permis[128 * instrument + tessiture[0]:128 * instrument + tessiture[1] + 1] = 0
    permis[MAX_NOTE] = 0 if se_taire else -float("inf")  # REST : se taire
    ecrits, k = [], 0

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

    while moteur.n + 6 < CONTEXTE and len(ecrits) < 3 * notes_max:
        while k < len(a_venir) and a_venir[k][0] <= dernier and moteur.n + 6 < CONTEXTE:
            for j in relatif(a_venir[k][1]):
                logits = moteur.pas(j)
            k += 1
        t = tirer(logits, TIME_OFFSET, TIME_OFFSET + MAX_TIME, plancher=max(debut, dernier) - decalage)  # pas dans le passé
        if t + decalage >= fin:
            break
        logits = moteur.pas(t)
        d = tirer(logits, DUR_OFFSET, DUR_OFFSET + MAX_DUR)
        logits = moteur.pas(d)
        lg = logits.clone()
        lg[NOTE_OFFSET:NOTE_OFFSET + MAX_NOTE + 1] += permis
        n = tirer(lg, NOTE_OFFSET, NOTE_OFFSET + MAX_NOTE + 1)
        logits = moteur.pas(n)
        dernier = t + decalage
        if n != REST:
            ecrits += [t + decalage, d, n]
    return ecrits
