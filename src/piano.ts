// Agent pianiste : il accompagne avec les mains de vrais pianistes de jazz. Chaque demi-mesure, il rejoue un
// fragment de main gauche relevé dans la Jazz Trio Database (entrainement/mains.py) : les notes de l'accord, leur
// placement exact (swing, jeu en avance ou en arrière), leur durée et leur toucher, transposés sur ta grille.
// - Le fragment est choisi pour l'accord du moment, dans la gamme du moment, près du registre du précédent
//   (les mains bougent peu) et plus ou moins dense selon le sax.
// - Plus le sax est intense, plus le piano est dense ; quand le sax joue, il se met en retrait,
//   quand le sax respire, il remplit l'espace.
import { Echantillonneur } from './echantillons.ts';
import MAINS from './mains.json' with { type: 'json' };
import { ACCORDS, memeAccord, type Accord, type TypeAccord } from './harmonie.ts';

export const ENREGISTREES = [48, 52, 56, 60, 64, 68, 72, 76, 80, 84];
const BAS = 50; // Ré3
const HAUT = 77; // Fa5 : le médium, sans couvrir le sax

// Demi-tons au-dessus de la fondamentale (absente), le vocabulaire d'un pianiste de jazz : formes A (tierce en bas)
// et B (septième en bas), voicings en quartes (« So What »), couleurs 6/9 et 13. Une tension qui ne va pas avec la
// gamme du moment est baissée d'un demi-ton : sur un V7 de mineur, le 9 devient ♭9 et le 13 devient ♭13.
export const VOICINGS: Record<TypeAccord, number[][]> = {
  maj7: [[4, 7, 11, 14], [11, 14, 16, 19], [4, 9, 11, 14], [7, 11, 14, 16]], // 3 5 7 9 · 7 9 3 5 · 3 6 7 9 · 5 7 9 3
  '6': [[4, 7, 9, 14], [9, 14, 16, 19], [4, 9, 14, 19]], // 3 5 6 9 · 6 9 3 5 · 3 6 9 5 (6/9 en quartes)
  '7': [[4, 9, 10, 14], [10, 14, 16, 21], [4, 10, 14, 21], [10, 16, 21, 26]], // 3 13 ♭7 9 · ♭7 9 3 13 · 3 ♭7 9 13 · ♭7 3 13 9
  m7: [[3, 7, 10, 14], [10, 14, 15, 19], [5, 10, 15, 19], [3, 10, 14, 17]], // ♭3 5 ♭7 9 · ♭7 9 ♭3 5 · « So What » · ♭3 ♭7 9 11
  m6: [[3, 7, 9, 14], [9, 14, 15, 19]], // ♭3 5 6 9
  'm(maj7)': [[3, 7, 11, 14], [11, 14, 15, 19]], // ♭3 5 7 9
  'm7♭5': [[3, 6, 10, 12], [10, 12, 15, 18], [6, 10, 15, 17]], // ♭3 ♭5 ♭7 1 · ♭5 ♭7 ♭3 11
  dim7: [[3, 6, 9, 12], [9, 12, 15, 18]],
  '7sus4': [[5, 7, 10, 14], [10, 14, 17, 19], [5, 10, 14, 19]], // 4 5 ♭7 9 · en quartes
};

// Note de vrai pianiste : placement et durée en temps depuis le début de la demi-mesure, hauteur, toucher (0 à 1).
export type NoteDeMain = [number, number, number, number];
const BANQUE = MAINS as unknown as Record<string, NoteDeMain[][]>; // hauteurs écrites depuis la fondamentale de l'accord

// Voicing de l'accord le plus proche du précédent (les voix bougent le moins possible).
// gamme : notes de la gamme de l'accord ; une tension qui n'y est pas est baissée d'un demi-ton (♭9, ♭13).
// hasard : un peu de jeu, pour qu'il ne prenne pas toujours la même forme quand plusieurs enchaînent aussi bien.
export function voicing(accord: Accord, gamme: number[], precedent: number[] | null, hasard = () => 0) {
  const tons = ACCORDS[accord.type].notes;
  const dans = (i: number) => gamme.includes((accord.fondamentale + i) % 12);
  let meilleur: number[] = [];
  let ecartMin = Infinity;
  for (const forme of VOICINGS[accord.type]) {
    const intervalles = forme.map((i) => (!tons.includes(i % 12) && !dans(i) && dans(i - 1) ? i - 1 : i));
    for (let octave = 3; octave <= 6; octave++) {
      const notes = intervalles.map((i) => octave * 12 + accord.fondamentale + i);
      if (notes[0] < BAS || notes[3] > HAUT) continue;
      let ecart = precedent
        ? notes.reduce((s, n, k) => s + Math.abs(n - precedent[k]), 0)
        : Math.abs(notes[0] + notes[3] - 2 * 62);
      ecart += 3 * hasard();
      if (ecart < ecartMin) [ecartMin, meilleur] = [ecart, notes];
    }
  }
  return meilleur;
}

// Un fragment de vrai pianiste pour l'accord, transposé : ses notes vont avec l'accord et la gamme du moment, son
// nombre d'attaques est proche de la densité voulue (0 à 1), et il reste près du registre du précédent (centre :
// sa hauteur moyenne). null si aucun ne convient (le piano joue alors un voicing écrit).
export function fragment(accord: Accord, gamme: number[], densite: number, centre: number, hasard = Math.random): NoteDeMain[] | null {
  const banque = BANQUE[accord.type];
  if (!banque?.length) return null;
  const permises = new Set([...ACCORDS[accord.type].notes.map((n) => (accord.fondamentale + n) % 12), ...gamme]);
  const voulues = 0.5 + 2.5 * densite; // attaques par demi-mesure
  let meilleur: NoteDeMain[] | null = null;
  let coutMin = Infinity;
  for (let essai = 0; essai < 60; essai++) {
    const f = banque[Math.floor(hasard() * banque.length)];
    if (!f.every(([, , h]) => permises.has((h + accord.fondamentale) % 12))) continue;
    const moyenne = accord.fondamentale + f.reduce((s, n) => s + n[2], 0) / f.length;
    const octave = 12 * Math.round((centre - moyenne) / 12);
    const notes = f.map(([p, d, h, v]): NoteDeMain => [p, d, h + accord.fondamentale + octave, v]);
    if (Math.min(...notes.map((n) => n[2])) < BAS - 2 || Math.max(...notes.map((n) => n[2])) > HAUT + 4) continue;
    const attaques = new Set(f.map(([p]) => Math.round(p * 6))).size;
    const cout = Math.abs(attaques - voulues) + Math.abs(moyenne + octave - centre) / 3 + hasard();
    if (cout < coutMin) [coutMin, meilleur] = [cout, notes];
  }
  return meilleur;
}

// Densité voulue : l'intensité du sax, en retrait quand il joue (d'autant plus qu'il joue beaucoup de notes :
// notesParMesure), plus présente quand il respire.
export const densiteVoulue = (intensite: number, saxActif: boolean, notesParMesure = 0) =>
  Math.min(1, saxActif ? 0.65 * intensite * (1 - 0.6 * Math.min(1, notesParMesure / 8)) : 0.15 + intensite);

export type JeuDePiano = {
  n: number; // temps de la session
  heure: number;
  duree: number; // d'un temps, en secondes
  accordAu: (n: number) => Accord | null;
  gammeAu: (n: number) => number[];
  intensite: number;
  saxActif: boolean;
  notesDuSax: number; // notes par mesure jouées par le sax
};

export class Piano {
  private centre = 62; // hauteur moyenne du dernier fragment : les mains bougent peu
  private ctx: BaseAudioContext;
  private sons: Echantillonneur;
  private sortie: AudioNode;

  private constructor(ctx: BaseAudioContext, sons: Echantillonneur, sortie: AudioNode) {
    this.ctx = ctx;
    this.sons = sons;
    this.sortie = sortie;
  }

  static async creer(ctx: BaseAudioContext, sortie: AudioNode) {
    return new Piano(ctx, await Echantillonneur.creer(ctx, 'piano', ENREGISTREES), sortie);
  }

  // La fin du morceau : l'accord final aux deux mains (fondamentale et quinte en bas, le voicing au-dessus),
  // égrené du grave à l'aigu, et laissé sonner.
  finir(accord: Accord, t: number) {
    const bas = 36 + accord.fondamentale;
    [bas, bas + 7, ...voicing(accord, [], null)].forEach((h, i) => this.sons.jouer(h, t + 0.03 * i, 4, 0.3, this.sortie));
  }

  // Appelée à chaque temps ; le piano joue par demi-mesures, sur le 1 et le 3.
  jouerTemps(j: JeuDePiano) {
    if (j.n % 2) return;
    const accord = j.accordAu(j.n);
    if (!accord) return;
    const gamme = j.gammeAu(j.n);
    let notes = fragment(accord, gamme, densiteVoulue(j.intensite, j.saxActif, j.notesDuSax), this.centre);
    if (!notes) notes = voicing(accord, gamme, null).map((h): NoteDeMain => [0, 1.5, h, 0.5]);
    // Si l'accord change à la demi-mesure suivante, ce qui sonnerait juste avant serait déjà faux.
    const suivant = j.accordAu(j.n + 2);
    if (suivant && !memeAccord(suivant, accord)) notes = notes.filter(([p]) => p < 1.85);
    if (!notes.length) return;
    this.centre = notes.reduce((s, n) => s + n[2], 0) / notes.length;
    // Plus l'intensité est faible, plus le toucher est doux et le son feutré.
    const filtre = this.ctx.createBiquadFilter();
    filtre.type = 'lowpass';
    filtre.frequency.value = 1500 + 4500 * j.intensite;
    filtre.connect(this.sortie);
    const niveau = 0.12 + 0.13 * j.intensite;
    for (const [p, d, h, v] of notes) {
      // Le placement du pianiste, à l'heure de ton tempo ; le relevé raccourcit souvent les notes : 0,4 temps au moins.
      const debut = j.heure + Math.max(0, p) * j.duree;
      this.sons.jouer(h, debut, Math.max(0.4, d) * j.duree, Math.min(0.45, niveau * 2 * v), filtre);
    }
  }
}
