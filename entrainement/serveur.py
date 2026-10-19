"""Le serveur du cerveau : l'appli lui demande, mesure après mesure, ce que jouent la contrebasse et le piano,
en lui donnant la grille et ce que tu viens de jouer. Il n'écoute que ton ordi (127.0.0.1) ; lancer.bat le
démarre. Il prend la dernière version entraînée par atelier.py, sinon le modèle de Stanford tel quel (v0).

Tout se compte en temps (en noires) depuis le début de la grille : si le tempo change en route, l'appli
pose quand même chaque note sur le bon temps. Le cerveau, lui, pense au tempo du départ.
Chaque musicien est écrit à part, avec ce qu'il a déjà joué, la grille et toi : c'est ainsi qu'il a appris.

    POST /debut   {"tempo": 120}                       → {"version": "v2", "solo": true}  (solo : sait improviser)
    POST /mesure  {"numero": 5, "accords": {"5": [[0, 4, 7, 11]], "6": [[2, 5, 9, 0], [7, 11, 2, 5]]},
                   "sax": [[debut, duree, midi], …], "solo": false}  (accords : classes de hauteur de chaque accord
                   de la mesure ; solo : le piano prend le solo dans cette mesure)
                  → {"notes": [[debut, duree, instrument, hauteur], …]}  (instrument 1 : le piano soliste)

    uv run python serveur.py              # le serveur
    uv run python serveur.py essai [v0]   # 16 mesures d'Autumn Leaves sans soliste, chronométrées, à écouter
"""

import json
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import torch
from anticipation import ops
from anticipation.vocab import DUR_OFFSET, NOTE_OFFSET, TIME_OFFSET

import langage as L
from direct import BASE, charger, ecrire, version_actuelle
from juge import noter

PORT = 8765
CH = 100  # centièmes de seconde : l'unité de temps du modèle
MUSICIENS = (L.CONTREBASSE, L.PIANO, L.SOLO)
PROPOSITIONS = 3  # mesures proposées par le cerveau pour chaque musicien ; le juge garde la meilleure
TESSITURE = {L.CONTREBASSE: (28, 60), L.PIANO: (43, 88), L.SOLO: (52, 91)}
NOTES_MAX = {L.CONTREBASSE: 8, L.PIANO: 20, L.SOLO: 16}

verrou = threading.Lock()  # une seule écriture à la fois sur la carte graphique
moteur = None
version = None
improvise = False  # la version sait-elle prendre un solo (rôle « soliste » appris, d'après son bulletin) ?
session = None


class Session:
    """Un morceau : ce que chacun a joué, la grille annoncée par l'appli et ce que tu as joué."""

    def __init__(self, tempo: float):
        self.par_temps = 60 / tempo  # secondes par temps, au tempo du départ
        self.mesure = round(4 * self.par_temps * CH)
        self.joue = {m: [] for m in MUSICIENS}  # jetons déjà joués, par musicien
        self.accords = {}  # mesure → classes de hauteur de chacun de ses accords
        self.sax = []  # (heure, durée, hauteur, mesure)

    def centiemes(self, temps: float):
        return round(temps * self.par_temps * CH)

    def juger(self, ecrits, k: int, instrument: int):
        """La note du juge pour une mesure proposée (juge.py)."""
        debut = k * self.mesure
        notes = [(t - TIME_OFFSET - debut, d - DUR_OFFSET, (n - NOTE_OFFSET) % 128)
                 for t, d, n in zip(ecrits[0::3], ecrits[1::3], ecrits[2::3])]
        a = self.accords.get(k, [])
        part = self.mesure / max(1, len(a))
        accords = [(round(i * part), round((i + 1) * part), classes) for i, classes in enumerate(a)]
        soliste = sum(1 for t, _, _, m in self.sax if m == k - 1)
        joue = self.joue[instrument]
        precedente = [(t - TIME_OFFSET - debut + self.mesure, d - DUR_OFFSET, (n - NOTE_OFFSET) % 128)
                      for t, d, n in zip(joue[0::3], joue[1::3], joue[2::3]) if debut - self.mesure <= t - TIME_OFFSET < debut]
        return noter(notes, accords, instrument, self.mesure, soliste, precedente)

    def ecrire_mesure(self, k: int, accords, sax, solo=False):
        """solo : le piano prend le solo dans cette mesure (sa main gauche accompagne à peine)."""
        self.accords.update({int(m): a for m, a in accords.items() if a})
        self.sax += [(self.centiemes(debut), self.centiemes(duree), int(midi), int(debut // 4)) for debut, duree, midi in sax]
        grille = []
        for m, a in sorted(self.accords.items()):
            part = self.mesure / len(a)
            grille += [(round(m * self.mesure + i * part), round(part), classes) for i, classes in enumerate(a)]
        controles = L.guide(grille) + L.soliste(self.sax, lambda m: m * self.mesure)
        notes = []
        for instrument, joue in self.joue.items():
            if instrument != L.SOLO or not solo:  # l'appli accompagne avec ses règles : seuls les solos lui servent
                continue
            passe, a_venir = L.entrelacer(ops.pad(ops.sort(joue), k * self.mesure), controles)
            muet = not joue or k * self.mesure - max(joue[0::3]) + TIME_OFFSET >= self.mesure  # depuis une mesure
            propositions = [ecrire(moteur, passe, a_venir, k * self.mesure, (k + 1) * self.mesure, instrument, se_taire=not muet,
                                   tessiture=TESSITURE[instrument], notes_max=6 if solo and instrument == L.PIANO else NOTES_MAX[instrument]) for _ in range(PROPOSITIONS if self.mesure >= 150 else 2)]  # tempo rapide : deux, pour rester à l'heure
            ecrits = max(propositions, key=lambda e: self.juger(e, k, instrument))
            joue += ecrits
            notes += [[(t - TIME_OFFSET) / CH / self.par_temps, (d - DUR_OFFSET) / CH / self.par_temps, *divmod(n - NOTE_OFFSET, 128)]
                      for t, d, n in zip(ecrits[0::3], ecrits[1::3], ecrits[2::3])]
        return notes


class Accueil(BaseHTTPRequestHandler):
    def do_POST(self):
        global session
        demande = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        t0 = time.time()
        with verrou:
            if self.path == "/debut":
                session = Session(float(demande["tempo"]))
                reponse = {"version": version, "solo": improvise}
            elif self.path == "/mesure" and session:
                reponse = {"notes": session.ecrire_mesure(int(demande["numero"]), demande.get("accords", {}), demande.get("sax", []),
                                                         bool(demande.get("solo")) and improvise)}
            else:
                self.send_error(404)
                return
        reponse["ms"] = round(1000 * (time.time() - t0))
        corps = json.dumps(reponse).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(corps)))
        self.end_headers()
        self.wfile.write(corps)

    def log_message(self, *args):
        pass


def essai(chemin=None, nom=None, titre="autumn"):
    """Autumn Leaves (ou un autre morceau de cerveau.MORCEAUX), 16 mesures, sans soliste : chaque mesure chronométrée, puis un mp3 dans
    %USERPROFILE%\\jam-ia\\essais, avec une batterie toute simple pour situer le tempo."""
    import cerveau as c
    from anticipation.convert import events_to_midi
    global moteur
    nom = nom or version_actuelle()[0]
    moteur = charger(chemin)
    torch.manual_seed(0)
    morceau = c.MORCEAUX[titre]
    grille = c.lire_grille(morceau["grille"])
    s = Session(morceau["tempo"])
    accords = lambda m: [[(r + n) % 12 for n in c.TYPES[t]] for r, t in grille[m % len(grille)]]  # fondamentale d'abord
    notes, durees = [], []
    for k in range(16):
        t0 = time.time()
        ecrites = s.ecrire_mesure(k, {m: accords(m) for m in range(k, k + 8)}, [])
        durees.append(time.time() - t0)
        print(f"mesure {k + 1:2d} : {len(ecrites):2d} notes écrites en {1000 * durees[-1]:4.0f} ms "
              f"(la mesure dure {10 * s.mesure} ms)")
        notes += ecrites
    ev = []
    for temps in range(64):  # ride sur chaque temps, « ga » swingué et charleston au pied sur 2 et 4
        ev += L.note(s.centiemes(temps), 20, L.BATTERIE, 51)
        if temps % 2:
            ev += L.note(s.centiemes(temps), 10, L.BATTERIE, 44) + L.note(s.centiemes(temps + 2 / 3), 15, L.BATTERIE, 51)
    for debut, duree, instrument, hauteur in notes:
        ev += L.note(s.centiemes(debut), s.centiemes(duree), instrument, hauteur)
    ev = ops.sort(ev)
    c.ESSAIS.mkdir(parents=True, exist_ok=True)
    sortie = c.ESSAIS / f"{nom}-{titre}"
    events_to_midi(ev).save(sortie.with_suffix(".mid"))
    c.rendre(ev, sortie.with_suffix(".mp3"), 16 * s.mesure / CH + 2)
    return sortie.with_suffix(".mp3"), max(durees[1:])


if __name__ == "__main__":
    if sys.argv[1:2] == ["essai"]:
        essai(BASE, "v0") if sys.argv[2:3] == ["v0"] else essai()
    else:
        torch.manual_seed(0)
        version, chemin = version_actuelle()
        moteur = charger(chemin)
        try:
            improvise = "soliste" in json.loads((chemin / "bulletin.json").read_text(encoding="utf-8"))["apres"]
        except (OSError, TypeError, ValueError, KeyError):
            improvise = False
        print(f"Le cerveau ({version}) écoute sur http://127.0.0.1:{PORT}", flush=True)
        ThreadingHTTPServer(("127.0.0.1", PORT), Accueil).serve_forever()
