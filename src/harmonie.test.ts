// Vérification de l'analyse harmonique : `npm test`.
// Joue des phrases simulées (une analyse toutes les 5 ms, comme le worklet) et contrôle
// la gamme trouvée, la vitesse de changement, la stabilité et l'accord de chaque mesure.
import { Harmonie, fonctionDansAccord, type Gamme, type Accord, type TypeGamme } from './harmonie.ts';

const MESURE = 2; // s, à 120 bpm
const NOMS = ['Do', 'Ré♭', 'Ré', 'Mi♭', 'Mi', 'Fa', 'Fa♯', 'Sol', 'La♭', 'La', 'Si♭', 'Si'];
const nomGamme = (g: Gamme | null) => (g ? `${NOMS[g.tonique]} ${g.type}` : 'aucune');
const nomAccord = (a: Accord | null) => (a ? `${NOMS[a.fondamentale]}${a.type}` : '—');
let erreurs = 0;
const verifier = (ok: boolean, message: string) => {
  console.log(`${ok ? '✓' : '✗'} ${message}`);
  if (!ok) erreurs++;
};

// Phrases : [degré depuis la tonique (null = silence), durée en temps de 0,5 s].
type Phrase = (readonly [number | null, number])[];
const PHRASES: Partial<Record<TypeGamme, Phrase>> = {
  majeur: [[0, 1], [4, 0.5], [7, 0.5], [9, 0.5], [7, 0.5], [4, 1], [2, 0.5], [5, 0.5], [4, 0.5], [2, 0.5], [11, 0.5], [0, 1.5], [null, 0.5]],
  dorien: [[0, 1], [2, 0.5], [3, 0.5], [5, 0.5], [7, 0.5], [9, 1], [10, 0.5], [9, 0.5], [7, 0.5], [5, 0.5], [3, 0.5], [2, 0.5], [0, 1.5], [null, 0.5]],
  mixolydien: [[0, 1], [4, 0.5], [7, 0.5], [10, 1], [9, 0.5], [7, 0.5], [5, 0.5], [4, 0.5], [2, 0.5], [0, 1.5], [null, 0.5]],
  mineur: [[0, 1], [3, 0.5], [7, 0.5], [8, 1], [7, 0.5], [5, 0.5], [3, 0.5], [2, 0.5], [10, 0.5], [0, 1.5], [null, 0.5]],
  'mineur harmonique': [[0, 1], [3, 0.5], [7, 0.5], [8, 1], [11, 0.5], [0, 0.5], [8, 0.5], [7, 0.5], [3, 0.5], [2, 0.5], [11, 0.5], [0, 1.5], [null, 0.5]],
  blues: [[0, 1], [3, 0.5], [5, 0.5], [6, 0.5], [7, 1], [10, 0.5], [7, 0.5], [3, 0.5], [4, 0.5], [0, 1.5], [null, 0.5]],
};

let heure = 0;
let prochaineMesure = 0;
let numeroMesure = 0;
// Joue des notes réelles (MIDI) ; les temps 1 sont annoncés en avance, comme le fait l'horloge.
function jouer(h: Harmonie, notes: Phrase, surAnalyse?: () => void) {
  for (const [note, temps] of notes) {
    for (let k = 0; k < (temps * 0.5) / 0.005; k++) {
      heure += 0.005;
      if (prochaineMesure < heure + 0.1) {
        h.nouvelleMesure(numeroMesure++, prochaineMesure);
        prochaineMesure += MESURE;
      }
      h.ajouter(note, heure, MESURE);
      surAnalyse?.();
    }
  }
}
const phrase = (type: TypeGamme, tonique: number): Phrase =>
  PHRASES[type]!.map(([d, t]) => [d === null ? null : 60 + ((tonique + d) % 12), t] as const);

// 1. Gammes et changements de gamme : trouvée, et en combien de mesures.
const h = new Harmonie();
const parcours: [TypeGamme, number][] = [
  ['majeur', 0], ['dorien', 2], ['mixolydien', 7], ['mineur', 9], ['mineur harmonique', 9], ['blues', 5], ['majeur', 3],
];
for (const [type, tonique] of parcours) {
  const debut = heure;
  let trouvee: number | null = null;
  while (heure - debut < 14) {
    jouer(h, phrase(type, tonique), () => {
      const ok = h.gamme?.tonique === tonique && h.gamme.type === type;
      if (ok && trouvee === null) trouvee = heure - debut;
      if (!ok) trouvee = null;
    });
  }
  const delai = trouvee === null ? '' : ` en ${(trouvee / MESURE).toFixed(1)} mesures`;
  verifier(trouvee !== null && trouvee <= 3.5 * MESURE, `${NOMS[tonique]} ${type} → ${nomGamme(h.gamme)}${delai}`);
}

// 2. Stabilité : des notes de passage chromatiques ne changent pas la gamme.
const stable = new Harmonie();
const chromatique: Phrase = [[0, 1], [1, 0.25], [2, 0.5], [3, 0.25], [4, 1], [5, 0.5], [6, 0.25], [7, 1], [8, 0.25], [9, 0.5], [7, 0.5], [0, 1.5], [null, 0.5]];
let changements = 0;
let avant: Gamme | null = null;
for (let tour = 0; tour < 8; tour++) {
  jouer(stable, chromatique.map(([d, t]) => [d === null ? null : 67 + d, t] as const), () => {
    if (avant && stable.gamme !== avant) changements++;
    avant = stable.gamme;
  });
}
verifier(stable.gamme?.tonique === 7 && changements === 0, `Sol majeur + notes de passage → ${nomGamme(stable.gamme)}, ${changements} changement(s)`);

// 2 bis. Avec des respirations : phrases de 2 s séparées de 2 s de silence, la gamme doit venir quand même.
const respire = new Harmonie();
let trouveeA = null as number | null;
const debutRespire = heure;
while (heure - debutRespire < 20 && trouveeA === null) {
  jouer(respire, [[65, 0.5], [69, 0.5], [72, 0.5], [70, 0.5], [69, 0.5], [67, 0.5], [65, 0.5], [64, 0.5], [null, 4]], () => {
    if (respire.gamme && trouveeA === null) trouveeA = heure - debutRespire;
  });
}
verifier(trouveeA !== null && trouveeA < 12, `phrases avec respirations → ${nomGamme(respire.gamme)} après ${trouveeA?.toFixed(1)} s`);

// 3. Accord de chaque mesure : II-V-I en Do, une mesure par accord (4 temps = 8 croches de 0,25 s).
const grille = new Harmonie();
heure = prochaineMesure = 0;
for (let i = 0; i < 4; i++) jouer(grille, phrase('majeur', 0)); // installe Do majeur
const croches = (notes: number[]): Phrase => notes.map((n) => [n, 0.5] as const);
const attendus = ['Rém7', 'Sol7', 'Domaj7'];
// Aligne sur un temps 1.
jouer(grille, [[null, (prochaineMesure - heure) / 0.5]]);
const mesuresJouees = [
  croches([62, 65, 69, 72, 74, 72, 69, 65]), // Ré Fa La Do
  croches([67, 71, 74, 77, 79, 77, 74, 71]), // Sol Si Ré Fa
  croches([60, 64, 67, 71, 72, 71, 67, 64]), // Do Mi Sol Si
];
for (const m of mesuresJouees) jouer(grille, m);
jouer(grille, [[null, 1]]); // la mesure suivante commence : la dernière est figée
const trouves = grille.mesures.slice(-4, -1).map((m) => nomAccord(m.accord));
attendus.forEach((a, i) => verifier(trouves[i] === a, `mesure ${i + 1} : attendu ${a}, trouvé ${trouves[i]}`));
// Certitude affichée en mode Seul : le premier choix est l'accord retenu, plus probable que le second.
grille.mesures.slice(-4, -1).forEach((m, i) => {
  const [premier, second] = m.candidats;
  verifier(
    nomAccord(premier?.accord ?? null) === attendus[i] && premier.certitude > second.certitude && premier.certitude + second.certitude <= 1,
    `mesure ${i + 1} : ${nomAccord(premier?.accord ?? null)} sûr à ${Math.round(100 * premier?.certitude)} %, sinon ${nomAccord(second?.accord ?? null)}`,
  );
});
verifier(grille.couverture() > 0.9, `${Math.round(100 * grille.couverture())} % des notes dans Do majeur`);

// 4. Rôle des notes.
verifier(fonctionDansAccord(65, { fondamentale: 2, type: 'm7' }) === 'tierce', 'Fa dans Rém7 = tierce');
verifier(fonctionDansAccord(69, { fondamentale: 7, type: '7' }) === '9e', 'La dans Sol7 = 9e');

if (erreurs) throw new Error(`${erreurs} vérification(s) en échec`);
console.log('OK');
