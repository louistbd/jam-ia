// Vérification du groupe : `npm test`.
// Accords de la gamme, cerveau du mode Jam, grilles du mode Grille, conduite, walking bass,
// voicings et rythmes du piano.
import { FIGURES, choisirFigure } from './batterie.ts';
import { ConduiteGrille, ConduiteJam, troncon } from './conduite.ts';
import { LigneDeBasse } from './contrebasse.ts';
import { STYLES, genererGrille, type Grille, type StyleGrille } from './grilles.ts';
import { ACCORDS, Harmonie, accordsDeLaGamme, gammeDeLAccord, memeAccord, type Accord, type Gamme, type TypeGamme } from './harmonie.ts';
import { densiteVoulue, fragment, voicing } from './piano.ts';

const NOMS = ['Do', 'Ré♭', 'Ré', 'Mi♭', 'Mi', 'Fa', 'Fa♯', 'Sol', 'La♭', 'La', 'Si♭', 'Si'];
const nom = (a: Accord | null) => (a ? `${NOMS[a.fondamentale]}${a.type}` : '—');
let erreurs = 0;
const verifier = (ok: boolean, message: string) => {
  console.log(`${ok ? '✓' : '✗'} ${message}`);
  if (!ok) erreurs++;
};
let graine = 1;
const hasard = () => ((graine = (graine * 16807) % 2147483647) / 2147483647);

// 1. Accords et gammes d'accord.
const liste = (tonique: number, type: TypeGamme) => accordsDeLaGamme({ tonique, type }).map(nom).join(' ');
verifier(liste(0, 'majeur') === 'Domaj7 Rém7 Mim7 Famaj7 Sol7 Lam7 Sim7♭5', `Do majeur : ${liste(0, 'majeur')}`);
verifier(liste(9, 'mineur harmonique').includes('Mi7'), `La mineur harmonique : ${liste(9, 'mineur harmonique')}`);
verifier(liste(5, 'blues') === 'Fa7 Si♭7 Do7', `Fa blues : ${liste(5, 'blues')}`);
const doM: Gamme = { tonique: 0, type: 'majeur' };
const noms = (pcs: number[]) => pcs.map((p) => NOMS[p]).join(' ');
const gammes: [Accord, string][] = [
  [{ fondamentale: 9, type: '7' }, 'Ré♭'], // La7 en Do : Do♯ (écrit Ré♭ ici) à la place de Do
  [{ fondamentale: 4, type: '7' }, 'La♭'], // Mi7 vers La m : Sol♯ (écrit La♭ ici)
  [{ fondamentale: 5, type: 'm7' }, 'Mi♭'], // Fa m7 (emprunt) : La♭ et Mi♭
];
for (const [a, attendue] of gammes) {
  const g = gammeDeLAccord(a, doM);
  verifier(g.length === 7 && noms(g).includes(attendue), `gamme de ${nom(a)} en Do majeur : ${noms(g)}`);
}

// 2. Cerveau (mode Jam) : accord de la mesure suivante.
const h = new Harmonie();
let heure = 0;
let mesure = 0;
function jouerMesure(notes: (number | null)[]) {
  h.nouvelleMesure(++mesure, heure);
  for (const n of notes) for (let k = 0; k < 0.25 / 0.005; k++) h.ajouter(n, (heure += 0.005), 2);
}
const doMajeur = [60, 64, 67, 64, 65, 71, 60, 60]; // finit sur la tonique
for (let i = 0; i < 6; i++) jouerMesure(i % 2 ? [62, 65, 64, 62, 71, 72, 60, null] : doMajeur);
verifier(h.gamme?.tonique === 0 && h.gamme.type === 'majeur', `gamme installée : ${h.gamme ? NOMS[h.gamme.tonique] + ' ' + h.gamme.type : 'aucune'}`);
const essais: [string, (number | null)[], string][] = [
  ['Fa La Do Mi', [65, 69, 72, 76, 72, 69, 65, 64], 'Famaj7'],
  ['Sol Si Ré Fa', [67, 71, 74, 77, 74, 71, 67, 65], 'Sol7'],
  ['Ré Fa La Do', [62, 65, 69, 72, 69, 65, 62, 60], 'Rém7'],
  ['silence', [null, null, null, null, null, null, null, null], 'Domaj7'],
  ['Do Mi seulement', [60, null, null, null, 64, null, null, null], 'Domaj7'],
];
for (const [titre, notes, attendu] of essais) {
  for (let i = 0; i < 3; i++) jouerMesure(doMajeur); // la gamme reste Do majeur
  jouerMesure(notes);
  jouerMesure([null, null, null, null, null, null, null, null].map((_, i) => notes[i % notes.length]));
  const choisi = nom(h.accordSuivant(null));
  verifier(choisi === attendu, `${titre} → ${choisi} (attendu ${attendu})`);
}
// Le choix se fait sur le 4e temps : on n'a entendu que les trois premiers temps de la mesure.
for (let i = 0; i < 3; i++) jouerMesure(doMajeur);
jouerMesure([65, 69, 72, 76, 72, 69, 65, 64]);
jouerMesure([67, 71, 74, 77, 74, 71]);
const apresFa = nom(h.accordSuivant({ fondamentale: 5, type: 'maj7' }));
verifier(apresFa === 'Sol7', `Fa maj7 puis Sol Si Ré Fa → ${apresFa}`);

// Fin de section sans indice clair : le groupe ramène la tonique par II – V (mesures 7 et 8 sur 8).
const silencieuse = new Harmonie();
silencieuse.gamme = doM;
const jam = new ConduiteJam(silencieuse);
for (let n = 0; n < 40; n++) jam.preparer(n, n * 0.5);
const fin = [6, 7, 8, 9].map((m) => nom(jam.accords.get(m) ?? null)).join(' ');
verifier(fin === 'Domaj7 Rém7 Sol7 Domaj7', `jam, sax silencieux, mesures 6 à 9 : ${fin}`);
verifier(jam.jouent(1).contrebasse && !jam.jouent(2).piano && jam.jouent(3).piano, 'jam : contrebasse dès la gamme, piano deux mesures après');

// Réflexe du 3e temps : un arpège net de Do7 sur les deux premiers temps → le groupe passe à Do7 tout de suite ;
// une simple gamme ne fait rien changer.
for (const [titre, notes, attendu] of [
  ['arpège Do Mi Sol Si♭', [60, 64, 67, 70], 'Do7'],
  ['gamme Fa Sol La Si♭', [65, 67, 69, 70], '—'],
] as const) {
  const reflexe = new Harmonie();
  reflexe.gamme = { tonique: 5, type: 'majeur' };
  const jamReflexe = new ConduiteJam(reflexe);
  jamReflexe.entreeBasse = 1;
  jamReflexe.accords.set(1, { fondamentale: 5, type: 'maj7' });
  let t = 0;
  reflexe.nouvelleMesure(1, 0);
  for (const n of notes) for (let k = 0; k < 0.25 / 0.005; k++) reflexe.ajouter(n, (t += 0.005), 2);
  jamReflexe.preparer(2, 1); // 3e temps de la mesure 1
  verifier(nom(jamReflexe.milieux.get(1) ?? null) === attendu, `réflexe du 3e temps, ${titre} → ${nom(jamReflexe.milieux.get(1) ?? null)}`);
}

// 3. Grilles : toutes les formes, dans toutes les tonalités, avec des tirages variés.
const LONGUEURS: Record<StyleGrille, number> = { blues: 12, majeur: 16, mineur: 16, aaba: 32, modal: 16 };
for (const style of Object.keys(STYLES) as StyleGrille[]) {
  let malFormees = 0, nonResolues = 0, debutsFaux = 0;
  for (let k = 0; k < 240; k++) {
    const g = genererGrille(style, k % 12, hasard);
    const accords = g.mesures.flat();
    if (g.mesures.length !== LONGUEURS[style] || g.mesures.some((m) => m.length < 1 || m.length > 2)) malFormees++;
    if (accords[0].fondamentale !== g.gamme.tonique) debutsFaux++;
    // Toute dominante se résout : quinte en dessous, demi-ton en dessous (substitution),
    // ou ♭VII7 → I (porte de derrière). La dernière mesure relance la première.
    if (style === 'majeur' || style === 'mineur' || style === 'aaba') {
      accords.forEach((a, i) => {
        if (a.type !== '7') return;
        const s = accords[(i + 1) % accords.length];
        const saut = (s.fondamentale - a.fondamentale + 12) % 12;
        if (![5, 11, 2].includes(saut) || (saut === 2 && s.fondamentale !== g.gamme.tonique)) nonResolues++;
      });
    }
  }
  verifier(malFormees === 0 && debutsFaux === 0 && nonResolues === 0,
    `${STYLES[style]} : ${malFormees} mal formée(s), ${debutsFaux} début(s) hors tonique, ${nonResolues} dominante(s) non résolue(s)`);
}
const exemple = genererGrille('majeur', 0, hasard);
console.log(`  exemple (Do majeur) : ${exemple.mesures.map((m) => m.map(nom).join(' ')).join(' | ')}`);

// 4. Conduite d'une grille : décompte, boucle, nouvelle grille au tour suivant, relances.
const blues: Grille = genererGrille('blues', 5, hasard);
const majeur: Grille = genererGrille('majeur', 0, hasard);
const conduite = new ConduiteGrille(blues);
verifier(conduite.decompte(1) && conduite.accordAu(3) === null, 'grille : la mesure 1 est le décompte');
verifier(memeAccord(conduite.accordAu(4), blues.mesures[0][0]) && memeAccord(conduite.accordAu(4 + 12 * 4), blues.mesures[0][0]), 'grille : mesure 2 = début de la grille, et elle boucle');
conduite.changer(majeur, 5); // demandé pendant le premier tour (mesures 2 à 13)
verifier(memeAccord(conduite.accordAu(4 * 12), blues.mesures[11][0]) && memeAccord(conduite.accordAu(4 * 13), majeur.mesures[0][0]), 'nouvelle grille : elle commence au tour suivant');
verifier(conduite.finDeSection(13) && !conduite.finDeSection(12), 'relance de batterie sur la dernière mesure du tour');
const deuxAccords = (k: number): Accord => (k % 4 < 2 ? { fondamentale: 2, type: 'm7' } : { fondamentale: 7, type: '7' });
const [premier, second] = [troncon(0, deuxAccords), troncon(2, deuxAccords)];
verifier(premier.reste === 2 && nom(premier.cible) === 'Sol7' && second.pos === 0 && second.reste === 2 && nom(second.cible) === 'Rém7',
  'mesure à deux accords : chacun dure deux temps et mène au suivant');

// 5. Walking bass sur 400 mesures d'accords tirés au hasard dans des gammes au hasard.
const basse = new LigneDeBasse();
let horsTessiture = 0, sautsTropGrands = 0, premiersTempsFaux = 0, approchesProches = 0, approches = 0;
let gamme: Gamme = doM;
let accord = accordsDeLaGamme(gamme)[0];
let precedente: number | null = null;
for (let m = 0; m < 400; m++) {
  if (m % 16 === 0) gamme = { tonique: Math.floor(hasard() * 12), type: (['majeur', 'mineur', 'dorien', 'blues', 'mineur harmonique'] as const)[m % 5] };
  const choix = accordsDeLaGamme(gamme);
  const suivant = choix[Math.floor(hasard() * choix.length)];
  for (let t = 0; t < 4; t++) {
    const note = basse.prochaine(accord, { pos: t, reste: 4 - t, cible: suivant, suite: false }, gammeDeLAccord(accord, gamme), 1, hasard);
    if (note < 28 || note > 50) horsTessiture++;
    if (precedente !== null && Math.abs(note - precedente) > 7) sautsTropGrands++;
    if (t === 0 && note % 12 !== accord.fondamentale) premiersTempsFaux++;
    if (t === 0 && m > 0) {
      approches++;
      if (Math.abs(note - precedente!) <= 2) approchesProches++;
    }
    precedente = note;
  }
  accord = suivant;
}
verifier(premiersTempsFaux === 0, `fondamentale au début de chaque accord (${premiersTempsFaux} erreur(s))`);
verifier(horsTessiture === 0, `toujours entre Mi1 et Ré3 (${horsTessiture} note(s) hors tessiture)`);
verifier(sautsTropGrands === 0, `jamais plus d'une quinte entre deux notes (${sautsTropGrands} saut(s))`);
verifier(approchesProches / approches > 0.7, `dernier temps qui mène au suivant par un ou deux demi-tons : ${Math.round((100 * approchesProches) / approches)} %`);

// 6. Voicings du piano : sans fondamentale, dans le médium, enchaînés au plus près.
const deuxCinqUn: Accord[] = [{ fondamentale: 2, type: 'm7' }, { fondamentale: 7, type: '7' }, { fondamentale: 0, type: 'maj7' }];
let prec: number[] | null = null;
let mouvement = 0;
for (const a of [...deuxCinqUn, ...deuxCinqUn]) {
  const v = voicing(a, gammeDeLAccord(a, doM), prec);
  verifier(v.length === 4 && !v.some((n) => n % 12 === a.fondamentale) && v[0] >= 50 && v[3] <= 77, `${nom(a)} → ${v.map((n) => NOMS[n % 12]).join(' ')} (${v.join(' ')})`);
  if (prec) mouvement += v.reduce((s, n, k) => s + Math.abs(n - prec![k]), 0) / 4;
  prec = v;
}
verifier(mouvement / 5 <= 2.5, `II-V-I : chaque voix bouge de ${(mouvement / 5).toFixed(1)} demi-ton(s) en moyenne`);
const mi7: Accord = { fondamentale: 4, type: '7' };
const mi7Notes = voicing(mi7, gammeDeLAccord(mi7, { tonique: 9, type: 'mineur harmonique' }), null).map((n) => NOMS[n % 12]);
verifier(mi7Notes.includes('Fa') && mi7Notes.includes('Do'), `Mi7 en La mineur harmonique prend ♭9 et ♭13 : ${mi7Notes.join(' ')}`);

// 7. Les mains de vrais pianistes : justes sur la grille, dans le médium, bien enchaînées, plus denses quand c'est intense.
let centre = 62, horsGamme = 0, horsRegistre = 0, saut = 0, attaquesCalme = 0, attaquesIntense = 0;
for (let i = 0; i < 120; i++) {
  const a = deuxCinqUn[i % 3];
  const gamme = gammeDeLAccord(a, doM);
  const f = fragment(a, gamme, i < 60 ? 0.1 : 0.9, centre, hasard)!;
  const permises = [...ACCORDS[a.type].notes.map((n) => (a.fondamentale + n) % 12), ...gamme];
  horsGamme += f.filter(([, , h]) => !permises.includes(h % 12)).length;
  horsRegistre += f.filter(([, , h]) => h < 48 || h > 81).length;
  const nouveau = f.reduce((s, n) => s + n[2], 0) / f.length;
  saut += Math.abs(nouveau - centre) / 120;
  centre = nouveau;
  const attaques = new Set(f.map(([p]) => Math.round(p * 6))).size;
  if (i < 60) attaquesCalme += attaques / 60;
  else attaquesIntense += attaques / 60;
}
verifier(horsGamme === 0 && horsRegistre === 0, `fragments de pianistes : ${horsGamme} note(s) hors de l'accord et de la gamme, ${horsRegistre} hors du médium`);
verifier(saut < 4, `les mains bougent peu : ${saut.toFixed(1)} demi-ton(s) en moyenne d'un fragment à l'autre`);
verifier(attaquesCalme < attaquesIntense, `plus dense quand c'est intense : ${attaquesCalme.toFixed(1)} puis ${attaquesIntense.toFixed(1)} attaques par demi-mesure`);
verifier(densiteVoulue(0.6, true) < densiteVoulue(0.6, false), 'le piano se fait plus discret quand le sax joue');
verifier(densiteVoulue(0.6, true, 8) < densiteVoulue(0.6, true, 2), 'et encore plus quand le sax joue beaucoup de notes');

// 8. Batterie : figures de comping plus actives quand c'est intense, plus discrètes quand le sax joue.
const coups = (niveau: 1 | 2 | 3, saxActif: boolean) => {
  let f = 0, total = 0, repetees = 0;
  for (let i = 0; i < 400; i++) {
    const g = choisirFigure(niveau, saxActif, f, hasard);
    if (g === f && g > 0) repetees++;
    total += FIGURES[g].length;
    f = g;
  }
  return { moyenne: total / 400, repetees };
};
const [calme, fort, fortSax] = [coups(1, false), coups(3, false), coups(3, true)];
verifier(calme.moyenne < fortSax.moyenne && fortSax.moyenne < fort.moyenne && calme.repetees + fort.repetees === 0,
  `batterie : ${calme.moyenne.toFixed(1)} coups/mesure au calme, ${fortSax.moyenne.toFixed(1)} à fond quand le sax joue, ${fort.moyenne.toFixed(1)} à fond dans ses silences`);

if (erreurs) throw new Error(`${erreurs} vérification(s) en échec`);
console.log('OK');
