// Agent pianiste : accompagne avec de petits accords sans fondamentale (voicings A/B à quatre sons,
// enchaînés au plus près), sur les rythmes de vrais pianistes de jazz, plus ou moins denses.
// - Plus le sax est intense, plus le piano est dense ; quand le sax joue, il se met en retrait,
//   quand le sax respire, il remplit l'espace.
// - Un accord joué sur un « et » juste avant un changement annonce déjà l'accord suivant.
import { ratioSwing } from './batterie.ts';
import { Echantillonneur } from './echantillons.ts';
import COMPING from './comping.json' with { type: 'json' };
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

// Rythmes d'une mesure, relevés chez de vrais pianistes (entrainement/comping.py, 119 000 mesures de la Jazz
// Trio Database) : [temps (0 à 3, x.5 = croche « et » swinguée), durée en temps] pour chaque accord, et le nombre
// de mesures où ce rythme revient.
export const MOTIFS = COMPING.map((r) => r.motif as [number, number][]);
const FOIS = COMPING.map((r) => r.fois);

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

// Rythme de la mesure : la densité voulue (0 à 1) donne le nombre d'accords (1 à 5, avec un peu de jeu) ;
// parmi les rythmes de vrais pianistes qui en ont autant, on tire au sort selon leur fréquence, jamais deux fois
// le même de suite.
export function choisirMotif(densite: number, precedent: number, hasard = Math.random) {
  const accords = Math.max(1, Math.min(5, Math.round(1 + 4 * densite + (hasard() - 0.5) * 1.5)));
  const candidats = MOTIFS.flatMap((m, i) => (m.length === accords && i !== precedent ? [i] : []));
  let r = hasard() * candidats.reduce((s, i) => s + FOIS[i], 0);
  for (const i of candidats) if ((r -= FOIS[i]) < 0) return i;
  return candidats[candidats.length - 1];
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
  private motif = 0;
  private precedent: number[] | null = null;
  private anticipe = -1; // temps dont l'accord a déjà été joué en avance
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

  jouerTemps(j: JeuDePiano) {
    const temps = j.n % 4;
    if (temps === 0) this.motif = choisirMotif(densiteVoulue(j.intensite, j.saxActif, j.notesDuSax), this.motif);
    for (const [t, d] of MOTIFS[this.motif]) {
      if (Math.floor(t) !== temps) continue;
      const surLeEt = t % 1 !== 0;
      if (!surLeEt && this.anticipe === j.n) continue; // déjà joué en avance : on le laisse sonner
      const suivant = j.accordAu(j.n + 1);
      const enAvance = surLeEt && suivant !== null && !memeAccord(suivant, j.accordAu(j.n));
      const k = enAvance ? j.n + 1 : j.n;
      const accord = j.accordAu(k);
      if (!accord) continue;
      if (enAvance) this.anticipe = j.n + 1;
      // Un poil derrière le temps, comme un pianiste qui accompagne détendu.
      const debut = j.heure + 0.012 + (surLeEt ? ratioSwing(60 / j.duree) * j.duree : 0);
      const notes = voicing(accord, j.gammeAu(k), this.precedent, Math.random);
      this.precedent = notes;
      // Plus l'intensité est faible, plus le toucher est doux et le son feutré.
      const filtre = this.ctx.createBiquadFilter();
      filtre.type = 'lowpass';
      filtre.frequency.value = 1500 + 4500 * j.intensite;
      filtre.connect(this.sortie);
      // Les contretemps et les anticipations sont appuyés, les accords sur le temps posés plus doucement.
      const v = (0.12 + 0.13 * j.intensite) * (enAvance ? 1.2 : surLeEt ? 1.05 : 0.85);
      // Les quatre notes à quelques millisecondes d'écart, comme sous de vrais doigts ; la note du haut chante un peu.
      notes.forEach((n, i) =>
        this.sons.jouer(n, debut + i * 0.004 + Math.random() * 0.006, d * j.duree, v * (i === 3 ? 1.1 : 0.95) * (0.85 + 0.3 * Math.random()), filtre),
      );
    }
  }
}
