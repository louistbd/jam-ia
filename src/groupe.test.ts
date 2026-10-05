// Vérification du groupe (jalon 4) : `npm test`.
// Accords de la gamme, choix de l'accord suivant, walking bass, voicings et rythmes du piano.
import { LigneDeBasse } from './contrebasse.ts';
import { Harmonie, accordsDeLaGamme, type Accord, type Gamme, type TypeGamme } from './harmonie.ts';
import { choisirMotif, voicing } from './piano.ts';

const NOMS = ['Do', 'Ré♭', 'Ré', 'Mi♭', 'Mi', 'Fa', 'Fa♯', 'Sol', 'La♭', 'La', 'Si♭', 'Si'];
const nom = (a: Accord | null) => (a ? `${NOMS[a.fondamentale]}${a.type}` : '—');
let erreurs = 0;
const verifier = (ok: boolean, message: string) => {
  console.log(`${ok ? '✓' : '✗'} ${message}`);
  if (!ok) erreurs++;
};

// 1. Accords de la gamme.
const liste = (tonique: number, type: TypeGamme) => accordsDeLaGamme({ tonique, type }).map(nom).join(' ');
verifier(liste(0, 'majeur') === 'Domaj7 Rém7 Mim7 Famaj7 Sol7 Lam7 Sim7♭5', `Do majeur : ${liste(0, 'majeur')}`);
verifier(liste(9, 'mineur harmonique').includes('Mi7'), `La mineur harmonique : ${liste(9, 'mineur harmonique')}`);
verifier(liste(5, 'blues') === 'Fa7 Si♭7 Do7', `Fa blues : ${liste(5, 'blues')}`);

// 2. Cerveau : accord de la mesure suivante.
const h = new Harmonie();
let heure = 0;
let mesure = 0;
function jouerMesure(notes: (number | null)[]) {
  h.nouvelleMesure(++mesure, heure);
  const croche = 0.25;
  for (const n of notes) for (let k = 0; k < croche / 0.005; k++) h.ajouter(n, (heure += 0.005), 2);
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
  const g = h.gamme ? `${NOMS[h.gamme.tonique]} ${h.gamme.type}` : 'aucune';
  verifier(choisi === attendu, `${titre} → ${choisi} (attendu ${attendu}, gamme ${g})`);
}

// Enchaînement : Fa maj7 puis Sol7, le groupe doit passer à Sol7 sans attendre une mesure de plus.
// Le choix se fait sur le 4e temps : on n'a entendu que les trois premiers temps de la mesure.
for (let i = 0; i < 3; i++) jouerMesure(doMajeur);
jouerMesure([65, 69, 72, 76, 72, 69, 65, 64]);
jouerMesure([67, 71, 74, 77, 74, 71]);
verifier(nom(h.accordSuivant({ fondamentale: 5, type: 'maj7' })) === 'Sol7', `Fa maj7 puis Sol Si Ré Fa → ${nom(h.accordSuivant({ fondamentale: 5, type: 'maj7' }))}`);

// 3. Walking bass sur 400 mesures d'accords tirés au hasard dans des gammes au hasard.
let graine = 1;
const hasard = () => ((graine = (graine * 16807) % 2147483647) / 2147483647);
const basse = new LigneDeBasse();
let horsTessiture = 0, sautsTropGrands = 0, premiersTempsFaux = 0, approchesProches = 0, approches = 0;
let gamme: Gamme = { tonique: 0, type: 'majeur' };
let accord = accordsDeLaGamme(gamme)[0];
let precedente: number | null = null;
for (let m = 0; m < 400; m++) {
  if (m % 16 === 0) gamme = { tonique: Math.floor(hasard() * 12), type: (['majeur', 'mineur', 'dorien', 'blues', 'mineur harmonique'] as const)[m % 5] };
  const choix = accordsDeLaGamme(gamme);
  const suivant = choix[Math.floor(hasard() * choix.length)];
  for (let t = 0; t < 4; t++) {
    const note = basse.prochaine(t, accord, suivant, gamme, hasard);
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
verifier(premiersTempsFaux === 0, `fondamentale sur chaque temps 1 (${premiersTempsFaux} erreur(s))`);
verifier(horsTessiture === 0, `toujours entre Mi1 et Ré3 (${horsTessiture} note(s) hors tessiture)`);
verifier(sautsTropGrands === 0, `jamais plus d'une quinte entre deux notes (${sautsTropGrands} saut(s))`);
verifier(approchesProches / approches > 0.7, `temps 4 qui mène au 1 par un ou deux demi-tons : ${Math.round((100 * approchesProches) / approches)} %`);

// 4. Voicings du piano : sans fondamentale, dans le médium, enchaînés au plus près.
const doM: Gamme = { tonique: 0, type: 'majeur' };
const deuxCinqUn: Accord[] = [{ fondamentale: 2, type: 'm7' }, { fondamentale: 7, type: '7' }, { fondamentale: 0, type: 'maj7' }];
let prec: number[] | null = null;
let mouvement = 0;
for (const a of [...deuxCinqUn, ...deuxCinqUn]) {
  const v = voicing(a, doM, prec);
  verifier(v.length === 4 && !v.some((n) => n % 12 === a.fondamentale) && v[0] >= 50 && v[3] <= 77, `${nom(a)} → ${v.map((n) => NOMS[n % 12]).join(' ')} (${v.join(' ')})`);
  if (prec) mouvement += v.reduce((s, n, k) => s + Math.abs(n - prec![k]), 0) / 4;
  prec = v;
}
verifier(mouvement / 5 <= 2.5, `II-V-I : chaque voix bouge de ${(mouvement / 5).toFixed(1)} demi-ton(s) en moyenne`);
const mi7 = voicing({ fondamentale: 4, type: '7' }, { tonique: 9, type: 'mineur harmonique' }, null).map((n) => NOMS[n % 12]);
verifier(mi7.includes('Fa') && mi7.includes('Do'), `Mi7 en La mineur harmonique prend ♭9 et ♭13 : ${mi7.join(' ')}`);

// 5. Rythmes du piano : aérés quand c'est calme, denses quand c'est intense, jamais deux fois le même.
let motif = 0, calmes = 0, intenses = 0, repetes = 0;
for (let i = 0; i < 200; i++) {
  const m = choisirMotif(i < 100 ? 0.1 : 0.9, motif, hasard);
  if (m === motif) repetes++;
  if (i < 100 && m <= 3) calmes++;
  if (i >= 100 && m >= 4) intenses++;
  motif = m;
}
verifier(calmes >= 90 && intenses >= 90 && repetes === 0, `motifs : ${calmes} % aérés au calme, ${intenses} % denses à fond, ${repetes} répétition(s)`);

if (erreurs) throw new Error(`${erreurs} vérification(s) en échec`);
console.log('OK');
