// Harmonie du sax : la gamme en cours (tonique + mode) et l'accord de chaque mesure.
// Tout est en son réel, en classes de hauteur (0 = Do … 11 = Si) ; l'affichage transpose pour l'alto.
//
// Gamme : histogramme des notes pondéré par leur durée, qui s'efface avec le temps.
// - l'ensemble des notes jouées désigne la gamme (c'est ce qui fixe l'armure) ;
// - la tonique est la note sur laquelle on insiste : notes longues, quinte, fins de phrase.
// Accord : pour chaque mesure, l'accord qui explique le mieux les notes jouées dans la mesure,
// en préférant les accords de la gamme ; sans indice clair, l'accord précédent est conservé.

export type TypeGamme =
  | 'majeur' | 'mineur' | 'dorien' | 'mixolydien' | 'blues'
  | 'mineur harmonique' | 'mineur mélodique' | 'lydien' | 'phrygien' | 'locrien';
export type Gamme = { tonique: number; type: TypeGamme };
export type TypeAccord = keyof typeof ACCORDS;
export type Accord = { fondamentale: number; type: TypeAccord };
export type Mesure = { numero: number; debut: number; poids: number[]; accord: Accord | null };

// notes : demi-tons depuis la tonique ; ionien : où se trouve la tonique du majeur qui donne l'armure ;
// priorite : départage les gammes qui expliquent aussi bien les notes jouées.
export const GAMMES: Record<TypeGamme, { notes: number[]; ionien: number; priorite: number }> = {
  majeur: { notes: [0, 2, 4, 5, 7, 9, 11], ionien: 0, priorite: 0.05 },
  mineur: { notes: [0, 2, 3, 5, 7, 8, 10], ionien: 9, priorite: 0.04 },
  dorien: { notes: [0, 2, 3, 5, 7, 9, 10], ionien: 2, priorite: 0.03 },
  mixolydien: { notes: [0, 2, 4, 5, 7, 9, 10], ionien: 7, priorite: 0.03 },
  blues: { notes: [0, 3, 4, 5, 6, 7, 10], ionien: 0, priorite: 0.02 },
  'mineur harmonique': { notes: [0, 2, 3, 5, 7, 8, 11], ionien: 9, priorite: 0.02 },
  'mineur mélodique': { notes: [0, 2, 3, 5, 7, 9, 11], ionien: 9, priorite: 0.01 },
  lydien: { notes: [0, 2, 4, 6, 7, 9, 11], ionien: 5, priorite: 0.01 },
  phrygien: { notes: [0, 1, 3, 5, 7, 8, 10], ionien: 4, priorite: 0.01 },
  locrien: { notes: [0, 1, 3, 5, 6, 8, 10], ionien: 11, priorite: 0 },
};

// Accords de quatre sons du jazz. tensions : notes ajoutées admises sans pénalité.
export const ACCORDS = {
  maj7: { notes: [0, 4, 7, 11], tensions: [2, 6, 9], priorite: 0.02 },
  '6': { notes: [0, 4, 7, 9], tensions: [2], priorite: 0 },
  '7': { notes: [0, 4, 7, 10], tensions: [1, 2, 3, 6, 8, 9], priorite: 0.02 },
  m7: { notes: [0, 3, 7, 10], tensions: [2, 5, 9], priorite: 0.02 },
  m6: { notes: [0, 3, 7, 9], tensions: [2, 5], priorite: 0 },
  'm(maj7)': { notes: [0, 3, 7, 11], tensions: [2, 5], priorite: -0.02 },
  'm7♭5': { notes: [0, 3, 6, 10], tensions: [2, 5, 8], priorite: 0.01 },
  dim7: { notes: [0, 3, 6, 9], tensions: [2, 5, 8, 11], priorite: -0.01 },
  '7sus4': { notes: [0, 5, 7, 10], tensions: [2, 9], priorite: -0.01 },
};

const OUBLI = 3; // s : une note jouée il y a 3 s pèse 2,7 fois moins (~8 s de mémoire)
const PREUVE_MIN = 2; // s de notes avant d'annoncer une première gamme
const SEUIL_VALIDATION = 0.6; // ≈ avoir mené pendant une mesure (l'avance s'use au rythme d'une mesure)
const POIDS_FIN_PHRASE = 0.5; // s ajoutées à la note qui termine une phrase (elle sonne comme une tonique)
const ANTICIPATION = 0.08; // s : une note attaquée juste avant le temps 1 compte pour la nouvelle mesure
const PREUVE_ACCORD = 0.15; // s de notes dans la mesure pour proposer un nouvel accord
const MESURES_GARDEES = 8;

const zeros = () => new Array<number>(12).fill(0);
const somme = (t: number[]) => t.reduce((a, b) => a + b, 0);

export class Harmonie {
  gamme: Gamme | null = null; // gamme validée
  mesures: Mesure[] = []; // dernières mesures, la plus récente à la fin
  private poids = zeros();
  private fins = zeros();
  private derniereHeure = -1;
  private notePrecedente: number | null = null;
  private avance = new Map<string, number>(); // temps passé en tête, récent, par gamme
  private aVenir: { numero: number; debut: number }[] = [];

  // Appelée par l'horloge de la batterie pour chaque temps 1 programmé.
  nouvelleMesure(numero: number, debut: number) {
    this.aVenir.push({ numero, debut });
  }

  oublierMesures() {
    this.mesures = [];
    this.aVenir = [];
  }

  // Appelée à chaque analyse (~5 ms) avec la note en cours (MIDI réel) ou null.
  ajouter(note: number | null, heure: number, dureeMesure: number) {
    const dt = this.derniereHeure < 0 ? 0 : Math.min(0.1, heure - this.derniereHeure);
    this.derniereHeure = heure;
    const effacement = Math.exp(-dt / OUBLI);
    for (let i = 0; i < 12; i++) {
      this.poids[i] *= effacement;
      this.fins[i] *= effacement;
    }
    if (note === null && this.notePrecedente !== null) this.fins[this.notePrecedente % 12] += POIDS_FIN_PHRASE;
    this.notePrecedente = note;

    // Passage à la mesure suivante : l'accord de celle qui se termine est figé.
    while (this.aVenir.length && this.aVenir[0].debut - ANTICIPATION <= heure) {
      const { numero, debut } = this.aVenir.shift()!;
      const accord = this.mesures.at(-1)?.accord ?? null;
      this.mesures = [...this.mesures, { numero, debut, poids: zeros(), accord }].slice(-MESURES_GARDEES);
    }
    if (note === null) return;

    const pc = note % 12;
    this.poids[pc] += dt;
    const courante = this.mesures.at(-1);
    if (courante) {
      courante.poids[pc] += dt;
      courante.accord = this.accordDe(courante.poids, this.mesures.at(-2)?.accord ?? null);
    }

    if (somme(this.poids) < PREUVE_MIN) return;
    // Une gamme n'est validée qu'après avoir mené l'essentiel d'une mesure.
    const meilleure = this.meilleureGamme();
    const cle = `${meilleure.tonique}-${meilleure.type}`;
    const usure = Math.exp(-dt / dureeMesure);
    for (const [k, v] of this.avance) this.avance.set(k, v * usure);
    const avance = (this.avance.get(cle) ?? 0) + dt;
    this.avance.set(cle, avance);
    const actuelle = this.gamme && `${this.gamme.tonique}-${this.gamme.type}`;
    if (cle !== actuelle && avance >= SEUIL_VALIDATION * dureeMesure) this.gamme = meilleure;
  }

  private meilleureGamme(): Gamme {
    const total = somme(this.poids);
    const totalFins = somme(this.fins);
    let meilleure: Gamme = { tonique: 0, type: 'majeur' };
    let max = -Infinity;
    for (let tonique = 0; tonique < 12; tonique++) {
      // Insistance sur la tonique : sa durée, celle de sa quinte, les fins de phrase.
      const insistance =
        (this.poids[tonique] + 0.5 * this.poids[(tonique + 7) % 12] + this.fins[tonique]) / (total + totalFins);
      for (const [type, g] of Object.entries(GAMMES) as [TypeGamme, (typeof GAMMES)[TypeGamme]][]) {
        // Part des notes jouées qui appartiennent à la gamme : c'est le critère principal.
        const couverture = somme(g.notes.map((n) => this.poids[(tonique + n) % 12])) / total;
        const score = 4 * couverture + 1.5 * insistance + g.priorite;
        if (score > max) [max, meilleure] = [score, { tonique, type }];
      }
    }
    return meilleure;
  }

  private accordDe(poids: number[], precedent: Accord | null): Accord | null {
    const total = somme(poids);
    if (total < PREUVE_ACCORD) return precedent;
    const gamme = this.gamme && GAMMES[this.gamme.type].notes.map((n) => (this.gamme!.tonique + n) % 12);
    let meilleur: Accord | null = null;
    let max = -Infinity;
    for (let fondamentale = 0; fondamentale < 12; fondamentale++) {
      for (const [type, a] of Object.entries(ACCORDS) as [TypeAccord, (typeof ACCORDS)[TypeAccord]][]) {
        const notes = a.notes.map((n) => (fondamentale + n) % 12);
        const dedans = somme(notes.map((n) => poids[n]));
        const tensions = somme(a.tensions.map((n) => poids[(fondamentale + n) % 12]));
        const dehors = total - dedans - tensions;
        let score = (dedans + 0.3 * poids[fondamentale] - 0.8 * dehors) / total + a.priorite;
        if (gamme && notes.every((n) => gamme.includes(n))) score += 0.15; // accord de la gamme
        if (this.gamme && fondamentale === this.gamme.tonique) score += 0.1; // par défaut : la tonique
        if (precedent && precedent.fondamentale === fondamentale && precedent.type === type) score += 0.05;
        if (score > max) [max, meilleur] = [score, { fondamentale, type }];
      }
    }
    return meilleur;
  }
}

// Rôle d'une note dans un accord (intervalle depuis la fondamentale).
export function fonctionDansAccord(note: number, accord: Accord) {
  const i = (note - accord.fondamentale + 120) % 12;
  if (ACCORDS[accord.type].notes.includes(i)) {
    const septieme = accord.type === 'dim7' ? 'septième' : 'sixte';
    return ['fondamentale', '', '', 'tierce', 'tierce', 'quarte', 'quinte ♭', 'quinte', '', septieme, 'septième', 'septième'][i];
  }
  return ['', '♭9', '9e', '♯9', 'tierce maj.', '11e', '♯11', 'quinte juste', '♭13', '13e', '♭7', '7e maj.'][i];
}

// Degré d'une note dans la gamme (1 = tonique).
export function degreDansGamme(note: number, gamme: Gamme) {
  return ['1', '♭2', '2', '♭3', '3', '4', '♯4', '5', '♭6', '6', '♭7', '7'][(note - gamme.tonique + 120) % 12];
}
