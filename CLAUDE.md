# Projet : Jami, l'app de jam IA pour saxophone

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
- Batteur-agent, niveaux : les couches de Virtuosity Drums sont très inégales (toms
  20 dB au-dessus de la ride, sauts de 18 dB d'une couche à l'autre). Chaque couche
  est ramenée à son niveau mesuré au chargement, puis placée sur une courbe de
  nuance commune (batteur.ts, MIXAGE et COURBE). NIVEAU a été réglé par rendu hors
  ligne pour sonner comme l'ancien batteur à « Moyen » : refaire la mesure si on
  change de sons ou de modèle.
- Batteur-agent, nuances : le réseau suit mal l'énergie demandée (il garde la nuance
  de ce qu'il vient de jouer). La nuance d'ensemble est appliquée au moment de jouer.
- Cerveau (modèle de Stanford), ton sax : il doit être donné comme une partie à
  accompagner (des « contrôles », comme la mélodie à l'entraînement). Donné comme
  une note du groupe, le modèle se met à l'imiter au piano et s'emballe (plus de
  100 notes par mesure). Sur la RTX 4050 : ne calculer que la prédiction du dernier
  jeton, et rejouer le pas d'un jeton d'un bloc (CUDA graph, moteur.py), sinon
  « out of memory » puis 27 ms par pas.
- Batteur-agent, dérive : en jouant seul, un réseau peut perdre un geste pour de bon
  (le charleston au pied disparaissait). Remède : en faire une intention explicite
  (« pied sur 2 et 4 ») et tirer à température 0,85. Vérifier sur plusieurs parties
  (batteur.test.ts en joue six), jamais sur une seule.
- Cerveau, entraînement sur la RTX 4050 (6 Go) : au-delà de la mémoire de la carte, Windows déborde sur
  la mémoire de l'ordinateur sans aucune erreur, et tout devient trois fois plus lent. Lire 2 exemples à
  la fois (atelier.py) : 4 Go, 3,5 s par pas de 32 exemples. Mesurer avec `atelier.py --essai`.
- Cerveau, langue : l'entraînement et le direct doivent écrire le flux exactement pareil (langage.py).
  Le soliste n'est montré qu'avec trois mesures de retard, comme en direct où chaque mesure est demandée
  deux mesures à l'avance ; sinon le cerveau croit que tu te tais et remplit.
- Cerveau, silences : un musicien qui a choisi de se taire relit son silence et s'y enferme (le piano de
  la v0 ne jouait plus jamais). Muet depuis une mesure, il n'a plus le droit de se taire (serveur.py).
- Fichiers invisibles : l'appli Claude est une appli « empaquetée » de Windows. Tout ce que ses programmes
  écrivent dans AppData (%LOCALAPPDATA%, %APPDATA%) est rangé dans son dossier privé et reste invisible
  quand Vincent double-clique sur un .bat. Tout vit donc dans %USERPROFILE%\jam-ia (environnement Python,
  données, modèles, sessions). Pour refaire l'environnement depuis Claude : uv sync avec
  UV_PROJECT_ENVIRONMENT=%USERPROFILE%\jam-ia\venv et --python vers un Python hors AppData
  (%USERPROFILE%\.local\share\uv\python).
- Cerveau, piano qui s'emballe (v1 : jusqu'à 55 notes par mesure, du grave extrême à l'aigu extrême) : le juge
  (juge.py) note chaque mesure avec la théorie (notes de l'accord, notes à éviter, registre, densité, conduite
  des voix) ; le cerveau en propose trois, on garde la meilleure, avec une tessiture et un nombre de notes
  maximum (serveur.py). Mesuré sur Autumn Leaves : 112 notes au lieu de 508, 90 % dans l'accord.
- Entraînement v2 disparu (15/10) : le journal de Windows montre l'ordinateur débranché et mis en veille à 17 h 17,
  35 min après le début, avant la première sauvegarde (elle attendait 15 min ET un examen). Garder l'empêchement de
  veille ne suffit pas : capot fermé, Windows dort quand même. Sauvegarde à chaque examen et journal.txt (atelier.py).
- Usine audio (Jamendo) : l'étiquette « jazz » couvre du nu jazz, de l'electro jazz et du lounge, où la basse ne marche
  pas sur les temps ; les exclure dans la liste (usine_audio.py, EXCLUS). La liste MTG-Jamendo compte peu d'artistes de
  jazz acoustique : à deux morceaux par artiste, il n'en restait que 21. Demucs 4.1 n'a plus besoin de torchaudio ; son
  modèle (84 Mo) est rangé dans %USERPROFILE%\.cache\huggingface.
- Python bloqué (20/10) : le Contrôle intelligent des applications de Windows s'est mis à bloquer le python.exe de
  l'environnement (%USERPROFILE%\jam-ia\venv\Scripts), sans message clair. Les .bat lancent le Python de base
  (%USERPROFILE%\.local\share\uv\python\cpython-3.12-…) avec PYTHONPATH vers les paquets de l'environnement.
  Ne pas toucher au réglage de Windows. Pour mes propres commandes : même chose.
