# Carnet de bord

Ce carnet dit où en est le projet, comment il est rangé, et ce que vaut chaque version de nos IA.
On y ajoute une ligne à chaque étape franchie et à chaque nouvelle version.

## Comment le projet est rangé

| Bloc | Ce qu'il fait | Où |
| --- | --- | --- |
| L'usine à données | Transforme des enregistrements en exemples d'entraînement : séparer les instruments, transcrire en notes, caler sur le tempo, trier. | `usine/` (créé à l'étape 2) |
| L'atelier d'entraînement | Fait apprendre les IA sur la carte graphique, puis note chaque version. | `entrainement/` |
| L'appli | Ce que tu ouvres dans Firefox : l'écoute du sax, le groupe, l'interface. | `src/`, `public/`, `index.html` |

Une exception : le « cerveau » de l'appli (le modèle de Stanford qui joue en direct) tourne en Python sur la
carte graphique. Ses fichiers (`serveur.py`, `direct.py`, `moteur.py`) sont donc dans `entrainement/`,
à côté de l'IA qu'ils font jouer. `lancer.bat` le démarre avec l'appli.

Les gros fichiers (données, environnement Python, enregistrements, sessions) vivent hors de OneDrive,
dans `%LOCALAPPDATA%\jam-ia`.

## À qui appartient l'IA

- Le modèle de départ (Anticipatory Music Transformer, Stanford) est sous licence Apache 2.0 : on a le droit
  de le modifier, de le réentraîner et de garder le résultat pour nous. La seule obligation est de citer
  Stanford et de joindre sa licence si un jour on distribue le modèle.
- Ce qu'on entraîne nous-mêmes (les nouveaux poids, l'usine, les réglages) est à nous.
- Ce qu'il a appris des disques reste pour un usage personnel : les enregistrements sont protégés.
  Pour une version qu'on vendrait ou qu'on partagerait, il faudra des données sous licence (voie 2)
  ou enregistrées par nous (voie 3).

## Les versions de nos IA

| Date | IA | Version | Appris sur | Résultat |
| --- | --- | --- | --- | --- |
| 13/10/2026 | Batteur | v1 | Groove MIDI (Google, CC BY 4.0), 13,6 h, 10 batteurs | Réseau GRU, 1 million de poids. Plus vivant que les règles, mais encore « pas réaliste » à ton oreille. |
| 13/10/2026 | Cerveau du trio | v0 | Rien de notre côté : le modèle de Stanford tel quel (Lakh MIDI, toutes musiques) | 70 à 77 % des notes dans l'accord, mais il recopie ses deux mesures d'intro. Une mesure écrite en 0,3 s. |

La contrebasse et le piano « Règles » ne sont pas des IA : ils suivent des règles écrites à la main.

## Où on en est (voie 1, plan détaillé dans le document « Plan des musiciens-agents »)

| Étape | État |
| --- | --- |
| 0. Carnet de bord | Fait le 14/10/2026 |
| 1. Choisir les disques | En attente de ta liste |
| 2. Séparer les instruments | À faire |
| 3. Transcrire en notes | À faire |
| 4. Caler sur le tempo | À faire |
| 5. Contrôle qualité | À faire |
| 6. Spécialiser l'IA | À faire |
| 7. Juger à l'oreille | À faire |
| 8. La brancher pour de bon (et suivre ton tempo) | À faire |
| 9. Apprendre avec toi | À faire |

## Ce qu'on a appris en chemin

Les problèmes audio résolus sont notés dans `CLAUDE.md`, rubrique « Leçons apprises ».
