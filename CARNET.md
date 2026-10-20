# Jami · Carnet de bord

Jami (« jam » + « ami ») : ton groupe de jazz qui t'écoute et joue avec toi. Nom choisi le 16/10/2026.

Ce carnet dit où en est le projet, comment il est rangé, et ce que vaut chaque version de nos IA.
On y ajoute une ligne à chaque étape franchie et à chaque nouvelle version (l'atelier ajoute lui-même
les versions qu'il entraîne).

## Entraîner le cerveau

Double-clique sur `entrainer.bat`, ferme l'appli avant, et laisse l'ordinateur branché, écran ouvert
(capot fermé, Windows le met en veille et l'entraînement s'arrête). Ce qui s'est passé est noté heure par heure
dans `%USERPROFILE%\jam-ia\modeles\cerveau\journal.txt`.
Ta carte graphique travaille seule, quelques heures au plus (3 h 30 mesurées). Tu peux fermer la fenêtre à tout
moment : relancé, l'entraînement reprend où il en était. À la fin, la nouvelle version (v1, v2…) s'ajoute
au tableau des versions ci-dessous, avec son bulletin et un extrait à écouter, et l'appli la prend au prochain
lancement de `lancer.bat`.

## Juger à l'oreille

Double-clique sur `comparer.bat` (appli fermée) : les deux dernières versions du cerveau jouent le même extrait,
tirées au sort en A et B. Tu dis laquelle tu préfères, et on te dit qui était qui. Tes avis s'ajoutent à
`%USERPROFILE%\jam-ia\essais\ecoutes.json`. Pendant le jeu, les boutons « J'aime » et « Pas ça » (touches J et N)
notent ton avis dans le journal de la session.

## Comment le projet est rangé

| Bloc | Ce qu'il fait | Où |
| --- | --- | --- |
| L'usine à données | Transforme des enregistrements en exemples d'entraînement : qui joue quoi, sur quels accords, avec quel soliste. | `entrainement/usine.py` |
| L'usine audio | Prend de vrais enregistrements libres (Jamendo), sépare la contrebasse avec Demucs, trouve les temps, la basse et les accords, et trie. | `entrainement/usine_audio.py`, `oreille.py` |
| L'atelier d'entraînement | Fait apprendre le cerveau sur la carte graphique, le note sur des morceaux qu'il n'a jamais entendus, publie chaque version. | `entrainement/atelier.py` |
| Le cerveau en direct | Le cerveau qui joue avec toi : il écrit la contrebasse et le piano, mesure après mesure. | `entrainement/serveur.py`, `direct.py`, `moteur.py` |
| La langue du cerveau | La façon d'écrire la musique pour le cerveau, la même à l'entraînement et en direct. | `entrainement/langage.py` |
| L'appli | Ce que tu ouvres dans Firefox : l'écoute du sax, le groupe, l'interface. | `src/`, `public/`, `index.html` |

Le batteur IA a son propre entraînement (`entrainement/batteur.py`) et joue dans l'appli (`src/batteur.ts`).

Les gros fichiers (données, environnement Python, modèles entraînés, essais à écouter, sessions) vivent hors
de OneDrive, dans `%USERPROFILE%\jam-ia`.

## Qui joue quoi

| Mode | Batterie | Contrebasse et piano |
| --- | --- | --- |
| Sur une grille | Batteur IA | Le piano rejoue les mains de vrais pianistes (18 600 fragments de comping) ; la contrebasse marche avec ses règles ; le cerveau IA prend les solos de piano dans tes silences |
| Jam libre | Batteur IA | Des règles qui suivent ton sax : le cerveau a besoin d'une grille pour l'instant |
| En solo | Personne | Personne |

## À qui appartient l'IA

- Le modèle de départ (Anticipatory Music Transformer, Stanford) est sous licence Apache 2.0 : on a le droit
  de le modifier, de le réentraîner et de garder le résultat pour nous. La seule obligation est de citer
  Stanford et de joindre sa licence si un jour on distribue le modèle.
- Ce qu'on entraîne nous-mêmes (les nouveaux poids, l'usine, les réglages) est à nous.
- Les données : la Jazz Trio Database (Cheston et coll., 2024 ; annotations libres, licence MIT, pour la
  recherche et l'enseignement) et la Weimar Jazz Database (Jazzomat, licence ODbL 1.0). Pour une version
  qu'on vendrait, il faudra relire ces licences, ou des données enregistrées par nous.

## Les versions de nos IA

| Date | IA | Version | Appris sur | Résultat |
| --- | --- | --- | --- | --- |
| 13/10/2026 | Batteur | v1 | Groove MIDI (Google, CC BY 4.0), 13,6 h, 10 batteurs | Réseau GRU, 1 million de poids. Plus vivant que les règles, mais encore « pas réaliste » à ton oreille. |
| 13/10/2026 | Cerveau du trio | v0 | Rien de notre côté : le modèle de Stanford tel quel (Lakh MIDI, toutes musiques) | 70 à 77 % des notes dans l'accord, mais il recopie ses deux mesures d'intro. Une mesure écrite en 0,3 s. |
| 14/10/2026 | Cerveau (contrebasse et piano) | v0, examen de départ | Rien : le modèle de Stanford, examiné sur 453 extraits de trios et 55 de solos qu'il ne connaît pas | Il devine la note exacte du pianiste 18 % du temps, celle du bassiste 36 % ; le moment exact (à 30 ms près) 56 % et 78 %. C'est la note à battre. |
| 14/10/2026 | Cerveau (contrebasse et piano) | v1 | 41 h de trios (le piano de la Jazz Trio Database) et 5.5 h de solos avec contrebasse (Weimar Jazz Database), chacun dans 4 tonalités | piano : notes exactes 22 % → 32 %; contrebasse : notes exactes 33 % → 41 %. Entraîné en 1 h 50. |
| 15/10/2026 | Cerveau (contrebasse et piano) | v1 + juge | Le juge (juge.py) choisit chaque mesure parmi trois propositions du cerveau | Autumn Leaves, 16 mesures : piano de 508 à 112 notes, de 79 % à 90 % dans l'accord, registre de 12-108 à 46-70 ; contrebasse de 58 % à 71 % dans l'accord. Une mesure écrite en 0,8 à 1,4 s. |
| 18/10/2026 | Cerveau (contrebasse et piano) | v2 | 41 h de trios (le piano de la Jazz Trio Database, accompagnement et main droite) et 12.1 h de solos de la Weimar Jazz Database (soliste et contrebasse), et 1.8 h de jazz enregistré (Jamendo, contrebasse séparée par Demucs), dans plusieurs tonalités | piano : notes exactes 32 % → 32 %; contrebasse : notes exactes 40 % → 43 %; soliste : notes exactes 0 % → 38 %. Entraîné en 1 h 16. |
| 20/10/2026 | Piano | Les mains des pianistes | 18 600 demi-mesures de main gauche de la Jazz Trio Database (`mains.py`) : accords justes, pleins, sans fondamentale | Le cerveau accompagnait « n'importe comment » (ton verdict du 19/10) : le piano rejoue maintenant de vrais fragments, transposés sur la grille, choisis dans la gamme du moment et près du registre du précédent. |

La contrebasse et le piano « Règles » ne sont pas des IA : ils suivent des règles écrites à la main.

## Où on en est

Tu n'avais pas de disques : on est parti des enregistrements gratuits déjà sur l'ordi, où des chercheurs ont
déjà séparé les instruments et relevé les notes (étapes 2 à 4 du plan de départ).

| Étape | État |
| --- | --- |
| 0. Carnet de bord | Fait le 14/10/2026 |
| 1. Choisir les données | Fait le 14/10 : 1 294 extraits de trios (Jazz Trio Database) et 456 solos (Weimar Jazz Database) |
| 2 à 4. Séparer, transcrire, caler sur le tempo | Déjà fait par les chercheurs pour ces données ; le 17/10, notre propre usine audio le fait sur des enregistrements libres de Jamendo (contrebasse, temps, accords) |
| 5. Contrôle qualité | Fait le 14/10 : 90 trios en 3/4 et 250 solos à la ligne de basse peu crédible écartés. Restent 41 h de piano et 5,5 h de contrebasse |
| 6. Spécialiser l'IA | Prêt : à lancer avec `entrainer.bat` (essai de 12 pas réussi le 14/10) |
| 7. Juger à l'oreille | Fait le 17/10 : écoute à l'aveugle (`comparer.bat`) et avis pendant le jeu |
| 8. La brancher pour de bon | Fait le 14/10 : sur une grille, le cerveau joue contrebasse et piano, le batteur IA la batterie, et tout suit les changements de tempo. Reste : suivre TON tempo quand tu accélères ou ralentis |
| 9. Apprendre avec toi | À faire |

## Ce qu'on a appris en chemin

Les problèmes résolus sont notés dans `CLAUDE.md`, rubrique « Leçons apprises ».
