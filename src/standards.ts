// Les standards : de vraies grilles de jazz, que le groupe connaît comme de vrais musiciens connaissent
// Misty ou Autumn Leaves. Une suite d'accords n'est en général pas protégée (la mélodie l'est) : seules les
// grilles sont ici, écrites de mémoire d'après les versions les plus jouées (à corriger à l'oreille).
// En son réel, dans la tonalité habituelle. « | » sépare les mesures (deux accords = 2 temps chacun),
// « / » ouvre une nouvelle section (la batterie y relance).
import type { Accord, Gamme, TypeAccord } from './harmonie.ts';
import type { Grille } from './grilles.ts';

export type Jeu = 'ballade' | 'swing' | 'bossa' | 'modal';
type Standard = { nom: string; gamme: Gamme; tempo: number; jeu: Jeu; grille: string };

const fois = (n: number, accord: string) => Array(n).fill(accord).join(' | ');

export const STANDARDS: Record<string, Standard> = {
  misty: {
    nom: 'Misty', gamme: { tonique: 3, type: 'majeur' }, tempo: 66, jeu: 'ballade',
    grille:
      'Ebmaj7 | Bbm7 Eb7 | Abmaj7 | Abm7 Db7 | Ebmaj7 Cm7 | Fm7 Bb7 | Gm7 C7 | Fm7 Bb7 /' +
      'Ebmaj7 | Bbm7 Eb7 | Abmaj7 | Abm7 Db7 | Ebmaj7 Cm7 | Fm7 Bb7 | Eb6 | Bbm7 Eb7 /' +
      'Bbm7 | Eb7 | Abmaj7 | Abmaj7 | Am7 | D7 | Gm7 C7 | Fm7 Bb7 /' +
      'Ebmaj7 | Bbm7 Eb7 | Abmaj7 | Abm7 Db7 | Ebmaj7 Cm7 | Fm7 Bb7 | Eb6 | Fm7 Bb7',
  },
  'autumn-leaves': {
    nom: 'Autumn Leaves', gamme: { tonique: 7, type: 'mineur' }, tempo: 140, jeu: 'swing',
    grille:
      'Cm7 | F7 | Bbmaj7 | Ebmaj7 | Am7b5 | D7 | Gm6 | Gm6 /' +
      'Cm7 | F7 | Bbmaj7 | Ebmaj7 | Am7b5 | D7 | Gm6 | Gm6 /' +
      'Am7b5 | D7 | Gm6 | Gm6 | Cm7 | F7 | Bbmaj7 | Ebmaj7 /' +
      'Am7b5 | D7 | Gm7 C7 | Fm7 Bb7 | Ebmaj7 | Am7b5 D7 | Gm6 | Gm6',
  },
  'blue-bossa': {
    nom: 'Blue Bossa', gamme: { tonique: 0, type: 'mineur' }, tempo: 150, jeu: 'bossa',
    grille: 'Cm7 | Cm7 | Fm7 | Fm7 | Dm7b5 | G7 | Cm7 | Cm7 / Ebm7 | Ab7 | Dbmaj7 | Dbmaj7 | Dm7b5 | G7 | Cm7 | Dm7b5 G7',
  },
  'all-the-things': {
    nom: 'All The Things You Are', gamme: { tonique: 8, type: 'majeur' }, tempo: 160, jeu: 'swing',
    grille:
      'Fm7 | Bbm7 | Eb7 | Abmaj7 | Dbmaj7 | G7 | Cmaj7 | Cmaj7 /' +
      'Cm7 | Fm7 | Bb7 | Ebmaj7 | Abmaj7 | D7 | Gmaj7 | Gmaj7 /' +
      'Am7 | D7 | Gmaj7 | Gmaj7 | F#m7b5 | B7 | Emaj7 | C7 /' +
      'Fm7 | Bbm7 | Eb7 | Abmaj7 | Dbmaj7 | Dbm7 | Cm7 | Bdim7 | Bbm7 | Eb7 | Abmaj7 | Gm7b5 C7',
  },
  'blues-fa': {
    nom: 'Blues en Fa', gamme: { tonique: 5, type: 'blues' }, tempo: 120, jeu: 'swing',
    grille: 'F7 | Bb7 | F7 | Cm7 F7 / Bb7 | Bdim7 | F7 | D7 / Gm7 | C7 | F7 D7 | Gm7 C7',
  },
  'blues-sib': {
    nom: 'Blues en Si♭', gamme: { tonique: 10, type: 'blues' }, tempo: 120, jeu: 'swing',
    grille: 'Bb7 | Eb7 | Bb7 | Fm7 Bb7 / Eb7 | Edim7 | Bb7 | G7 / Cm7 | F7 | Bb7 G7 | Cm7 F7',
  },
  summertime: {
    nom: 'Summertime', gamme: { tonique: 9, type: 'mineur' }, tempo: 90, jeu: 'ballade',
    grille: 'Am6 | E7 | Am6 | Am6 | Dm6 | Dm6 | E7 | E7 / Am6 | E7 | Am6 | A7 | Dm7 G7 | Cmaj7 F7 | Bm7b5 E7 | Am6 E7',
  },
  'a-train': {
    nom: 'Take The A Train', gamme: { tonique: 0, type: 'majeur' }, tempo: 160, jeu: 'swing',
    grille:
      'Cmaj7 | Cmaj7 | D7 | D7 | Dm7 | G7 | Cmaj7 | Dm7 G7 /' +
      'Cmaj7 | Cmaj7 | D7 | D7 | Dm7 | G7 | Cmaj7 | Cmaj7 /' +
      'Fmaj7 | Fmaj7 | Fmaj7 | Fmaj7 | D7 | D7 | Dm7 | G7 /' +
      'Cmaj7 | Cmaj7 | D7 | D7 | Dm7 | G7 | Cmaj7 | Dm7 G7',
  },
  'satin-doll': {
    nom: 'Satin Doll', gamme: { tonique: 0, type: 'majeur' }, tempo: 120, jeu: 'swing',
    grille:
      'Dm7 G7 | Dm7 G7 | Em7 A7 | Em7 A7 | Am7 D7 | Abm7 Db7 | Cmaj7 | Cmaj7 /' +
      'Dm7 G7 | Dm7 G7 | Em7 A7 | Em7 A7 | Am7 D7 | Abm7 Db7 | Cmaj7 | Cmaj7 /' +
      'Gm7 C7 | Gm7 C7 | Fmaj7 | Fmaj7 | Am7 D7 | Am7 D7 | Dm7 G7 | Dm7 G7 /' +
      'Dm7 G7 | Dm7 G7 | Em7 A7 | Em7 A7 | Am7 D7 | Abm7 Db7 | Cmaj7 | Cmaj7',
  },
  'rhythm-changes': {
    nom: 'Rhythm changes (I Got Rhythm)', gamme: { tonique: 10, type: 'majeur' }, tempo: 200, jeu: 'swing',
    grille:
      'Bbmaj7 G7 | Cm7 F7 | Dm7 G7 | Cm7 F7 | Fm7 Bb7 | Ebmaj7 Ebm7 | Dm7 G7 | Cm7 F7 /' +
      'Bbmaj7 G7 | Cm7 F7 | Dm7 G7 | Cm7 F7 | Fm7 Bb7 | Ebmaj7 Ebm7 | Cm7 F7 | Bb6 /' +
      'D7 | D7 | G7 | G7 | C7 | C7 | F7 | F7 /' +
      'Bbmaj7 G7 | Cm7 F7 | Dm7 G7 | Cm7 F7 | Fm7 Bb7 | Ebmaj7 Ebm7 | Cm7 F7 | Bb6',
  },
  'fly-me': {
    nom: 'Fly Me to the Moon', gamme: { tonique: 0, type: 'majeur' }, tempo: 120, jeu: 'swing',
    grille:
      'Am7 | Dm7 | G7 | Cmaj7 | Fmaj7 | Bm7b5 | E7 | Am7 A7 /' +
      'Dm7 | G7 | Cmaj7 | Am7 | Dm7 | G7 | Cmaj7 | Bm7b5 E7 /' +
      'Am7 | Dm7 | G7 | Cmaj7 | Fmaj7 | Bm7b5 | E7 | Am7 A7 /' +
      'Dm7 | G7 | Em7 A7 | Dm7 | G7 | Cmaj7 | Bm7b5 | E7',
  },
  solar: {
    nom: 'Solar', gamme: { tonique: 0, type: 'mineur' }, tempo: 160, jeu: 'swing',
    grille: 'Cmmaj7 | Cmmaj7 | Gm7 | C7 / Fmaj7 | Fmaj7 | Fm7 | Bb7 / Ebmaj7 | Ebm7 Ab7 | Dbmaj7 | Dm7b5 G7',
  },
  'so-what': {
    nom: 'So What', gamme: { tonique: 2, type: 'dorien' }, tempo: 136, jeu: 'modal',
    grille: `${fois(8, 'Dm7')} / ${fois(8, 'Dm7')} / ${fois(8, 'Ebm7')} / ${fois(8, 'Dm7')}`,
  },
  'cantaloupe-island': {
    nom: 'Cantaloupe Island', gamme: { tonique: 5, type: 'dorien' }, tempo: 110, jeu: 'modal',
    grille: `${fois(4, 'Fm7')} / ${fois(4, 'Db7')} / ${fois(4, 'Dm7')} / ${fois(4, 'Fm7')}`,
  },
};

const RACINES: Record<string, number> = {
  C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11,
};
const TYPES: Record<string, TypeAccord> = {
  maj7: 'maj7', '6': '6', '7': '7', m7: 'm7', m6: 'm6', mmaj7: 'm(maj7)', m7b5: 'm7♭5', dim7: 'dim7', '7sus4': '7sus4',
};

// « Bbm7 » → { fondamentale: 10, type: 'm7' } (son réel).
export function lireAccord(nom: string): Accord {
  const racine = nom.length > 1 && (nom[1] === 'b' || nom[1] === '#') ? nom.slice(0, 2) : nom[0];
  const type = TYPES[nom.slice(racine.length)];
  if (RACINES[racine] === undefined || !type) throw new Error(`accord inconnu : ${nom}`);
  return { fondamentale: RACINES[racine], type };
}

// La grille d'un standard, jouée par le groupe ; tonique : pour la transposer (son réel), sinon la tonalité habituelle.
export function grilleDuStandard(cle: string, tonique = STANDARDS[cle].gamme.tonique): Grille {
  const s = STANDARDS[cle];
  const ecart = tonique - s.gamme.tonique + 12;
  const mesures: Accord[][] = [];
  const sections: number[] = [];
  for (const section of s.grille.split('/')) {
    sections.push(mesures.length);
    for (const mesure of section.split('|')) {
      mesures.push(mesure.trim().split(/\s+/).map((nom) => {
        const a = lireAccord(nom);
        return { fondamentale: (a.fondamentale + ecart) % 12, type: a.type };
      }));
    }
  }
  const style = s.jeu === 'modal' ? 'modal' : s.gamme.type === 'blues' ? 'blues' : s.gamme.type === 'mineur' ? 'mineur' : 'aaba';
  return { style, nom: s.nom, jeu: s.jeu, gamme: { tonique: tonique % 12, type: s.gamme.type }, mesures, sections };
}
