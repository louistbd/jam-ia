# Ce que le groupe a appris

`jazz.json` est calculé par `outils/apprendre.mjs` à partir de la
[Weimar Jazz Database](https://jazzomat.hfm-weimar.de/download/download.html) (Jazzomat Research Project) :
456 solos de grands jazzmen transcrits note à note, avec l'accord et la note de contrebasse de chaque temps.
Seuls les 350 solos swing en 4/4 servent.

Le modèle contient :

- **emission** : ce que joue un soliste sur chaque type d'accord (note par rapport à la fondamentale), selon que
  la note tombe entre les temps, sur un temps faible ou sur un temps fort. Sert à reconnaître l'accord dans tes notes.
- **enchainements** : l'accord de la mesure suivante sachant l'accord en cours. Sert à anticiper.
- **tonalites** : où tombent les accords dans une tonalité majeure ou mineure.
- **basse** : la taille des pas des contrebassistes, et la note d'approche avant un nouvel accord.
- **evaluation** : ce que le modèle sait faire sur 74 solos qu'il n'a jamais vus (voir ci-dessous).

## Résultats sur des solos jamais vus

| Exercice | Avant (règles écrites à la main) | Après apprentissage |
| --- | --- | --- |
| Reconnaître l'accord d'une mesure dans les notes du soliste | 11 % | 32 % |
| Mode Jam : choisir l’accord de la mesure suivante (sur le 4e temps) | 12 % | 34 % |
| Réflexe du 3e temps (le groupe rejoint un accord que tu dessines nettement) : déclenchements à tort | — | moins de 1 mesure sur 100 |
| Deviner l'accord suivant sans rien entendre (« le même » : 27 %) | — | 39 % (62 % dans les 3 premiers choix) |

Les solistes de la base jouent beaucoup de notes de passage et de tensions : retrouver l'accord exact
à partir d'une seule ligne mélodique est difficile, même pour un musicien.

## Refaire l'apprentissage

1. Télécharger `wjazzd.db` sur la page de la Weimar Jazz Database.
2. `node outils/apprendre.mjs chemin/vers/wjazzd.db`

## Licence

La Weimar Jazz Database est publiée sous licence
[Open Database License (ODbL) 1.0](http://opendatacommons.org/licenses/odbl/1.0/) ;
`jazz.json`, qui en est dérivé, est publié sous la même licence.
