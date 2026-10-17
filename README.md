Musicien, let me cook guys...
Ce projet va révolutionner la pratique et l'entrainement musicale :)

# Jami

Jami (« jam » + « ami ») : un groupe de jazz virtuel qui t'écoute jouer du saxophone et te répond en temps réel.
Batterie, contrebasse, piano et trompette suivent ton tempo, tes nuances et tes silences ; quand tu laisses de
la place, le piano prend un solo.

## Ce qu'il y a dedans

- **L'appli** (`src/`, `index.html`) : elle écoute le sax au micro, comprend les notes, la tonalité et les accords,
  et fait jouer le groupe, chaque note calée sur l'horloge audio.
- **Le batteur IA** (`entrainement/batteur.py`) : un petit réseau appris sur 13 h de vrais batteurs (Groove MIDI).
- **Le cerveau** (`entrainement/`) : un modèle de musique (l'Anticipatory Music Transformer de Stanford),
  spécialisé chez nous sur des trios et des solos de jazz, qui écrit la contrebasse, le piano et les solos.
  Un juge, qui connaît la théorie du jazz, garde la meilleure de ses propositions.
- **L'usine audio** (`entrainement/usine_audio.py`) : elle transforme de vrais enregistrements libres de droits
  en exemples pour le cerveau (séparation des instruments, temps, ligne de basse, accords).

## S'en servir (Windows)

| Pour | Double-clique sur |
| --- | --- |
| Jouer (dans Firefox, au casque) | `lancer.bat` |
| Entraîner le cerveau sur la carte graphique | `entrainer.bat` (ordi branché, écran ouvert) |
| Comparer deux versions du cerveau à l'aveugle | `comparer.bat` |

Le carnet de bord (`CARNET.md`) dit où en est le projet et ce que vaut chaque version de nos IA.

## Les données et les licences

Modèle de départ : Stanford CRFM, Apache 2.0. Données : Jazz Trio Database (MIT), Weimar Jazz Database (ODbL),
Groove MIDI (CC BY 4.0), morceaux Jamendo (Creative Commons). Le détail est dans `CARNET.md`.
