"""Le serveur du cerveau : l'appli lui demande les mesures suivantes du groupe, en lui disant ce que tu
viens de jouer. Il n'écoute que ton ordi (127.0.0.1) ; lancer.bat le démarre à côté de l'appli.

    POST /debut   {"grille": [[[fondamentale, type], …], …], "tempo": 120, "jeu": "swing"}
                  → l'introduction (deux mesures jouées par des règles, pour donner le style au modèle)
    POST /mesure  {"numero": 5, "sax": [[debut_s, duree_s, midi], …]}
                  → les notes du groupe pour cette mesure : [[debut_s, duree_s, instrument, hauteur], …]
    Les temps sont en secondes depuis le début de la session (la première mesure d'introduction).

    uv run python serveur.py
"""

import json
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import torch
from anticipation import ops
from anticipation.vocab import CONTROL_OFFSET, DUR_OFFSET, NOTE_OFFSET, TIME_OFFSET

import cerveau as c
from direct import charger, ecrire

PORT = 8765
SAX = 65  # saxophone alto (General MIDI) : ce que tu joues, dans la langue du modèle
GROUPE = {c.PIANO, c.CONTREBASSE, c.BATTERIE}
NOMS_DE_TYPES = {"m7♭5": "m7b5", "m(maj7)": "mmaj7"}  # types de l'appli → types de cerveau.py

verrou = threading.Lock()  # une seule écriture à la fois sur la carte graphique
moteur = None
session = None


class Session:
    def __init__(self, grille, tempo: int, jeu: str):
        connu = lambda t: NOMS_DE_TYPES.get(t, t) if NOMS_DE_TYPES.get(t, t) in c.TYPES else "7"
        self.grille = [[(r, connu(t)) for r, t in mesure] for mesure in grille]
        self.tempo = tempo
        self.mesure = round(4 * 60 / tempo * 100)  # centièmes de seconde
        self.intro = c.introduction(self.grille, tempo, "ballade" if jeu == "ballade" else "swing")
        self.groupe = list(self.intro)  # tout ce que le groupe a joué
        self.sax = []
        self.tours = 0
        self.controles = []
        self.allonger_la_grille(4)

    def allonger_la_grille(self, tours: int):
        """La grille tourne en boucle : on l'annonce au modèle tour après tour."""
        n = len(self.grille)
        for _ in range(tours):
            decalage = self.tours * n * self.mesure
            guide = c.guide(self.grille, self.tempo, 0 if self.tours else 2)
            self.controles += [x + decalage if k % 3 == 0 else x for k, x in enumerate(guide)]
            self.tours += 1

    def ecrire_mesure(self, numero: int, notes_du_sax):
        # Ton sax est donné comme la grille : une partie que le groupe accompagne (des « contrôles »), comme
        # la mélodie dans l'apprentissage du modèle. Donné comme une note du groupe, le modèle se met à
        # l'imiter au piano, de plus en plus vite.
        for debut, duree, midi in notes_du_sax:
            self.sax += [CONTROL_OFFSET + x for x in c.note(debut, duree, SAX, int(midi))]
        if numero * self.mesure > (self.tours - 2) * len(self.grille) * self.mesure:
            self.allonger_la_grille(2)
        evenements = ops.sort(self.groupe)
        flux, a_venir = ops.anticipate(evenements, ops.sort(self.controles + self.sax))
        _, ecrits, _ = ecrire(moteur, flux, a_venir, numero * self.mesure, (numero + 1) * self.mesure, GROUPE)
        self.groupe += ecrits
        return [[(t - TIME_OFFSET) / 100, (d - DUR_OFFSET) / 100, *divmod(n - NOTE_OFFSET, 128)]
                for t, d, n in zip(ecrits[0::3], ecrits[1::3], ecrits[2::3])]


def notes_de(tokens):
    return [[(t - TIME_OFFSET) / 100, (d - DUR_OFFSET) / 100, *divmod(n - NOTE_OFFSET, 128)]
            for t, d, n in zip(tokens[0::3], tokens[1::3], tokens[2::3])]


class Accueil(BaseHTTPRequestHandler):
    def do_POST(self):
        global session
        demande = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        t0 = time.time()
        with verrou:
            if self.path == "/debut":
                session = Session(demande["grille"], int(demande["tempo"]), demande.get("jeu", "swing"))
                reponse = notes_de(ops.sort(session.intro))
            elif self.path == "/mesure" and session:
                reponse = session.ecrire_mesure(int(demande["numero"]), demande.get("sax", []))
            else:
                self.send_error(404)
                return
        corps = json.dumps({"notes": reponse, "ms": round(1000 * (time.time() - t0))}).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(corps)))
        self.end_headers()
        self.wfile.write(corps)

    def log_message(self, *args):
        pass


if __name__ == "__main__":
    torch.manual_seed(0)
    moteur = charger()
    print(f"Le cerveau écoute sur http://127.0.0.1:{PORT}", flush=True)
    ThreadingHTTPServer(("127.0.0.1", PORT), Accueil).serve_forever()
