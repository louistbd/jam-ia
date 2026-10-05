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
// priorite : départage les gammes qui expliquent aussi bien les notes jouées ; les modes rares
// (lydien, phrygien, locrien) demandent une tonique bien marquée.
export const GAMMES: Record<TypeGamme, { notes: number[]; ionien: number; priorite: number }> = {
  majeur: { notes: [0, 2, 4, 5, 7, 9, 11], ionien: 0, priorite: 0.05 },
  mineur: { notes: [0, 2, 3, 5, 7, 8, 10], ionien: 9, priorite: 0.04 },
  dorien: { notes: [0, 2, 3, 5, 7, 9, 10], ionien: 2, priorite: 0.03 },
  mixolydien: { notes: [0, 2, 4, 5, 7, 9, 10], ionien: 7, priorite: 0.03 },
  blues: { notes: [0, 3, 4, 5, 6, 7, 10], ionien: 0, priorite: 0.02 },
  'mineur harmonique': { notes: [0, 2, 3, 5, 7, 8, 11], ionien: 9, priorite: 0.02 },
  'mineur mélodique': { notes: [0, 2, 3, 5, 7, 9, 11], ionien: 9, priorite: 0.01 },
  lydien: { notes: [0, 2, 4, 6, 7, 9, 11], ionien: 5, priorite: -0.03 },
  phrygien: { notes: [0, 1, 3, 5, 7, 8, 10], ionien: 4, priorite: -0.03 },
  locrien: { notes: [0, 1, 3, 5, 6, 8, 10], ionien: 11, priorite: -0.06 },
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
const PREUVE_MIN = 1.5; // s de notes jouées (au total, pauses non comptées) avant d'annoncer une première gamme
const SEUIL_VALIDATION = 0.6; // ≈ avoir mené pendant une mesure (l'avance s'use au rythme d'une mesure)
const POIDS_FIN_PHRASE = 0.5; // s ajoutées à la note qui termine une phrase (elle sonne comme une tonique)
const ANTICIPATION = 0.08; // s : une note attaquée juste avant le temps 1 compte pour la nouvelle mesure
const PREUVE_ACCORD = 0.15; // s de notes dans la mesure pour proposer un nouvel accord
const MESURES_GARDEES = 8;

const MARGE_CHANGEMENT = 0.1; // avance qu'un accord doit avoir sur l'accord attendu pour le remplacer
const QUINTE = 0.05; // préférence pour l'enchaînement naturel du jazz : la fondamentale descend d'une quinte

const zeros = () => new Array<number>(12).fill(0);
const somme = (t: number[]) => t.reduce((a, b) => a + b, 0);
const TOUS_LES_ACCORDS: Accord[] = Array.from({ length: 12 }, (_, fondamentale) =>
  (Object.keys(ACCORDS) as TypeAccord[]).map((type) => ({ fondamentale, type })),
).flat();

export const memeAccord = (a: Accord | null, b: Accord | null) =>
  a !== null && b !== null && a.fondamentale === b.fondamentale && a.type === b.type;

export const notesDeLaGamme = (g: Gamme) => GAMMES[g.type].notes.map((n) => (g.tonique + n) % 12);

// Accords de quatre sons de la gamme, en empilant ses tierces ; le blues prend ses trois accords de septième.
// Le premier est l'accord de tonique.
export function accordsDeLaGamme(g: Gamme): Accord[] {
  if (g.type === 'blues') return [0, 5, 7].map((d) => ({ fondamentale: (g.tonique + d) % 12, type: '7' as const }));
  const s = GAMMES[g.type].notes;
  return s.flatMap((degre, i) => {
    const intervalles = [0, 2, 4, 6].map((k) => (s[(i + k) % 7] - degre + 12) % 12);
    const type = (Object.keys(ACCORDS) as TypeAccord[]).find((t) => ACCORDS[t].notes.every((n, j) => n === intervalles[j]));
    return type ? [{ fondamentale: (g.tonique + degre) % 12, type }] : [];
  });
}

export class Harmonie {
  gamme: Gamme | null = null; // gamme validée
  mesures: Mesure[] = []; // dernières mesures, la plus récente à la fin
  private poids = zeros();
  private fins = zeros();
  private derniereHeure = -1;
  private notePrecedente: number | null = null;
  private tempsJoue = 0; // ne s'efface pas : les respirations entre les phrases ne retardent pas la gamme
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
      courante.accord = this.accordDe(courante.poids, this.mesures.at(-2)?.accord ?? null, TOUS_LES_ACCORDS);
    }

    this.tempsJoue += dt;
    if (this.tempsJoue < PREUVE_MIN) return;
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

  // Cerveau : l'accord que le groupe jouera à la mesure suivante, choisi parmi les accords de la gamme
  // d'après les notes de la mesure en cours (et un peu de la précédente, pour un jeu très aéré).
  // Sans indice clair : l'accord attendu (un retour II – V en fin de section), sinon la tonique.
  accordSuivant(actuel: Accord | null, attendu: Accord | null = null): Accord | null {
    if (!this.gamme) return null;
    const [avant, courante] = [this.mesures.at(-2), this.mesures.at(-1)];
    const poids = zeros().map((_, i) => (courante?.poids[i] ?? 0) + 0.25 * (avant?.poids[i] ?? 0));
    const candidats = accordsDeLaGamme(this.gamme);
    const parDefaut = attendu ?? candidats[0];
    const total = somme(poids);
    if (total < PREUVE_ACCORD) return parDefaut;
    // La préférence pour l'accord attendu passe par la marge : pas de bonus de tonique en plus.
    const note = (a: Accord) =>
      this.score(poids, total, a, actuel, false) +
      (actuel && (a.fondamentale - actuel.fondamentale + 12) % 12 === 5 ? QUINTE : 0);
    const meilleur = candidats.reduce((m, a) => (note(a) > note(m) ? a : m));
    return note(meilleur) - note(parDefaut) < MARGE_CHANGEMENT ? parDefaut : meilleur;
  }

  private accordDe(poids: number[], precedent: Accord | null, candidats: Accord[]): Accord | null {
    const total = somme(poids);
    if (total < PREUVE_ACCORD) return precedent;
    let meilleur: Accord | null = null;
    let max = -Infinity;
    for (const a of candidats) {
      const score = this.score(poids, total, a, precedent);
      if (score > max) [max, meilleur] = [score, a];
    }
    return meilleur;
  }

  // Un accord explique les notes jouées : ses notes comptent (tierce et septième, qui le caractérisent,
  // un peu plus), ses tensions pèsent un peu, les autres notes pénalisent.
  // Bonus : accord de la gamme, accord de tonique, même accord qu'avant.
  private score(poids: number[], total: number, a: Accord, precedent: Accord | null, bonusTonique = true) {
    const def = ACCORDS[a.type];
    const notes = def.notes.map((n) => (a.fondamentale + n) % 12);
    const dedans = somme(notes.map((n) => poids[n]));
    const tensions = somme(def.tensions.map((n) => poids[(a.fondamentale + n) % 12]));
    const caracteristiques = somme(def.notes.filter((n) => ![0, 6, 7].includes(n)).map((n) => poids[(a.fondamentale + n) % 12]));
    const brut = dedans + 0.3 * poids[a.fondamentale] + 0.3 * caracteristiques - 0.2 * tensions - 0.8 * (total - dedans - tensions);
    let score = brut / total + def.priorite;
    const gamme = this.gamme && notesDeLaGamme(this.gamme);
    if (gamme && notes.every((n) => gamme.includes(n))) score += 0.15;
    if (bonusTonique && this.gamme && a.fondamentale === this.gamme.tonique) score += 0.1;
    if (memeAccord(precedent, a)) score += 0.05;
    return score;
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

// Une note dans un accord : note de l'accord, tension admise, ou note étrangère.
export function placeDansAccord(note: number, accord: Accord): 'accord' | 'tension' | 'dehors' {
  const i = (note - accord.fondamentale + 120) % 12;
  const def = ACCORDS[accord.type];
  return def.notes.includes(i) ? 'accord' : def.tensions.includes(i) ? 'tension' : 'dehors';
}

// Gamme type de chaque accord, quand la tonalité ne dit rien de mieux.
const GAMMES_PAR_ACCORD: Record<TypeAccord, number[]> = {
  maj7: [0, 2, 4, 5, 7, 9, 11],
  '6': [0, 2, 4, 5, 7, 9, 11],
  '7': [0, 2, 4, 5, 7, 9, 10],
  m7: [0, 2, 3, 5, 7, 9, 10],
  m6: [0, 2, 3, 5, 7, 9, 10],
  'm(maj7)': [0, 2, 3, 5, 7, 9, 11],
  'm7♭5': [0, 1, 3, 5, 6, 8, 10],
  dim7: [0, 2, 3, 5, 6, 8, 9, 11],
  '7sus4': [0, 2, 4, 5, 7, 9, 10],
};
const DOMINANTE_MINEURE = [0, 1, 4, 5, 7, 8, 10]; // Mi7 qui va vers La mineur : ♭9 et ♭13

// Gamme de l'accord, celle où la contrebasse marche et où le piano prend ses tensions.
// - Accord de la tonalité : les notes de la tonalité (Mi m7 en Do majeur : Mi phrygien).
// - Une seule note hors tonalité (La7 en Do majeur : le Do♯) : elle remplace sa voisine (Do).
// - Plus loin de la tonalité, ou en blues : la gamme type de l'accord ; une dominante qui va
//   vers un accord mineur de la tonalité prend ♭9 et ♭13.
export function gammeDeLAccord(accord: Accord, gamme: Gamme | null): number[] {
  const r = accord.fondamentale;
  const tons = ACCORDS[accord.type].notes.map((n) => (r + n) % 12);
  const type = (intervalles: number[]) => intervalles.map((n) => (r + n) % 12).sort((a, b) => a - b);
  if (!gamme || gamme.type === 'blues') return type(GAMMES_PAR_ACCORD[accord.type]);
  const notes = notesDeLaGamme(gamme);
  const dehors = tons.filter((t) => !notes.includes(t));
  if (dehors.length === 0) return [...notes].sort((a, b) => a - b);
  if (dehors.length === 1) {
    const t = dehors[0];
    // Une note « montée » (tierce, sixte, septième majeures, neuvième) remplace celle du dessous ; une note « baissée », celle du dessus.
    const monte = [2, 4, 9, 11].includes((t - r + 12) % 12);
    const voisine = (t + (monte ? 11 : 1)) % 12;
    return [...notes.filter((n) => n !== voisine || tons.includes(n)), t].sort((a, b) => a - b);
  }
  const resolution = accordsDeLaGamme(gamme).find((a) => a.fondamentale === (r + 5) % 12);
  if (accord.type === '7' && resolution && ['m7', 'm7♭5', 'm6'].includes(resolution.type)) return type(DOMINANTE_MINEURE);
  return type(GAMMES_PAR_ACCORD[accord.type]);
}

// Degré d'une note dans la gamme (1 = tonique).
export function degreDansGamme(note: number, gamme: Gamme) {
  return ['1', '♭2', '2', '♭3', '3', '4', '♯4', '5', '♭6', '6', '♭7', '7'][(note - gamme.tonique + 120) % 12];
}
