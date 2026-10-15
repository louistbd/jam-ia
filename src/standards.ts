// Les standards : de vraies grilles de jazz, que le groupe connaît comme de vrais musiciens connaissent
// Misty ou Autumn Leaves. Une suite d'accords n'est en général pas protégée (la mélodie l'est) : seules les
// grilles sont ici, écrites de mémoire d'après les versions les plus jouées (à corriger à l'oreille).
// En son réel, dans la tonalité habituelle. « | » sépare les mesures (deux accords = 2 temps chacun),
// « / » ouvre une nouvelle section (la batterie y relance).
import type { Accord, Gamme, TypeAccord } from './harmonie.ts';
import type { Grille } from './grilles.ts';

export type Jeu = 'ballade' | 'swing' | 'bossa' | 'modal';
export type Famille = 'Standards' | 'Blues' | 'Bebop : Charlie Parker' | 'John Coltrane' | 'Sonny Rollins' | 'Rhythm changes' | 'Modal, latin et soul';
type Standard = { nom: string; par?: string; famille: Famille; gamme: Gamme; tempo: number; jeu: Jeu; grille: string };

const fois = (n: number, accord: string) => Array(n).fill(accord).join(' | ');
// Grilles qui servent à plusieurs morceaux (une nouvelle mélodie sur une grille connue).
const RHYTHM =
  'Bbmaj7 G7 | Cm7 F7 | Dm7 G7 | Cm7 F7 | Fm7 Bb7 | Ebmaj7 Ebm7 | Dm7 G7 | Cm7 F7 /' +
  'Bbmaj7 G7 | Cm7 F7 | Dm7 G7 | Cm7 F7 | Fm7 Bb7 | Ebmaj7 Ebm7 | Cm7 F7 | Bb6 /' +
  'D7 | D7 | G7 | G7 | C7 | C7 | F7 | F7 /' +
  'Bbmaj7 G7 | Cm7 F7 | Dm7 G7 | Cm7 F7 | Fm7 Bb7 | Ebmaj7 Ebm7 | Cm7 F7 | Bb6';
// Blues « bebop » en Fa : II-V vers le IV, le VI7 et les retours.
const BLUES_BEBOP_FA = 'F7 | Bb7 | F7 | Cm7 F7 / Bb7 | Bdim7 | F7 | Am7b5 D7 / Gm7 | C7 | F7 D7 | Gm7 C7';
const BLUES_SIB = 'Bb7 | Eb7 | Bb7 | Fm7 Bb7 / Eb7 | Edim7 | Bb7 | G7 / Cm7 | F7 | Bb7 G7 | Cm7 F7';
// Blues à trois accords, comme on le joue en jam session.
const blues = (I: string, IV: string, V: string) => `${I} | ${IV} | ${I} | ${I} / ${IV} | ${IV} | ${I} | ${I} / ${V} | ${IV} | ${I} | ${V}`;

export const STANDARDS: Record<string, Standard> = {
  // ---------- Standards ----------
  misty: {
    nom: 'Misty', par: 'Erroll Garner', famille: 'Standards', gamme: { tonique: 3, type: 'majeur' }, tempo: 66, jeu: 'ballade',
    grille:
      'Ebmaj7 | Bbm7 Eb7 | Abmaj7 | Abm7 Db7 | Ebmaj7 Cm7 | Fm7 Bb7 | Gm7 C7 | Fm7 Bb7 /' +
      'Ebmaj7 | Bbm7 Eb7 | Abmaj7 | Abm7 Db7 | Ebmaj7 Cm7 | Fm7 Bb7 | Eb6 | Bbm7 Eb7 /' +
      'Bbm7 | Eb7 | Abmaj7 | Abmaj7 | Am7 | D7 | Gm7 C7 | Fm7 Bb7 /' +
      'Ebmaj7 | Bbm7 Eb7 | Abmaj7 | Abm7 Db7 | Ebmaj7 Cm7 | Fm7 Bb7 | Eb6 | Fm7 Bb7',
  },
  'autumn-leaves': {
    nom: 'Autumn Leaves', par: 'Joseph Kosma', famille: 'Standards', gamme: { tonique: 7, type: 'mineur' }, tempo: 140, jeu: 'swing',
    grille:
      'Cm7 | F7 | Bbmaj7 | Ebmaj7 | Am7b5 | D7 | Gm6 | Gm6 /' +
      'Cm7 | F7 | Bbmaj7 | Ebmaj7 | Am7b5 | D7 | Gm6 | Gm6 /' +
      'Am7b5 | D7 | Gm6 | Gm6 | Cm7 | F7 | Bbmaj7 | Ebmaj7 /' +
      'Am7b5 | D7 | Gm7 C7 | Fm7 Bb7 | Ebmaj7 | Am7b5 D7 | Gm6 | Gm6',
  },
  'all-the-things': {
    nom: 'All The Things You Are', par: 'Jerome Kern', famille: 'Standards', gamme: { tonique: 8, type: 'majeur' }, tempo: 160, jeu: 'swing',
    grille:
      'Fm7 | Bbm7 | Eb7 | Abmaj7 | Dbmaj7 | G7 | Cmaj7 | Cmaj7 /' +
      'Cm7 | Fm7 | Bb7 | Ebmaj7 | Abmaj7 | D7 | Gmaj7 | Gmaj7 /' +
      'Am7 | D7 | Gmaj7 | Gmaj7 | F#m7b5 | B7 | Emaj7 | C7 /' +
      'Fm7 | Bbm7 | Eb7 | Abmaj7 | Dbmaj7 | Dbm7 | Cm7 | Bdim7 | Bbm7 | Eb7 | Abmaj7 | Gm7b5 C7',
  },
  summertime: {
    nom: 'Summertime', par: 'George Gershwin', famille: 'Standards', gamme: { tonique: 9, type: 'mineur' }, tempo: 90, jeu: 'ballade',
    grille: 'Am6 | E7 | Am6 | Am6 | Dm6 | Dm6 | E7 | E7 / Am6 | E7 | Am6 | A7 | Dm7 G7 | Cmaj7 F7 | Bm7b5 E7 | Am6 E7',
  },
  'a-train': {
    nom: 'Take The A Train', par: 'Billy Strayhorn', famille: 'Standards', gamme: { tonique: 0, type: 'majeur' }, tempo: 160, jeu: 'swing',
    grille:
      'Cmaj7 | Cmaj7 | D7 | D7 | Dm7 | G7 | Cmaj7 | Dm7 G7 /' +
      'Cmaj7 | Cmaj7 | D7 | D7 | Dm7 | G7 | Cmaj7 | Cmaj7 /' +
      'Fmaj7 | Fmaj7 | Fmaj7 | Fmaj7 | D7 | D7 | Dm7 | G7 /' +
      'Cmaj7 | Cmaj7 | D7 | D7 | Dm7 | G7 | Cmaj7 | Dm7 G7',
  },
  'satin-doll': {
    nom: 'Satin Doll', par: 'Duke Ellington', famille: 'Standards', gamme: { tonique: 0, type: 'majeur' }, tempo: 120, jeu: 'swing',
    grille:
      'Dm7 G7 | Dm7 G7 | Em7 A7 | Em7 A7 | Am7 D7 | Abm7 Db7 | Cmaj7 | Cmaj7 /' +
      'Dm7 G7 | Dm7 G7 | Em7 A7 | Em7 A7 | Am7 D7 | Abm7 Db7 | Cmaj7 | Cmaj7 /' +
      'Gm7 C7 | Gm7 C7 | Fmaj7 | Fmaj7 | Am7 D7 | Am7 D7 | Dm7 G7 | Dm7 G7 /' +
      'Dm7 G7 | Dm7 G7 | Em7 A7 | Em7 A7 | Am7 D7 | Abm7 Db7 | Cmaj7 | Cmaj7',
  },
  'fly-me': {
    nom: 'Fly Me to the Moon', par: 'Bart Howard', famille: 'Standards', gamme: { tonique: 0, type: 'majeur' }, tempo: 120, jeu: 'swing',
    grille:
      'Am7 | Dm7 | G7 | Cmaj7 | Fmaj7 | Bm7b5 | E7 | Am7 A7 /' +
      'Dm7 | G7 | Cmaj7 | Am7 | Dm7 | G7 | Cmaj7 | Bm7b5 E7 /' +
      'Am7 | Dm7 | G7 | Cmaj7 | Fmaj7 | Bm7b5 | E7 | Am7 A7 /' +
      'Dm7 | G7 | Em7 A7 | Dm7 | G7 | Cmaj7 | Bm7b5 | E7',
  },
  'another-you': {
    nom: 'There Will Never Be Another You', par: 'Harry Warren', famille: 'Standards', gamme: { tonique: 3, type: 'majeur' }, tempo: 160, jeu: 'swing',
    grille:
      'Ebmaj7 | Ebmaj7 | Dm7b5 | G7 | Cm7 | Cm7 | Bbm7 | Eb7 /' +
      'Abmaj7 | Db7 | Ebmaj7 | Cm7 | F7 | F7 | Fm7 | Bb7 /' +
      'Ebmaj7 | Ebmaj7 | Dm7b5 | G7 | Cm7 | Cm7 | Bbm7 | Eb7 /' +
      'Abmaj7 | Db7 | Ebmaj7 | Am7b5 D7 | Ebmaj7 Cm7 | Fm7 Bb7 | Eb6 | Fm7 Bb7',
  },
  stella: {
    nom: 'Stella by Starlight', par: 'Victor Young', famille: 'Standards', gamme: { tonique: 10, type: 'majeur' }, tempo: 140, jeu: 'swing',
    grille:
      'Em7b5 | A7 | Cm7 | F7 | Fm7 | Bb7 | Ebmaj7 | Ab7 /' +
      'Bbmaj7 | Em7b5 A7 | Dm7 | Bbm7 Eb7 | Fmaj7 | Em7b5 A7 | Am7b5 | D7 /' +
      'G7 | G7 | Cm7 | Cm7 | Ab7 | Ab7 | Bbmaj7 | Bbmaj7 /' +
      'Em7b5 | A7 | Dm7b5 | G7 | Cm7b5 | F7 | Bbmaj7 | Bbmaj7',
  },
  'all-of-me': {
    nom: 'All of Me', par: 'Gerald Marks', famille: 'Standards', gamme: { tonique: 0, type: 'majeur' }, tempo: 150, jeu: 'swing',
    grille:
      'Cmaj7 | Cmaj7 | E7 | E7 | A7 | A7 | Dm7 | Dm7 /' +
      'E7 | E7 | Am7 | Am7 | D7 | D7 | Dm7 | G7 /' +
      'Cmaj7 | Cmaj7 | E7 | E7 | A7 | A7 | Dm7 | Dm7 /' +
      'Fmaj7 | Fm6 | Em7 | A7 | Dm7 | G7 | C6 | Dm7 G7',
  },
  'just-friends': {
    nom: 'Just Friends', par: 'John Klenner', famille: 'Standards', gamme: { tonique: 7, type: 'majeur' }, tempo: 170, jeu: 'swing',
    grille:
      'Cmaj7 | Cmaj7 | Cm7 | F7 | Gmaj7 | Gmaj7 | Bbm7 | Eb7 /' +
      'Am7 | D7 | Bm7 | E7 | A7 | A7 | Am7 | D7 /' +
      'Cmaj7 | Cmaj7 | Cm7 | F7 | Gmaj7 | Gmaj7 | Bbm7 | Eb7 /' +
      'Am7 | D7 | Bm7 E7 | Am7 D7 | Gmaj7 | Gmaj7 | Am7 | D7',
  },
  softly: {
    nom: 'Softly, As in a Morning Sunrise', par: 'Sigmund Romberg', famille: 'Standards', gamme: { tonique: 0, type: 'mineur' }, tempo: 160, jeu: 'swing',
    grille:
      'Cm6 | Dm7b5 G7 | Cm6 | Dm7b5 G7 | Cm6 | Dm7b5 G7 | Cm6 | Cm6 /' +
      'Cm6 | Dm7b5 G7 | Cm6 | Dm7b5 G7 | Cm6 | Dm7b5 G7 | Cm6 | Cm6 /' +
      'Gm7b5 | C7 | Fm7 | Fm7 | Bb7 | Ebmaj7 | Abmaj7 | Dm7b5 G7 /' +
      'Cm6 | Dm7b5 G7 | Cm6 | Dm7b5 G7 | Cm6 | Dm7b5 G7 | Cm6 | Cm6',
  },
  'what-is-this': {
    nom: 'What Is This Thing Called Love', par: 'Cole Porter', famille: 'Standards', gamme: { tonique: 0, type: 'majeur' }, tempo: 200, jeu: 'swing',
    grille:
      'Dm7b5 | G7 | Cm7 | Cm7 | Gm7b5 | C7 | Fmaj7 | Fmaj7 /' +
      'Dm7b5 | G7 | Cm7 | Cm7 | Gm7b5 | C7 | Fmaj7 | Fmaj7 /' +
      'Cm7 | F7 | Bbmaj7 | Bbmaj7 | Ab7 | Ab7 | Dm7b5 | G7 /' +
      'Dm7b5 | G7 | Cm7 | Cm7 | Gm7b5 | C7 | Fmaj7 | Fmaj7',
  },
  cherokee: {
    nom: 'Cherokee', par: 'Ray Noble', famille: 'Standards', gamme: { tonique: 10, type: 'majeur' }, tempo: 240, jeu: 'swing',
    grille:
      'Bbmaj7 | Bbmaj7 | Fm7 | Bb7 | Ebmaj7 | Ebmaj7 | Ab7 | Ab7 | Bbmaj7 | Bbmaj7 | C7 | C7 | Cm7 | F7 | Bbmaj7 | Cm7 F7 /' +
      'Bbmaj7 | Bbmaj7 | Fm7 | Bb7 | Ebmaj7 | Ebmaj7 | Ab7 | Ab7 | Bbmaj7 | Bbmaj7 | C7 | C7 | Cm7 | F7 | Bbmaj7 | Bbmaj7 /' +
      'C#m7 | F#7 | Bmaj7 | Bmaj7 | Bm7 | E7 | Amaj7 | Amaj7 | Am7 | D7 | Gmaj7 | Gmaj7 | Gm7 | C7 | Cm7 | F7 /' +
      'Bbmaj7 | Bbmaj7 | Fm7 | Bb7 | Ebmaj7 | Ebmaj7 | Ab7 | Ab7 | Bbmaj7 | Bbmaj7 | C7 | C7 | Cm7 | F7 | Bbmaj7 | Bbmaj7',
  },
  'days-of-wine': {
    nom: 'Days of Wine and Roses', par: 'Henry Mancini', famille: 'Standards', gamme: { tonique: 5, type: 'majeur' }, tempo: 130, jeu: 'swing',
    grille:
      'Fmaj7 | Eb7 | Am7 | D7 | Gm7 | Gm7 | Bbm7 | Eb7 /' +
      'Am7 | D7 | Gm7 | C7 | Am7 | D7 | Gm7 | C7 /' +
      'Fmaj7 | Eb7 | Am7 | D7 | Gm7 | Gm7 | Bbm7 | Eb7 /' +
      'Am7 | Dm7 | Gm7 | Bbm7 Eb7 | Fmaj7 Dm7 | Gm7 C7 | Fmaj7 | Gm7 C7',
  },
  'green-dolphin': {
    nom: 'On Green Dolphin Street', par: 'Bronisław Kaper', famille: 'Standards', gamme: { tonique: 3, type: 'majeur' }, tempo: 160, jeu: 'swing',
    grille:
      'Ebmaj7 | Ebmaj7 | Ebm7 | Ebm7 | F7 | F7 | Emaj7 | Ebmaj7 /' +
      'Fm7 | Bb7 | Ebmaj7 | Ebmaj7 | Abm7 | Db7 | Gbmaj7 | Fm7 Bb7 /' +
      'Ebmaj7 | Ebmaj7 | Ebm7 | Ebm7 | F7 | F7 | Emaj7 | Ebmaj7 /' +
      'Fm7 | Bb7 | Gm7 C7 | Fm7 Bb7 | Ebmaj7 | Ebmaj7 | Fm7 | Bb7',
  },
  'funny-valentine': {
    nom: 'My Funny Valentine', par: 'Richard Rodgers', famille: 'Standards', gamme: { tonique: 0, type: 'mineur' }, tempo: 60, jeu: 'ballade',
    grille:
      'Cm6 | Cmmaj7 | Cm7 | Cm6 | Abmaj7 | Fm7 | Dm7b5 | G7 /' +
      'Cm6 | Cmmaj7 | Cm7 | Cm6 | Abmaj7 | Fm7 | Dm7b5 | G7 /' +
      'Ebmaj7 Fm7 | Gm7 Fm7 | Ebmaj7 Fm7 | Gm7 Fm7 | Ebmaj7 | Gm7 C7 | Fm7 | Bb7 /' +
      'Cm6 | Cmmaj7 | Cm7 | Cm6 | Abmaj7 | Dm7b5 G7 | Cm7 | Bbm7 Eb7 | Abmaj7 | Dm7b5 G7 | Cm6 | Dm7b5 G7',
  },
  honeysuckle: {
    nom: 'Honeysuckle Rose', par: 'Fats Waller', famille: 'Standards', gamme: { tonique: 5, type: 'majeur' }, tempo: 150, jeu: 'swing',
    grille:
      'Gm7 C7 | Gm7 C7 | Gm7 C7 | Gm7 C7 | F6 | F6 | F6 | F6 /' +
      'Gm7 C7 | Gm7 C7 | Gm7 C7 | Gm7 C7 | F6 | F6 | F6 | F6 /' +
      'F7 | F7 | Bb6 | Bb6 | G7 | G7 | Gm7 | C7 /' +
      'Gm7 C7 | Gm7 C7 | Gm7 C7 | Gm7 C7 | F6 | F6 | F6 | F6',
  },
  'lady-bird': {
    nom: 'Lady Bird', par: 'Tadd Dameron', famille: 'Standards', gamme: { tonique: 0, type: 'majeur' }, tempo: 160, jeu: 'swing',
    grille: 'Cmaj7 | Cmaj7 | Fm7 | Bb7 | Cmaj7 | Cmaj7 | Bbm7 | Eb7 / Abmaj7 | Abmaj7 | Am7 | D7 | Dm7 | G7 | Cmaj7 Ebmaj7 | Abmaj7 Dbmaj7',
  },
  'tune-up': {
    nom: 'Tune Up', par: 'Miles Davis', famille: 'Standards', gamme: { tonique: 2, type: 'majeur' }, tempo: 200, jeu: 'swing',
    grille: 'Em7 | A7 | Dmaj7 | Dmaj7 | Dm7 | G7 | Cmaj7 | Cmaj7 / Cm7 | F7 | Bbmaj7 | Ebmaj7 | Em7 | A7 | Dmaj7 | Em7 A7',
  },
  four: {
    nom: 'Four', par: 'Miles Davis', famille: 'Standards', gamme: { tonique: 3, type: 'majeur' }, tempo: 190, jeu: 'swing',
    grille:
      'Ebmaj7 | Ebmaj7 | Ebm7 | Ab7 | Fm7 | Fm7 | Abm7 | Db7 /' +
      'Ebmaj7 | Ebmaj7 | Gbm7 | B7 | Fm7 | Bb7 | Ebmaj7 | Fm7 Bb7 /' +
      'Ebmaj7 | Ebmaj7 | Ebm7 | Ab7 | Fm7 | Fm7 | Abm7 | Db7 /' +
      'Ebmaj7 | Ebmaj7 | Gbm7 | B7 | Fm7 | Bb7 | Eb6 | Fm7 Bb7',
  },
  solar: {
    nom: 'Solar', par: 'Miles Davis', famille: 'Standards', gamme: { tonique: 0, type: 'mineur' }, tempo: 160, jeu: 'swing',
    grille: 'Cmmaj7 | Cmmaj7 | Gm7 | C7 / Fmaj7 | Fmaj7 | Fm7 | Bb7 / Ebmaj7 | Ebm7 Ab7 | Dbmaj7 | Dm7b5 G7',
  },

  // ---------- Blues ----------
  'blues-fa': {
    nom: 'Blues en Fa', famille: 'Blues', gamme: { tonique: 5, type: 'blues' }, tempo: 120, jeu: 'swing',
    grille: 'F7 | Bb7 | F7 | Cm7 F7 / Bb7 | Bdim7 | F7 | D7 / Gm7 | C7 | F7 D7 | Gm7 C7',
  },
  'blues-sib': {
    nom: 'Blues en Si♭', famille: 'Blues', gamme: { tonique: 10, type: 'blues' }, tempo: 120, jeu: 'swing', grille: BLUES_SIB,
  },
  'straight-no-chaser': {
    nom: 'Straight, No Chaser', par: 'Thelonious Monk', famille: 'Blues', gamme: { tonique: 5, type: 'blues' }, tempo: 170, jeu: 'swing', grille: BLUES_BEBOP_FA,
  },
  'blue-monk': {
    nom: 'Blue Monk', par: 'Thelonious Monk', famille: 'Blues', gamme: { tonique: 10, type: 'blues' }, tempo: 130, jeu: 'swing',
    grille: 'Bb7 Eb7 | Bb7 | Eb7 | Bb7 / Eb7 | Edim7 | Bb7 | G7 / Cm7 | F7 | Bb7 G7 | Cm7 F7',
  },
  'bags-groove': {
    nom: "Bag's Groove", par: 'Milt Jackson', famille: 'Blues', gamme: { tonique: 5, type: 'blues' }, tempo: 140, jeu: 'swing', grille: blues('F7', 'Bb7', 'C7'),
  },
  'c-jam-blues': {
    nom: 'C Jam Blues', par: 'Duke Ellington', famille: 'Blues', gamme: { tonique: 0, type: 'blues' }, tempo: 150, jeu: 'swing', grille: blues('C7', 'F7', 'G7'),
  },
  'tenor-madness': {
    nom: 'Tenor Madness', par: 'Sonny Rollins', famille: 'Sonny Rollins', gamme: { tonique: 10, type: 'blues' }, tempo: 190, jeu: 'swing', grille: BLUES_SIB,
  },
  sonnymoon: {
    nom: 'Sonnymoon for Two', par: 'Sonny Rollins', famille: 'Sonny Rollins', gamme: { tonique: 10, type: 'blues' }, tempo: 170, jeu: 'swing', grille: blues('Bb7', 'Eb7', 'F7'),
  },
  'freddie-freeloader': {
    nom: 'Freddie Freeloader', par: 'Miles Davis', famille: 'Blues', gamme: { tonique: 10, type: 'blues' }, tempo: 125, jeu: 'swing',
    grille: 'Bb7 | Bb7 | Bb7 | Bb7 / Eb7 | Eb7 | Bb7 | Bb7 / F7 | Eb7 | Ab7 | Bb7',
  },
  'blue-train': {
    nom: 'Blue Train', par: 'John Coltrane', famille: 'John Coltrane', gamme: { tonique: 3, type: 'blues' }, tempo: 140, jeu: 'swing', grille: blues('Eb7', 'Ab7', 'Bb7'),
  },
  'bessies-blues': {
    nom: "Bessie's Blues", par: 'John Coltrane', famille: 'John Coltrane', gamme: { tonique: 3, type: 'blues' }, tempo: 200, jeu: 'swing',
    grille: 'Eb7 | Ab7 | Eb7 | Eb7 / Ab7 | Ab7 | Eb7 | Eb7 / Bb7 | Ab7 | Eb7 | Bb7',
  },
  'mr-pc': {
    nom: 'Mr. P.C.', par: 'John Coltrane', famille: 'John Coltrane', gamme: { tonique: 0, type: 'mineur' }, tempo: 240, jeu: 'swing',
    grille: 'Cm7 | Cm7 | Cm7 | Cm7 / Fm7 | Fm7 | Cm7 | Cm7 / Ab7 | G7 | Cm7 | G7',
  },
  equinox: {
    nom: 'Equinox', par: 'John Coltrane', famille: 'John Coltrane', gamme: { tonique: 1, type: 'mineur' }, tempo: 120, jeu: 'swing',
    grille: 'C#m7 | C#m7 | C#m7 | C#m7 / F#m7 | F#m7 | C#m7 | C#m7 / A7 | G#7 | C#m7 | C#m7',
  },

  // ---------- Bebop : Charlie Parker ----------
  'billies-bounce': {
    nom: "Billie's Bounce", par: 'Charlie Parker', famille: 'Bebop : Charlie Parker', gamme: { tonique: 5, type: 'blues' }, tempo: 180, jeu: 'swing', grille: BLUES_BEBOP_FA,
  },
  'nows-the-time': {
    nom: "Now's the Time", par: 'Charlie Parker', famille: 'Bebop : Charlie Parker', gamme: { tonique: 5, type: 'blues' }, tempo: 170, jeu: 'swing',
    grille: 'F7 | Bb7 | F7 | Cm7 F7 / Bb7 | Bb7 | F7 | Am7 D7 / Gm7 | C7 | F7 D7 | Gm7 C7',
  },
  'au-privave': {
    nom: 'Au Privave', par: 'Charlie Parker', famille: 'Bebop : Charlie Parker', gamme: { tonique: 5, type: 'blues' }, tempo: 200, jeu: 'swing',
    grille: 'F7 | Gm7 C7 | F7 | Cm7 F7 / Bb7 | Bbm7 Eb7 | F7 | Am7 D7 / Gm7 | C7 | F7 D7 | Gm7 C7',
  },
  'blues-for-alice': {
    nom: 'Blues for Alice', par: 'Charlie Parker', famille: 'Bebop : Charlie Parker', gamme: { tonique: 5, type: 'majeur' }, tempo: 180, jeu: 'swing',
    grille: 'Fmaj7 | Em7b5 A7 | Dm7 G7 | Cm7 F7 / Bb7 | Bbm7 Eb7 | Am7 D7 | Abm7 Db7 / Gm7 | C7 | F7 D7 | Gm7 C7',
  },
  'relaxin-camarillo': {
    nom: "Relaxin' at Camarillo", par: 'Charlie Parker', famille: 'Bebop : Charlie Parker', gamme: { tonique: 0, type: 'blues' }, tempo: 160, jeu: 'swing',
    grille: 'C7 | F7 | C7 | Gm7 C7 / F7 | Fm7 Bb7 | Em7 A7 | Ebm7 Ab7 / Dm7 | G7 | C7 A7 | Dm7 G7',
  },
  confirmation: {
    nom: 'Confirmation', par: 'Charlie Parker', famille: 'Bebop : Charlie Parker', gamme: { tonique: 5, type: 'majeur' }, tempo: 200, jeu: 'swing',
    grille:
      'Fmaj7 | Em7b5 A7 | Dm7 G7 | Cm7 F7 | Bb7 | Am7 D7 | Gm7 C7 | Am7 D7 /' +
      'Fmaj7 | Em7b5 A7 | Dm7 G7 | Cm7 F7 | Bb7 | Am7 D7 | Gm7 C7 | Fmaj7 /' +
      'Cm7 | F7 | Bbmaj7 | Bbmaj7 | Ebm7 | Ab7 | Dbmaj7 | Gm7 C7 /' +
      'Fmaj7 | Em7b5 A7 | Dm7 G7 | Cm7 F7 | Bb7 | Am7 D7 | Gm7 C7 | Fmaj7',
  },
  ornithology: {
    nom: 'Ornithology', par: 'Charlie Parker', famille: 'Bebop : Charlie Parker', gamme: { tonique: 7, type: 'majeur' }, tempo: 200, jeu: 'swing',
    grille:
      'Gmaj7 | Gmaj7 | Gm7 | C7 | Fmaj7 | Fmaj7 | Fm7 | Bb7 /' +
      'Ebmaj7 | Am7b5 D7 | Gmaj7 | Am7 D7 | Bm7 | Bbm7 Eb7 | Am7 | D7 /' +
      'Gmaj7 | Gmaj7 | Gm7 | C7 | Fmaj7 | Fmaj7 | Fm7 | Bb7 /' +
      'Ebmaj7 | Am7b5 D7 | Gmaj7 Em7 | Am7 D7 | Bm7 E7 | Am7 D7 | Gmaj7 | Am7 D7',
  },
  anthropology: {
    nom: 'Anthropology', par: 'Charlie Parker', famille: 'Bebop : Charlie Parker', gamme: { tonique: 10, type: 'majeur' }, tempo: 240, jeu: 'swing', grille: RHYTHM,
  },

  // ---------- John Coltrane ----------
  'giant-steps': {
    nom: 'Giant Steps', par: 'John Coltrane', famille: 'John Coltrane', gamme: { tonique: 11, type: 'majeur' }, tempo: 200, jeu: 'swing',
    grille:
      'Bmaj7 D7 | Gmaj7 Bb7 | Ebmaj7 | Am7 D7 | Gmaj7 Bb7 | Ebmaj7 F#7 | Bmaj7 | Fm7 Bb7 /' +
      'Ebmaj7 | Am7 D7 | Gmaj7 | C#m7 F#7 | Bmaj7 | Fm7 Bb7 | Ebmaj7 | C#m7 F#7',
  },
  impressions: {
    nom: 'Impressions', par: 'John Coltrane', famille: 'John Coltrane', gamme: { tonique: 2, type: 'dorien' }, tempo: 240, jeu: 'modal',
    grille: `${fois(8, 'Dm7')} / ${fois(8, 'Dm7')} / ${fois(8, 'Ebm7')} / ${fois(8, 'Dm7')}`,
  },

  // ---------- Sonny Rollins ----------
  'st-thomas': {
    nom: 'St. Thomas', par: 'Sonny Rollins', famille: 'Sonny Rollins', gamme: { tonique: 0, type: 'majeur' }, tempo: 200, jeu: 'bossa',
    grille: 'Cmaj7 | Cmaj7 A7 | Dm7 G7 | Cmaj7 | Cmaj7 | Cmaj7 A7 | Dm7 G7 | Cmaj7 / Em7b5 | A7 | Dm7 | G7 | Cmaj7 A7 | Dm7 G7 | Cmaj7 | Cmaj7',
  },
  oleo: {
    nom: 'Oleo', par: 'Sonny Rollins', famille: 'Sonny Rollins', gamme: { tonique: 10, type: 'majeur' }, tempo: 230, jeu: 'swing', grille: RHYTHM,
  },

  // ---------- Rhythm changes ----------
  'rhythm-changes': {
    nom: 'Rhythm changes (I Got Rhythm)', par: 'George Gershwin', famille: 'Rhythm changes', gamme: { tonique: 10, type: 'majeur' }, tempo: 200, jeu: 'swing', grille: RHYTHM,
  },
  'lester-leaps-in': {
    nom: 'Lester Leaps In', par: 'Lester Young', famille: 'Rhythm changes', gamme: { tonique: 10, type: 'majeur' }, tempo: 210, jeu: 'swing', grille: RHYTHM,
  },
  'cotton-tail': {
    nom: 'Cotton Tail', par: 'Duke Ellington', famille: 'Rhythm changes', gamme: { tonique: 10, type: 'majeur' }, tempo: 230, jeu: 'swing', grille: RHYTHM,
  },
  'rhythm-a-ning': {
    nom: 'Rhythm-a-Ning', par: 'Thelonious Monk', famille: 'Rhythm changes', gamme: { tonique: 10, type: 'majeur' }, tempo: 210, jeu: 'swing', grille: RHYTHM,
  },

  // ---------- Modal, latin et soul ----------
  'so-what': {
    nom: 'So What', par: 'Miles Davis', famille: 'Modal, latin et soul', gamme: { tonique: 2, type: 'dorien' }, tempo: 136, jeu: 'modal',
    grille: `${fois(8, 'Dm7')} / ${fois(8, 'Dm7')} / ${fois(8, 'Ebm7')} / ${fois(8, 'Dm7')}`,
  },
  'maiden-voyage': {
    nom: 'Maiden Voyage', par: 'Herbie Hancock', famille: 'Modal, latin et soul', gamme: { tonique: 2, type: 'mixolydien' }, tempo: 120, jeu: 'modal',
    grille: `${fois(4, 'D7sus4')} | ${fois(4, 'F7sus4')} / ${fois(4, 'D7sus4')} | ${fois(4, 'F7sus4')} / ${fois(4, 'Eb7sus4')} | ${fois(4, 'C#m7')} / ${fois(4, 'D7sus4')} | ${fois(4, 'F7sus4')}`,
  },
  'cantaloupe-island': {
    nom: 'Cantaloupe Island', par: 'Herbie Hancock', famille: 'Modal, latin et soul', gamme: { tonique: 5, type: 'dorien' }, tempo: 110, jeu: 'modal',
    grille: `${fois(4, 'Fm7')} / ${fois(4, 'Db7')} / ${fois(4, 'Dm7')} / ${fois(4, 'Fm7')}`,
  },
  'watermelon-man': {
    nom: 'Watermelon Man', par: 'Herbie Hancock', famille: 'Modal, latin et soul', gamme: { tonique: 5, type: 'blues' }, tempo: 130, jeu: 'swing',
    grille: 'F7 | F7 | F7 | F7 / Bb7 | Bb7 | F7 | F7 / C7 | Bb7 | C7 | Bb7 / F7 | F7 | F7 | F7',
  },
  'song-for-my-father': {
    nom: 'Song for My Father', par: 'Horace Silver', famille: 'Modal, latin et soul', gamme: { tonique: 5, type: 'mineur' }, tempo: 120, jeu: 'bossa',
    grille: 'Fm7 | Fm7 | Eb7 | Eb7 | Db7 | C7 | Fm7 | Fm7 / Fm7 | Fm7 | Eb7 | Eb7 | Db7 | C7 | Fm7 | Fm7 / Eb7 | Eb7 | Fm7 | Fm7 | Eb7 | Db7 C7 | Fm7 | Fm7',
  },
  'blue-bossa': {
    nom: 'Blue Bossa', par: 'Kenny Dorham', famille: 'Modal, latin et soul', gamme: { tonique: 0, type: 'mineur' }, tempo: 150, jeu: 'bossa',
    grille: 'Cm7 | Cm7 | Fm7 | Fm7 | Dm7b5 | G7 | Cm7 | Cm7 / Ebm7 | Ab7 | Dbmaj7 | Dbmaj7 | Dm7b5 | G7 | Cm7 | Dm7b5 G7',
  },
  ipanema: {
    nom: 'The Girl from Ipanema', par: 'Antônio Carlos Jobim', famille: 'Modal, latin et soul', gamme: { tonique: 5, type: 'majeur' }, tempo: 130, jeu: 'bossa',
    grille:
      'Fmaj7 | Fmaj7 | G7 | G7 | Gm7 | Gb7 | Fmaj7 | Gb7 /' +
      'Fmaj7 | Fmaj7 | G7 | G7 | Gm7 | Gb7 | Fmaj7 | Fmaj7 /' +
      'Gbmaj7 | Gbmaj7 | B7 | B7 | F#m7 | F#m7 | D7 | D7 | Gm7 | Gm7 | Eb7 | Eb7 | Am7 | D7 | Gm7 | C7 /' +
      'Fmaj7 | Fmaj7 | G7 | G7 | Gm7 | Gb7 | Fmaj7 | Gb7',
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
