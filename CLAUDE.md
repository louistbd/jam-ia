# Projet : app de jam IA pour saxophone

## Qui je suis
- Je suis saxophoniste alto. Je ne suis pas développeur.
- Parle-moi en français, simplement. Explique ce que tu fais sans jargon.

## Le projet
Une application web où je joue du sax et où un groupe virtuel
(batterie, contrebasse, piano, trompette) me suit et me répond en temps réel.
Le détail est dans `cahier-des-charges-jam-ia.md` : lis-le avant toute chose.

## Méthode de travail
- Un seul jalon à la fois, dans l'ordre du cahier des charges.
- Ne passe jamais au jalon suivant sans que j'aie validé le test au sax.
- À la fin de chaque étape, dis-moi exactement comment lancer l'app
  dans Chrome et quoi écouter.
- Écris le moins de code possible. Pas de fonctionnalité non demandée.
- Je décris ce que j'entends avec des mots de musicien
  (« trop raide », « piano trop chargé ») : traduis-les en réglages.

## Règles audio non négociables
- Aucun son déclenché par setTimeout ou setInterval : chaque note est
  programmée à l'avance sur l'horloge audio (AudioContext.currentTime).
- Micro : annulation d'écho, réduction de bruit et gain automatique désactivés.
- L'analyse du sax tourne dans un AudioWorklet et doit être disponible
  en moins de 50 ms.
- En interne, tout est en notes réelles. Seul l'affichage est transposé
  pour l'alto (une sixte majeure au-dessus).
- Écoute au casque uniquement.

## Leçons apprises
(À compléter : chaque problème audio résolu est noté ici, avec sa solution.)
- Batterie qui « se coupe » dès qu'on parle ou joue dans le micro, jusqu'au
  rechargement de la page : ce n'est pas l'app, c'est Windows qui baisse les
  autres sons (on l'entend encore, très faible, volume à fond). Solution :
  `mmsys.cpl` → onglet Communications → « Ne rien faire ».
