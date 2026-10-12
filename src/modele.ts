// Ce que le groupe a appris de 350 solos de jazz réels (Weimar Jazz Database, licence ODbL 1.0) :
// outils/apprendre.mjs calcule ces probabilités, écrit modeles/jazz.json et mesure ce que le modèle sait faire.
// Toutes les valeurs sont des logarithmes de probabilités : on les additionne pour combiner les indices.
import jazz from './modeles/jazz.json' with { type: 'json' };
import type { Accord, Gamme, TypeAccord } from './harmonie.ts';

const N = jazz.types.length;
const ordre = (t: TypeAccord) => jazz.types.indexOf(t);
const MODES_MAJEURS = ['majeur', 'lydien', 'mixolydien', 'blues'];

// Place d'une note dans la mesure : 0 entre les temps, 1 sur un temps faible (2e, 4e), 2 sur un temps fort (1er, 3e).
export type Place = 0 | 1 | 2;

// Une note (classe de hauteur) jouée par un soliste sur cet accord, à cette place.
export const vraisemblanceNote = (note: number, accord: Accord, place: Place) =>
  jazz.emission[accord.type][place][(note - accord.fondamentale + 120) % 12];

// L'accord de la mesure suivante, sachant l'accord en cours (y compris rester sur le même).
export const enchainement = (de: Accord, vers: Accord) =>
  jazz.enchainements[de.type][((vers.fondamentale - de.fondamentale + 12) % 12) * N + ordre(vers.type)];

// L'accord dans une tonalité majeure ou mineure.
export const dansLaTonalite = (a: Accord, g: Gamme) =>
  jazz.tonalites[MODES_MAJEURS.includes(g.type) ? 'maj' : 'min'][((a.fondamentale - g.tonique + 12) % 12) * N + ordre(a.type)];

// Contrebasse : intervalle d'une note à la suivante dans un même accord ;
// écart entre la note d'approche et la fondamentale de l'accord qui arrive.
export const pasDeBasse = (d: number) => jazz.basse.pas[Math.max(-12, Math.min(12, d)) + 12];
export const approcheDeBasse = (ecart: number) => jazz.basse.approches[Math.max(-12, Math.min(12, ecart)) + 12];
