"""La langue du cerveau : comment on écrit la musique pour le modèle de Stanford.

Le même code sert à l'entraînement (usine.py) et en direct (serveur.py) : si les deux ne parlaient pas
exactement la même langue, le cerveau jouerait autre chose que ce qu'il a appris.

Une note = trois jetons : son heure (en centièmes de seconde), sa durée, et instrument × 128 + hauteur.
- Les « événements » sont ce que joue le musicien que le cerveau incarne (le piano, ou la contrebasse).
- Les « contrôles » sont ce qu'il lit sans l'écrire :
  · la grille, jouée en accords tenus par un instrument muet (le « guide »), annoncée 5 s à l'avance,
    comme dans l'apprentissage du modèle de Stanford ;
  · le soliste, entendu après coup : chaque note devient visible au début de la troisième mesure qui suit.
    En direct, l'appli demande chaque mesure deux mesures à l'avance : le groupe ne peut connaître que
    ce que tu as joué avant. À l'entraînement, on lui cache donc l'avenir du soliste de la même façon.
"""

from anticipation import ops
from anticipation.config import DELTA, EVENT_SIZE, M, MAX_TIME, TIME_RESOLUTION
from anticipation.vocab import ANTICIPATE, CONTROL_OFFSET, DUR_OFFSET, NOTE_OFFSET, SEPARATOR, TIME_OFFSET

PIANO, CONTREBASSE, GUIDE, SAX, BATTERIE = 0, 32, 48, 65, 128  # instruments General MIDI (128 : batterie)
SOLO = 1  # le piano soliste (le « piano brillant » de General MIDI) : ce n'est pas le rôle de l'accompagnateur
RETARD = 3  # mesures avant que le groupe « entende » une note du soliste
# Notes de chaque type d'accord (demi-tons au-dessus de la fondamentale), noms de l'appli.
TYPES = {"maj7": [0, 4, 7, 11], "6": [0, 4, 7, 9], "7": [0, 4, 7, 10], "m7": [0, 3, 7, 10], "m6": [0, 3, 7, 9],
         "m(maj7)": [0, 3, 7, 11], "m7♭5": [0, 3, 6, 10], "dim7": [0, 3, 6, 9], "7sus4": [0, 5, 7, 10]}


def note(t: int, duree: int, instrument: int, hauteur: int):
    """Une note jouée ; t et duree en centièmes de seconde."""
    return [TIME_OFFSET + t, DUR_OFFSET + max(1, min(duree, 999)), NOTE_OFFSET + 128 * instrument + hauteur]


def controle(t: int, duree: int, instrument: int, hauteur: int):
    return [CONTROL_OFFSET + x for x in note(t, duree, instrument, hauteur)]


def guide(accords):
    """accords : [(t, duree, classes de hauteur)…] → contrôles [(clé, jetons)…], lus 5 s avant de sonner."""
    return [(t - DELTA * TIME_RESOLUTION, controle(t, round(0.98 * duree), GUIDE, 60 + pc))
            for t, duree, classes in accords for pc in classes]


def soliste(notes, debut_mesure):
    """notes : [(t, duree, hauteur, mesure)…] ; debut_mesure(m) : heure du début de la mesure m (None si inconnue).
    → contrôles [(clé, jetons)…], lus au début de la troisième mesure qui suit."""
    sortie = []
    for t, duree, hauteur, mesure in notes:
        visible = debut_mesure(mesure + RETARD)
        if visible is not None:
            sortie.append((visible, controle(t, duree, SAX, hauteur)))
    return sortie


def entrelacer(evenements, controles):
    """Le flux lu par le modèle : chaque contrôle entre dès que les événements atteignent sa clé.

    evenements : jetons triés par heure ; controles : [(clé, jetons)…] (triés ici).
    Comme ops.anticipate de Stanford, mais chaque contrôle a sa propre clé. Rend aussi les contrôles restants."""
    controles = sorted(controles, key=lambda c: c[0])
    flux, temps, k = [], 0, 0
    for t, d, n in zip(evenements[0::3], evenements[1::3], evenements[2::3]):
        while k < len(controles) and temps >= controles[k][0]:
            flux += controles[k][1]
            k += 1
        temps = t - TIME_OFFSET
        flux += [t, d, n]
    return flux, controles[k:]


def morceau(evenements, controles, fin: int):
    """Un morceau entier, prêt à découper : événements complétés de silences (un « REST » au moins par
    seconde, comme à l'apprentissage de Stanford), contrôles entrelacés, séparateur devant."""
    flux, _ = entrelacer(ops.pad(ops.sort(evenements), fin), controles)
    return [SEPARATOR] * 3 + flux


def decouper(flux):
    """Morceaux mis bout à bout → exemples de 1 024 jetons, heures comptées depuis le début de chacun.
    Comme tokenize.py de Stanford : on écarte un exemple qui dure plus de 100 s."""
    exemples, ecartes = [], 0
    taille = EVENT_SIZE * M
    for i in range(0, len(flux) - taille + 1, taille):
        x = flux[i:i + taille]
        x = ops.translate(x, -ops.min_time(x, seconds=False), seconds=False)
        if ops.max_time(x, seconds=False) >= MAX_TIME:
            ecartes += 1
            continue
        exemples.append([ANTICIPATE] + x)
    return exemples, ecartes


if __name__ == "__main__":
    # Vérification : une note du soliste n'est visible que trois mesures plus tard, la grille 5 s avant.
    mesure = 200  # 2 s par mesure
    ev = note(0, 50, PIANO, 60) + note(700, 50, PIANO, 62) + note(900, 50, PIANO, 64)
    sax = soliste([(10, 40, 70, 0)], lambda m: m * mesure)
    grille = guide([(800, 200, [0, 4, 7, 11])])
    flux, reste = entrelacer(ev, sax + grille)
    heures = [x - TIME_OFFSET if x < CONTROL_OFFSET else x - CONTROL_OFFSET - TIME_OFFSET for x in flux[0::3]]
    # Le guide (clé 3 s) et le sax (joué à 0,1 s, visible à 6 s) entrent après la note de 7 s.
    assert heures == [0, 700, 800, 800, 800, 800, 10, 900], heures
    assert not reste
    m = morceau(ev, [], 1000)
    assert m[:3] == [SEPARATOR] * 3 and len(m) % 3 == 0
    ex, _ = decouper(m * 200)
    assert all(len(e) == 1024 and e[0] == ANTICIPATE for e in ex)
    print("langage : tout est juste")
