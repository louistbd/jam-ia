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
