// Grilles du mode « Grille » : une suite d'accords que le groupe joue en boucle, pour s'entraîner.
// Générées au hasard, mais comme les écrirait un musicien de jazz : chaque section part d'un accord
// et rejoint le suivant par un II – V (ou une dominante), toute dominante se résout,
// et la dernière mesure relance la première. Une mesure contient un accord (4 temps) ou deux (2 + 2).
// Tout est en son réel ; l'affichage transpose pour l'alto.
import type { Accord, Gamme, TypeAccord } from './harmonie.ts';

export type StyleGrille = 'blues' | 'majeur' | 'mineur' | 'aaba' | 'modal';
export const STYLES: Record<StyleGrille, string> = {
  blues: 'Blues · 12 mesures',
  majeur: 'Majeur · 16 mesures',
  mineur: 'Mineur · 16 mesures',
  aaba: 'Forme AABA · 32 mesures',
  modal: 'Modal · 16 mesures',
};

export type Grille = {
  style: StyleGrille;
  nom?: string; // un standard (standards.ts) : son titre
  jeu?: 'ballade' | 'swing' | 'bossa' | 'modal';
  gamme: Gamme; // tonalité de la grille
  mesures: Accord[][]; // un ou deux accords par mesure
  sections: number[]; // mesures (à partir de 0) qui ouvrent une section : la batterie y relance
};

type Degre = [number, TypeAccord]; // demi-tons au-dessus de la tonique, type d'accord
type Hasard = () => number;

const choisir = <T>(options: T[], hasard: Hasard) => options[Math.floor(hasard() * options.length)];
function tirer<T>(options: [T, number][], hasard: Hasard): T {
  let r = hasard() * options.reduce((s, [, p]) => s + p, 0);
  for (const [o, p] of options) if ((r -= p) < 0) return o;
  return options[options.length - 1][0];
}
const meme = (a: Degre, b: Degre) => a[0] === b[0] && a[1] === b[1];
const estMineur = (t: TypeAccord) => t === 'm7' || t === 'm6' || t === 'm7♭5' || t === 'm(maj7)';

// Ce qui mène à une cible : sa dominante (une quinte au-dessus), le II qui la précède
// (mineur 7♭5 si la cible est mineure), ou la substitution tritonique de la dominante.
const dominante = ([d]: Degre): Degre => [(d + 7) % 12, '7'];
const deuxDe = ([d, t]: Degre): Degre => [(d + 2) % 12, estMineur(t) ? 'm7♭5' : 'm7'];
const substitut = ([d]: Degre): Degre => [(d + 1) % 12, '7'];

const I: Degre = [0, 'maj7'];
const ii: Degre = [2, 'm7'];
const iii: Degre = [4, 'm7'];
const IV: Degre = [5, 'maj7'];
const vi: Degre = [9, 'm7'];
const VI7: Degre = [9, '7'];
const bIII: Degre = [3, 'maj7'];
const iv: Degre = [5, 'm7'];
const bVI: Degre = [8, 'maj7'];

// Quatre mesures qui partent de `depart` et mènent à `cible`, premier accord des quatre suivantes.
// `voisins` : accords de la tonalité où l'on peut faire un détour.
function cellule(depart: Degre, cible: Degre, voisins: Degre[], tonique: Degre, hasard: Hasard): Degre[][] {
  const V = hasard() < 0.15 ? substitut(cible) : dominante(cible);
  const II = deuxDe(cible);
  const autres = voisins.filter((v) => !meme(v, depart) && !meme(v, cible));
  const Vo = choisir(autres.length ? autres : voisins, hasard);
  const modeles: [Degre[][], number][] = [
    [[[depart], [depart], [II], [V]], 3],
    [[[depart], [Vo], [II], [V]], 3],
    [[[depart], [depart], [depart], [II, V]], 2],
    [[[depart], [Vo], [Vo], [II, V]], 1],
    [[[depart], [deuxDe(Vo), dominante(Vo)], [Vo], [II, V]], 2], // détour par un II – V du voisin
  ];
  // Retour « par la porte de derrière » vers une tonique majeure : IV mineur, ♭VII7, I.
  if (meme(cible, tonique) && tonique[1] === 'maj7') modeles.push([[[depart], [depart], [iv], [[10, '7']]], 1]);
  return tirer(modeles, hasard);
}

function enchainer(cibles: Degre[], voisins: Degre[], tonique: Degre, hasard: Hasard) {
  return cibles.slice(0, -1).flatMap((c, k) => cellule(c, cibles[k + 1], voisins, tonique, hasard));
}

function majeur(hasard: Hasard) {
  const voisins = [ii, iii, IV, vi];
  const cibles = [I, choisir([IV, ii, vi, I], hasard), choisir([I, iii, ii], hasard), choisir([ii, IV, vi], hasard), I];
  const mesures = enchainer(cibles, voisins, I, hasard);
  // Une fois sur deux, le retournement classique pour finir : | III–VI7 | II–V |
  // (sauf si la mesure d'avant prépare déjà autre chose avec une dominante).
  if (hasard() < 0.5 && !mesures[13].some(([, t]) => t === '7')) mesures.splice(14, 2, [iii, VI7], [ii, dominante(I)]);
  return { mesures, sections: [0, 8] };
}

function mineur(hasard: Hasard) {
  const tonique: Degre = [0, choisir<TypeAccord>(['m6', 'm6', 'm7', 'm(maj7)'], hasard)];
  const voisins = [iv, bIII, bVI];
  const cibles = [tonique, choisir([iv, bIII, bVI], hasard), choisir([tonique, bIII], hasard), choisir([bVI, iv], hasard), tonique];
  return { mesures: enchainer(cibles, voisins, tonique, hasard), sections: [0, 8] };
}

function aaba(hasard: Hasard) {
  const voisins = [ii, iii, IV, vi];
  const x = choisir([IV, ii, vi], hasard);
  const A = enchainer([I, x, I], voisins, I, hasard);
  const pont = choisir([IV, iii, vi], hasard);
  // Le deuxième A mène au pont au lieu de revenir à la tonique.
  const A2 = [...A.slice(0, 7), [deuxDe(pont), dominante(pont)]];
  const B = enchainer([pont, choisir([ii, vi], hasard), I], voisins, I, hasard);
  return { mesures: [...A, ...A2, ...B, ...A], sections: [0, 8, 16, 24] };
}

// Blues jazz : la forme de 12 mesures, avec les variantes que choisissent les musiciens.
function blues(hasard: Hasard) {
  const I7: Degre = [0, '7'];
  const IV7: Degre = [5, '7'];
  const V7: Degre = [7, '7'];
  const jazz = hasard() < 0.75; // mesures 9-10 : II – V (jazz) ou V7 – IV7 (traditionnel)
  const mesures: Degre[][] = [
    [I7],
    hasard() < 0.7 ? [IV7] : [I7],
    [I7],
    hasard() < 0.6 ? [[7, 'm7'], I7] : [I7],
    [IV7],
    hasard() < 0.5 ? [[6, 'dim7']] : [IV7],
    [I7],
    jazz ? (hasard() < 0.6 ? [VI7] : [iii, VI7]) : [I7],
    jazz ? [ii] : [V7],
    jazz ? [V7] : [IV7],
    hasard() < 0.6 ? [I7, VI7] : [iii, VI7],
    [ii, V7],
  ];
  return { mesures, sections: [0, 4, 8] };
}

// Modal : un accord mineur tenu longtemps (dorien), avec un passage un demi-ton au-dessus,
// ou une alternance I m7 – IV7.
function modal(hasard: Hasard) {
  const i: Degre = [0, 'm7'];
  if (hasard() < 0.6) {
    const r = (n: number, d: Degre) => Array.from({ length: n }, () => [d]);
    return { mesures: [...r(8, i), ...r(4, [1, 'm7']), ...r(4, i)], sections: [0, 8, 12] };
  }
  return { mesures: Array.from({ length: 16 }, (_, k) => [k % 2 ? ([5, '7'] as Degre) : i]), sections: [0, 8] };
}

const FORMES = { blues, majeur, mineur, aaba, modal };
const TYPES_DE_GAMME = { blues: 'blues', majeur: 'majeur', mineur: 'mineur', aaba: 'majeur', modal: 'dorien' } as const;

// tonique : en son réel (0 = Do).
export function genererGrille(style: StyleGrille, tonique: number, hasard: Hasard = Math.random): Grille {
  const { mesures, sections } = FORMES[style](hasard);
  return {
    style,
    gamme: { tonique, type: TYPES_DE_GAMME[style] },
    mesures: mesures.map((m) => m.map(([d, type]) => ({ fondamentale: (tonique + d) % 12, type }))),
    sections,
  };
}

// Accord d'une mesure de la grille au temps donné (0 à 3).
export const accordDansGrille = (g: Grille, mesure: number, temps: number) => {
  const m = g.mesures[mesure];
  return m[m.length === 2 && temps >= 2 ? 1 : 0];
};
