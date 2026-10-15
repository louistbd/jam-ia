// Le batteur-agent reçoit-il les mêmes conditions qu'à l'entraînement, et joue-t-il comme un batteur de jazz ?
// Le réseau entraîné (public/modeles/batteur) joue 64 mesures seul ; on vérifie ce qu'un musicien entendrait.
import fs from 'node:fs';
import exemple from './batteur.exemple.json' with { type: 'json' };
import { conditions, tirer, Tete, PIED, RIDE, TEMPERATURE, type Intention, type JeuDuBatteur } from './batteur.ts';
import { Reseau, type Fiche } from './reseau.ts';

let erreurs = 0;
const verifier = (ok: boolean, message: string) => {
  console.log(`${ok ? 'ok ' : 'ÉCHEC'} ${message}`);
  if (!ok) erreurs++;
};

const lire = (nom: string) => fs.readFileSync(new URL(`../public/modeles/${nom}`, import.meta.url));
const fiche: Fiche = JSON.parse(lire('batteur.json').toString('utf8'));
const bin = lire('batteur.bin');
const reseau = new Reseau(fiche, new Float32Array(bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength)));

// 1. Mêmes conditions que l'entraînement (entrainement/batteur.py exemple).
let ecart = 0;
exemple.intentions.forEach(([energie, densite, tenue, brk, pied], m) => {
  for (let t = 0; t < 4; t++) {
    const c = conditions(fiche, t, exemple.bpm, { energie, densite, tenue, break: brk === 1, pied: pied === 1 }, m);
    exemple.conditions[4 * m + t].forEach((v, i) => (ecart = Math.max(ecart, Math.abs(c[i] - v))));
  }
});
verifier(ecart < 1e-5, `conditions identiques à l'entraînement (écart ${ecart})`);

// 2. Six fois 32 mesures à 140 bpm (le sax joue trois mesures sur quatre), hasard reproductible.
type Mesure = { intention: Intention; coups: { temps: number; pas: number; voix: number; nuance: number }[] };
function jouer(graine: number, nbMesures: number) {
  const hasard = () => ((graine = (graine * 16807) % 2147483647) / 2147483647);
  const tete = new Tete(fiche.jazz as ConstructorParameters<typeof Tete>[0]);
  reseau.oublier();
  let precedente = new Float32Array(fiche.sorties);
  const entree = new Float32Array(fiche.entrees);
  let intention: Intention = { energie: 0.5, densite: 0.3, tenue: 0, break: false, pied: true };
  const mesures: Mesure[] = [];
  for (let n = 0; n < 4 * nbMesures; n++) {
    const temps = n % 4, mesure = Math.floor(n / 4) + 1;
    const j: JeuDuBatteur = {
      decompte: false, niveau: 'auto', intensite: 0.5, saxActif: mesure % 4 !== 0, finDePhrase: mesure % 4 === 1 && mesure > 1, repriseDePhrase: false,
      finDeSection: mesure % 8 === 0, placeDansSection: (mesure - 1) % 8, bpm: 140,
    };
    if (temps === 0) {
      intention = tete.choisir(j, hasard);
      mesures.push({ intention, coups: [] });
    }
    entree.set(precedente);
    entree.set(conditions(fiche, temps, j.bpm, intention, j.placeDansSection), fiche.sorties);
    const { grille, coups } = tirer(fiche, reseau.pas(entree), TEMPERATURE, hasard);
    precedente = grille;
    mesures.at(-1)!.coups.push(...coups.map((c) => ({ ...c, temps })));
  }
  return mesures;
}
const debut = performance.now();
const parties = [1, 2, 3, 4, 5, 6].map((g) => jouer(g * 7919, 32));
const mesures = parties.flat();
const ms = (performance.now() - debut) / (4 * mesures.length);
verifier(ms < 5, `un temps calculé en ${ms.toFixed(2)} ms`);

// Un coup « sur le temps » : au pas 0, ou juste avant (pas 11 du temps précédent).
const surLeTemps = (m: (typeof mesures)[number], voix: number, t: number) =>
  m.coups.some((c) => c.voix === voix && ((c.temps === t && c.pas <= 1) || (c.temps === (t + 3) % 4 && c.pas === 11)));
const aLaRide = mesures.filter((m) => m.intention.tenue === 0 && !m.intention.break);
const rideSurLesTemps = aLaRide.reduce((s, m) => s + [0, 1, 2, 3].filter((t) => surLeTemps(m, RIDE, t)).length, 0) / (4 * aLaRide.length);
verifier(rideSurLesTemps > 0.7, `ride sur ${(100 * rideSurLesTemps).toFixed(0)} % des temps (mesures à la ride)`);
const pied = (ms: Mesure[], temps: number[]) => ms.reduce((s, m) => s + temps.filter((t) => surLeTemps(m, PIED, t)).length, 0) / (temps.length * ms.length);
const pied24 = pied(mesures, [1, 3]), pied13 = pied(mesures, [0, 2]);
verifier(pied24 > 0.5 && pied24 > 2 * pied13, `charleston au pied sur 2 et 4 : ${(100 * pied24).toFixed(0)} % (sur 1 et 3 : ${(100 * pied13).toFixed(0)} %)`);
const piedMin = Math.min(...parties.map((p) => pied(p, [1, 3])));
verifier(piedMin > 0.3, `le pied ne disparaît dans aucune des 6 parties (au moins ${(100 * piedMin).toFixed(0)} % sur 2 et 4)`);
const signature = (m: Mesure) => m.coups.map((c) => `${c.temps}.${c.pas}.${c.voix}`).sort().join(' ');
const differentes = parties.reduce((s, p) => s + new Set(p.map(signature)).size, 0) / (32 * parties.length);
verifier(differentes > 0.6, `${(100 * differentes).toFixed(0)} % de mesures différentes dans chaque partie : il ne tourne pas en rond`);
const toms = (m: Mesure) => m.coups.filter((c) => c.voix >= 9).length;
const avecBreak = mesures.filter((m) => m.intention.break), sansBreak = mesures.filter((m) => !m.intention.break);
const tomsBreak = avecBreak.reduce((s, m) => s + toms(m), 0) / Math.max(1, avecBreak.length);
const tomsSans = sansBreak.reduce((s, m) => s + toms(m), 0) / sansBreak.length;
verifier(avecBreak.length === 0 || tomsBreak > 2 * tomsSans, `toms par mesure : ${tomsBreak.toFixed(1)} dans les breaks, ${tomsSans.toFixed(1)} ailleurs`);
const coups = mesures.flatMap((m) => m.coups);
console.log(`    ${(coups.length / (4 * mesures.length)).toFixed(1)} coups par temps, nuance moyenne ${(coups.reduce((s, c) => s + c.nuance, 0) / coups.length).toFixed(2)}`);

if (erreurs) process.exit(1);
