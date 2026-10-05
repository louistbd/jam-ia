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
- Sur Chrome, la batterie devient presque inaudible dès que le micro capte une
  voix, jusqu'au rechargement de la page (l'app continue pourtant de la jouer).
  Ni le réglage Windows « Communications → Ne rien faire », ni la fermeture de
  Discord/Teams, ni des contextes audio séparés n'ont suffi. Sur Firefox, tout
  marche : utiliser Firefox. Cause exacte sur Chrome non trouvée.
- Équilibre du groupe : les échantillons de batterie sont enregistrés très bas
  (ride : crête −11 dB) alors que contrebasse et piano sont normalisés ; sans
  correction, la contrebasse sortait 30 dB au-dessus de la ride. Les gains
  d'équilibre (groupe.ts, EQUILIBRE) ont été mesurés en rendant 8 mesures dans
  un OfflineAudioContext : refaire cette mesure si on change un échantillon.
- Contrebasse et piano qui n'entraient jamais : le seuil de « preuve » de la
  première gamme portait sur une mémoire qui s'efface ; avec les respirations
  entre les phrases, il n'était jamais atteint. Compter le temps joué total
  (harmonie.ts, tempsJoue). Tester toujours avec des pauses entre les phrases.
- Aucune décision musicale ne doit dépendre de l'affichage : requestAnimationFrame
  s'arrête quand la page est cachée. Exemple : « Nouvelle grille » se cale sur le
  dernier temps programmé par l'horloge, pas sur la mesure affichée.
