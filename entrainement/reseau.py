"""Forme commune des musiciens-agents, et leur export vers l'appli (src/reseau.ts).

Un agent = une mémoire (GRU à plusieurs étages) + une tête linéaire. À chaque pas (un temps de musique),
il reçoit ce qu'il entend et dit ce qu'il joue.
Export : <nom>.json (fiche : architecture, réglages, données, résultats) et <nom>.bin (poids en float32,
dans l'ordre de la fiche).

    uv run python reseau.py   # réécrit l'exemple que src/reseau.test.ts compare au moteur TypeScript
"""

import json
import os
from pathlib import Path

import numpy as np
import torch
from torch import nn

APPLI = Path(__file__).resolve().parent.parent
# Ce qui est gros vit hors de OneDrive : données téléchargées, modèles entraînés, essais à écouter.
# Pas dans AppData : ce qu'y écrit un programme lancé par l'appli Claude est caché au reste de Windows.
JAMIA = Path.home() / "jam-ia"
DONNEES = Path(os.environ.get("JAMIA_DONNEES", JAMIA / "donnees"))


class Agent(nn.Module):
    def __init__(self, entrees: int, memoire: int, etages: int, sorties: int, abandon: float = 0.0):
        super().__init__()
        self.gru = nn.GRU(entrees, memoire, etages, batch_first=True, dropout=abandon if etages > 1 else 0.0)
        self.tete = nn.Linear(memoire, sorties)

    def forward(self, x, etat=None):
        y, etat = self.gru(x, etat)
        return self.tete(y), etat


def fiche_et_poids(agent: Agent, nom: str, reglages: dict):
    tenseurs = [(k, v.detach().cpu().float().numpy()) for k, v in agent.state_dict().items()]
    fiche = {
        "nom": nom,
        "entrees": agent.gru.input_size,
        "memoire": agent.gru.hidden_size,
        "etages": agent.gru.num_layers,
        "sorties": agent.tete.out_features,
        "tenseurs": [{"nom": k, "forme": list(v.shape)} for k, v in tenseurs],
        **reglages,
    }
    return fiche, np.concatenate([v.ravel() for _, v in tenseurs]).astype("<f4")


def exporter(agent: Agent, dossier: Path, nom: str, reglages: dict):
    fiche, poids = fiche_et_poids(agent, nom, reglages)
    dossier.mkdir(parents=True, exist_ok=True)
    (dossier / f"{nom}.json").write_text(json.dumps(fiche, ensure_ascii=False, indent=1), encoding="utf-8")
    poids.tofile(dossier / f"{nom}.bin")


if __name__ == "__main__":
    # Petit réseau au hasard, et ce qu'il répond pas à pas : le moteur TypeScript doit trouver pareil.
    torch.manual_seed(0)
    agent = Agent(entrees=5, memoire=4, etages=2, sorties=3).eval()
    x = torch.randn(1, 6, 5)
    with torch.no_grad():
        y, _ = agent(x)
    fiche, poids = fiche_et_poids(agent, "exemple", {})
    exemple = {"fiche": fiche, "poids": poids.tolist(), "entrees": x[0].tolist(), "sorties": y[0].tolist()}
    (APPLI / "src" / "reseau.exemple.json").write_text(json.dumps(exemple), encoding="utf-8")
    print("exemple écrit :", len(poids), "poids")
