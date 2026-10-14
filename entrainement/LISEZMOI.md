# Entraînement des musiciens-agents

Ce dossier entraîne, en Python avec PyTorch, les musiciens de l'appli. Chaque agent est exporté dans
`public/modeles/` : une fiche (`.json` : architecture, réglages, données, résultats) et ses poids (`.bin`).
L'appli les fait tourner avec son propre moteur (`src/reseau.ts`), vérifié identique à PyTorch.

## Installer (une fois)

PyTorch pèse environ 3 Go : son environnement vit hors de OneDrive, dans `%LOCALAPPDATA%\jam-ia\venv`.

```powershell
$env:UV_PROJECT_ENVIRONMENT = "$env:LOCALAPPDATA\jam-ia\venv"
uv sync
```

Les données téléchargées vivent aussi hors de OneDrive, dans `%LOCALAPPDATA%\jam-ia\donnees`
(ou dans le dossier indiqué par la variable `JAMIA_DONNEES`).

## Le batteur

Données : [Groove MIDI Dataset](https://magenta.tensorflow.org/datasets/groove) (Google Magenta,
licence CC BY 4.0), 13,6 h jouées par 10 batteurs. Télécharger `groove-v1.0.0-midionly.zip` et le
décompresser dans `donnees/groove`.

```powershell
uv run python batteur.py preparer    # fichiers MIDI → donnees/batteur.npy
uv run python batteur.py entrainer   # quelques minutes sur la carte graphique, puis export
uv run python batteur.py exemple     # conditions de référence pour src/batteur.test.ts
uv run python reseau.py              # exemple de référence pour src/reseau.test.ts
```

Ce qui est fait :

- Chaque enregistrement est recalé sur le clic : chaque batteur joue un peu devant ou derrière
  (de -27 à +17 ms selon les batteurs).
- Chaque temps devient une grille de 12 pas (triolets et doubles croches) × 11 voix : frappe,
  nuance et petit décalage.
- Chaque mesure reçoit son intention, mesurée sur le vrai jeu : énergie, densité de ponctuations,
  cymbale qui tient le tempo, break.
- Les breaks enregistrés seuls sont aussi replacés en fin de phrase dans un groove du même batteur,
  pour apprendre à les amener.
- Le réseau (GRU à deux étages de 256, environ un million de poids) apprend à deviner le temps
  suivant. Il est noté sur des morceaux qu'il n'a jamais vus (le découpage du Groove MIDI Dataset).

Vérifications : `npm test` à la racine. Le batteur-agent y joue 64 mesures seul. On vérifie la ride
sur les temps, le charleston sur 2 et 4, la variété des mesures, les toms dans les breaks et le
temps de calcul.

## Le cerveau : la contrebasse et le piano

Le cerveau part du modèle de Stanford (Anticipatory Music Transformer, petit modèle, Apache 2.0) et se
spécialise sur deux recueils gratuits, déjà relevés note à note par des chercheurs :

- [Jazz Trio Database](https://github.com/HuwCheston/Jazz-Trio-Database) (annotations sous licence MIT) :
  décompresser `jtd.zip` dans `donnees/jtd` ; le piano de 1 294 extraits de trios ;
- [Weimar Jazz Database](https://jazzomat.hfm-weimar.de/download/download.html) (ODbL 1.0) : `wjazzd.db`
  dans `donnees/wjazzd` ; 456 solos avec les accords et la note de contrebasse de chaque temps.

Le plus simple : double-cliquer sur `entrainer.bat`, à la racine. Ou bien :

```powershell
uv run python usine.py            # les exemples (une dizaine de minutes) → donnees/cerveau
uv run python atelier.py --essai  # 12 pas, pour vérifier la carte graphique et estimer la durée
uv run python atelier.py          # l'entraînement (3 h 30 au plus sur une RTX 4050) ; reprend s'il est coupé
uv run python serveur.py essai    # 16 mesures d'Autumn Leaves avec la version actuelle, à écouter
```

Ce qui est fait :

- Chaque musicien est appris à part : le piano sur les trios (la main droite du pianiste tient le rôle du
  soliste, l'accompagnement est ce qu'on apprend), la contrebasse sur les solos (on ne garde que ceux dont
  la ligne de basse est crédible).
- La grille est donnée au cerveau 5 s à l'avance, le soliste trois mesures après coup : exactement ce qu'il
  saura en direct. Le même code (`langage.py`) écrit les exemples et le flux du direct.
- Chaque morceau est appris dans quatre tonalités. Un trio sur vingt et un solo sur huit ne sont jamais
  appris : l'examen se fait sur eux.
- Les versions vivent dans `%LOCALAPPDATA%\jam-ia\modeles\cerveau` (v1, v2…, chacune avec son bulletin) ;
  `actuel.txt` dit laquelle joue dans l'appli.

Vérifications : `uv run python langage.py` et `uv run python usine.py verifier`.
