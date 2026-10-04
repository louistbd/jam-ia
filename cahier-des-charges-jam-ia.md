# Cahier des charges — Prototype de jam IA pour saxophone alto

Oct 2, 2026 · @Vincent

## Objectif

La v0 doit prouver une seule chose : un saxophoniste alto joue ce qu'il veut, sans grille, et a l'impression que le groupe le suit.

- La batterie installe la pulsation avant qu'il joue.
- La contrebasse et le piano trouvent sa tonalité en quelques secondes, puis le suivent quand il en change.
- Le groupe suit son intensité : plus dense quand le sax monte, plus calme quand il se pose.
- Le piano, puis la trompette, répondent à ses phrases.
- Aucun retard audible : tout ce que joue le groupe tombe sur le temps.

Ce n'est pas un produit fini. C'est une démonstration à faire essayer à dix saxophonistes.

## Périmètre

La v0 est volontairement étroite : un instrument, un style, un tempo fixé au départ. L'harmonie, elle, est libre.

| Sujet | Dans la v0 | Plus tard |
| --- | --- | --- |
| Instrument du joueur | Saxophone alto | Autres instruments |
| Harmonie | Libre : le groupe détecte la tonalité du sax et la suit | Deviner l'accord exact à chaque note, grilles de standards |
| Style et tempo | Swing médium, tempo choisi avant de jouer (80 à 160 bpm) | Suivi du tempo du saxophoniste |
| Groupe | Piano, contrebasse, batterie, trompette | Autres formations |
| Intelligence | Règles musicales écrites en code | IA générative (Magenta RealTime 2) |
| Sons | Échantillons d'instruments | Synthèse réaliste par IA |
| Support | Ordinateur, navigateur Chrome, casque | Mobile, enceintes |
| Données | Tout reste sur l'ordinateur | Comptes, paiement, serveur |

## Déroulé d'une session

Le saxophoniste ne lit rien : il écoute la pulsation et il joue.

1. Il ouvre la page, branche son casque et autorise le micro.
2. Il choisit un tempo, ou garde celui proposé, et appuie sur démarrer.
3. La batterie joue seule et installe la pulsation.
4. Il joue quelques notes. L'app repère sa tonalité et sa couleur (majeur, mineur, blues).
5. La contrebasse entre dans cette tonalité, puis le piano.
6. Pendant qu'il joue, le piano l'accompagne par petits accords. Il fait une pause : le piano passe devant. Il reprend : le piano retourne à l'accompagnement.
7. Après quelques échanges, la trompette entre et dialogue avec lui.
8. S'il part dans une autre tonalité, le groupe le rejoint en une ou deux mesures.
9. Il s'arrête plusieurs mesures, ou appuie sur arrêter : le groupe conclut.

L'écran sert seulement de contrôle : tonalité détectée, intensité perçue, qui joue.

## Architecture

Le groupe ne réagit jamais directement à une note : deux couches préparent ce qui sera joué au temps suivant.

Schéma : Écoute du sax → Réflexe (à chaque temps) et Cerveau (à chaque mesure) → Séquenceur (programme chaque note en avance, sortie au casque).

Le réflexe ajuste l'intensité à chaque temps. Le cerveau choisit à chaque mesure le prochain accord dans la tonalité détectée, et décide qui répond au sax. Le séquenceur programme les notes à l'avance, donc le délai d'analyse ne s'entend pas.

Chaque musicien du groupe est un agent indépendant dans le code. Il a son rôle, il reçoit la même écoute du sax, il connaît l'accord en cours et il sait qui est au premier plan. Ajouter un instrument ou un style revient à ajouter ou remplacer un agent, sans toucher au reste.

## Spécifications détaillées

### Écoute du saxophone

L'app mesure en continu cinq choses sur le son du sax.

- **Note jouée** : détection de hauteur pour un instrument à une seule voix, sur la tessiture de l'alto (environ 138 à 830 Hz en notes réelles).
- **Tonalité** : centre tonal et couleur (majeur, mineur, blues), calculés sur les notes des huit dernières secondes environ. Méthode classique : l'histogramme des notes jouées est comparé à des profils de gammes, avec plus de poids pour les notes longues et récentes.
- **Volume** : niveau moyen lissé sur une mesure, ramené sur une échelle de 0 à 1 grâce à un calibrage automatique sur les premières notes.
- **Densité** : nombre de notes par mesure.
- **Silence** : repérer quand le sax s'arrête, pour marquer la fin d'une phrase et déclencher une réponse.

Un changement de tonalité n'est validé que s'il tient au moins une mesure, pour que le groupe ne saute pas à chaque note de passage. En interne, tout est en notes réelles. Seul l'affichage est transposé pour l'alto (une sixte majeure au-dessus).

### Section rythmique

La batterie tient le tempo. La contrebasse et le piano jouent dans la tonalité détectée et la suivent.

- **Batterie** : elle démarre seule. Swing à la cymbale ride, charleston sur les temps 2 et 4, trois niveaux d'intensité. Le tempo ne change pas pendant la session.
- **Entrées** : la contrebasse entre dès que la tonalité est stable, le piano une ou deux mesures après.
- **Choix des accords** : à chaque mesure, l'app choisit dans la tonalité l'accord qui contient le plus de notes jouées récemment par le sax. Sans indice clair, elle reste sur l'accord de tonique.
- **Contrebasse** : walking bass dans la gamme détectée, une note par temps, fondamentale de l'accord sur le premier temps.
- **Piano** : il joue en permanence. Pendant que le sax joue, il reste en retrait : petits accords sans fondamentale, rythmes tirés d'une banque de motifs classés du plus aéré au plus dense.
- **Réponse du piano** : quand le sax fait une pause, le piano passe au premier plan, puis retourne en retrait dès que le sax reprend. Il varie ses idées : écho de la dernière phrase du sax, courte phrase mélodique, accords plus appuyés, ou simplement de l'espace. Jamais deux fois la même idée de suite.
- **Intensité** : volume + densité du sax. Faible : piano espacé, batterie légère. Forte : piano dense, accents de batterie.
- **Changement de tonalité** : une fois validé, la contrebasse bascule au premier temps suivant, le piano dans la même mesure.

### Trompette

La trompette est une deuxième voix qui dialogue avec le sax, pas un accompagnement.

- Elle entre après quelques échanges entre le sax et le piano (par défaut après une minute de jeu, réglable).
- Elle ne joue que dans les silences du sax. S'il reprend, elle termine sa phrase en moins d'une mesure.
- Sa réponse reprend un élément de la phrase du sax : son rythme, son contour (montée ou descente) ou ses dernières notes, dans la tonalité en cours.
- Quand la trompette répond, le piano revient à l'accompagnement.

### Interface

Une seule page, lisible à deux mètres, sax en main. Rien à lire pour jouer.

- Tonalité détectée, affichée pour l'alto.
- Indicateur de qui joue : sax, piano, trompette.
- Réglages : tempo, volume de chaque instrument, délai d'entrée de la trompette.
- Deux jauges : niveau du micro et intensité perçue, pour vérifier que l'app entend bien.
- Boutons démarrer et arrêter.

## Choix techniques

La v0 est une application web qui tourne entièrement dans le navigateur, sans serveur. Les bibliothèques citées sont des propositions : Claude Code peut en choisir d'équivalentes.

| Sujet | Choix | Pourquoi |
| --- | --- | --- |
| Plateforme | Page web, Chrome sur ordinateur | Rien à installer, test immédiat |
| Langage | TypeScript, projet lancé avec Vite | Standard, bien maîtrisé par Claude Code |
| Audio | Web Audio API, analyse du micro dans un AudioWorklet | L'analyse ne bloque pas le son |
| Micro | Annulation d'écho, réduction de bruit et gain automatique désactivés | Ces traitements déforment le son du sax |
| Détection de note | Algorithme YIN ou McLeod (par exemple la bibliothèque pitchy) | Fiable sur un instrument à une voix |
| Horloge | Chaque note programmée à l'avance sur l'horloge audio, environ 100 ms d'anticipation | Le groupe tombe sur le temps, sans retard |
| Sons | Échantillons libres de droits (par exemple via Tone.js) | Qualité correcte sans IA |
| Écoute | Casque obligatoire | Sinon le micro entend le groupe |

Deux règles ne se négocient pas. Aucun son n'est déclenché par un minuteur du navigateur (`setTimeout`). Et l'analyse du sax doit être disponible en moins de 50 ms.

## Étapes de construction

Six jalons, à demander un par un à Claude Code. On ne passe au suivant que lorsque le test au sax est validé.

| Jalon | Ce que Claude Code construit | Ce que tu vérifies au sax |
| --- | --- | --- |
| 1. La batterie joue | Batterie swing à tempo réglable | Ça swingue et tu as envie de jouer dessus |
| 2. L'app entend le sax | Micro, détection de note, volume, densité, jauges à l'écran | La note affichée est la bonne, du grave à l'aigu |
| 3. L'app trouve ta tonalité | Détection du centre tonal et de la couleur, affichés à l'écran | Tu joues dans une tonalité, puis dans une autre : l'écran suit en une ou deux mesures |
| 4. Le groupe te suit | Contrebasse et piano dans la tonalité détectée, intensité pilotée par ton jeu | Les accords collent à ce que tu joues, et le groupe te rejoint quand tu changes |
| 5. Le piano et la trompette répondent | Réponses dans tes silences, dérivées de ta phrase | La réponse rappelle ce que tu viens de jouer, sans le copier |
| 6. Session complète | Entrées progressives, fin, réglages | Cinq minutes de jeu libre sans bug |

Pour démarrer : donne ce document entier à Claude Code et écris « Lis ce cahier des charges et construis uniquement le jalon 1 ». Après chaque test, décris ce que tu as entendu avec tes mots de musicien : c'est toi qui juges si ça sonne.

## Critères de réussite

La v0 est réussie si au moins cinq saxophonistes sur dix relancent une deuxième session sans qu'on le leur demande.

Avant ce test, cinq vérifications techniques :

- [ ] Aucun décalage audible entre le groupe et la batterie pendant cinq minutes.
- [ ] La note détectée est juste au moins neuf fois sur dix en jeu normal.
- [ ] La tonalité détectée est la bonne après huit secondes de jeu.
- [ ] Après un changement de tonalité, le groupe a rejoint le sax en deux mesures au plus.
- [ ] Un changement d'intensité du sax s'entend dans le groupe en moins d'une mesure.

## Après la v0

Si le test est concluant, l'ordre conseillé est le suivant :

1. D'autres styles (funk, bossa, ballade).
2. Un groupe qui suit aussi le tempo du saxophoniste.
3. Une IA générative (Magenta RealTime 2) pour des réponses originales, au-delà des règles.
4. Des sons réalistes par synthèse IA, la trompette en priorité.
5. Une version téléphone.

Les étapes 3 et 4 demandent un développeur spécialisé en audio ou en apprentissage automatique.
