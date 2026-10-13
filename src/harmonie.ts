// Harmonie du sax : la gamme en cours (tonique + mode) et l'accord de chaque mesure.
// Tout est en son réel, en classes de hauteur (0 = Do … 11 = Si) ; l'affichage transpose pour l'alto.
//
// Gamme : histogramme des notes pondéré par leur durée, qui s'efface avec le temps.
// - l'ensemble des notes jouées désigne la gamme (c'est ce qui fixe l'armure) ;
// - la tonique est la note sur laquelle on insiste : notes longues, quinte, fins de phrase.
// Accord : pour chaque mesure, l'accord qui explique le mieux les notes jouées, d'après ce qu'ont joué
// de vrais solistes sur chaque accord (modele.ts), en tenant compte de la tonalité et de l'accord d'avant.
// Sans indice clair, l'accord précédent est conservé.
import { dansLaTonalite, enchainement, vraisemblanceNote, type Place } from './modele.ts';

export type TypeGamme =
  | 'majeur' | 'mineur' | 'dorien' | 'mixolydien' | 'blues'
  | 'mineur harmonique' | 'mineur mélodique' | 'lydien' | 'phrygien' | 'locrien';
export type Gamme = { tonique: number; type: TypeGamme };
export type TypeAccord = keyof typeof ACCORDS;
export type Accord = { fondamentale: number; type: TypeAccord };
// poids : secondes de chaque note ; parPlace : la même chose en temps, selon que la note est attaquée
// entre deux temps [0], sur un temps faible [1] ou sur un temps fort [2].
// candidats : les deux accords les plus probables de la mesure, avec leur certitude (0 à 1).
export type Mesure = {
  numero: number; debut: number; poids: number[]; parPlace: number[][]; accord: Accord | null;
  candidats: { accord: Accord; certitude: number }[];
};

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
const PREUVE_ACCORD = 0.3; // temps de notes dans la mesure pour proposer un nouvel accord
const MESURES_GARDEES = 16; // assez pour relire une section entière en mode Seul

const BONUS_ATTENDU = 2.5; // poids (en log) d'un retour II – V attendu en fin de section
// Poids des notes du sax face aux habitudes apprises : au-dessus de 1, le groupe suit plus franchement
// ce que tu joues (sur les solos de la base, 1 colle le mieux aux grilles écrites ; mais en jam, c'est toi qui mènes).
const CONFIANCE_SAX = 2;
// Bonus (en log) quand le sax fait entendre presque toutes les notes de l'accord dans la mesure en cours (un arpège) :
// la fondamentale, la tierce et la septième pèsent le plus. Réglé sur les solos de la base (outils/apprendre.mjs).
const FORME = 3;
// Changement au milieu de la mesure : il faut entendre sa fondamentale, sa tierce et une autre de ses notes
// et une avance nette sur l'accord que joue le groupe (sur de vrais solos : moins d'une mesure sur cent à tort).
const FORME_MILIEU = 0.6;
const MARGE_MILIEU = 2.5;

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
  private placeAttaque: Place = 0; // où la note en cours a été attaquée…
  private mesureAttaque: Mesure | null = null; // … et dans quelle mesure
  private dureeNote = 0; // temps déjà comptés pour la note en cours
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
    const attaque = note !== null && note !== this.notePrecedente;
    this.notePrecedente = note;

    // Passage à la mesure suivante : l'accord de celle qui se termine est figé.
    while (this.aVenir.length && this.aVenir[0].debut - ANTICIPATION <= heure) {
      const { numero, debut } = this.aVenir.shift()!;
      const accord = this.mesures.at(-1)?.accord ?? null;
      this.mesures = [...this.mesures, { numero, debut, poids: zeros(), parPlace: [zeros(), zeros(), zeros()], accord, candidats: [] }].slice(-MESURES_GARDEES);
    }
    if (note === null) return;

    const pc = note % 12;
    this.poids[pc] += dt;
    // Comme dans la base apprise, une note compte entière dans la mesure (et à la place) où elle est
    // attaquée, deux temps au plus : une note tenue au-delà de la barre ne déborde pas sur la mesure suivante.
    const duTemps = dureeMesure / 4;
    if (attaque) {
      this.mesureAttaque = this.mesures.at(-1) ?? null;
      this.dureeNote = 0;
      if (this.mesureAttaque) {
        const position = Math.max(0, (heure - this.mesureAttaque.debut) / duTemps);
        const temps = Math.floor(position);
        this.placeAttaque = position - temps >= 0.15 ? 0 : temps % 2 === 0 ? 2 : 1;
      }
    }
    const m = this.mesureAttaque;
    if (m && this.dureeNote < 2) {
      this.dureeNote += dt / duTemps;
      m.poids[pc] += dt;
      m.parPlace[this.placeAttaque][pc] += dt / duTemps;
      const k = this.mesures.indexOf(m);
      if (k >= 0) m.accord = this.accordDe(m, this.mesures[k - 1]?.accord ?? null);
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

  // Cerveau du mode Jam : l'accord que le groupe jouera à la mesure suivante. Trois indices s'additionnent :
  // ce que le sax joue en ce moment, ce qui suit d'habitude l'accord en cours, et la tonalité.
  // attendu : un retour II – V en fin de section, préféré quand le sax ne dit rien de plus fort.
  accordSuivant(actuel: Accord | null, attendu: Accord | null = null): Accord | null {
    if (!this.gamme) return null;
    const [avant, courante] = [this.mesures.at(-2), this.mesures.at(-1)];
    const parPlace = [0, 1, 2].map((p) => zeros().map((_, i) => (courante?.parPlace[p][i] ?? 0) + 0.25 * (avant?.parPlace[p][i] ?? 0)));
    const indice = somme(parPlace.flat()) >= PREUVE_ACCORD;
    const note = (a: Accord) =>
      (indice ? CONFIANCE_SAX * this.ecoute(parPlace, a) + FORME * forme(courante?.parPlace ?? parPlace, a) : 0) +
      dansLaTonalite(a, this.gamme!) +
      (actuel ? enchainement(actuel, a) : 0) +
      (memeAccord(attendu, a) ? BONUS_ATTENDU : 0);
    return TOUS_LES_ACCORDS.reduce((m, a) => (note(a) > note(m) ? a : m));
  }

  // Réflexe du mode Jam, sur le 3e temps : si le sax dessine nettement un autre accord depuis le début
  // de la mesure (un arpège), le groupe le rejoint tout de suite au lieu d'attendre la mesure suivante.
  accordEnCours(actuel: Accord | null): Accord | null {
    const courante = this.mesures.at(-1);
    if (!this.gamme || !courante || somme(courante.parPlace.flat()) < 2 * PREUVE_ACCORD) return null;
    const note = (a: Accord) => CONFIANCE_SAX * this.ecoute(courante.parPlace, a) + FORME * forme(courante.parPlace, a) + dansLaTonalite(a, this.gamme!);
    const meilleur = TOUS_LES_ACCORDS.reduce((m, a) => (note(a) > note(m) ? a : m));
    const net = forme(courante.parPlace, meilleur) >= FORME_MILIEU && (!actuel || note(meilleur) - note(actuel) >= MARGE_MILIEU);
    return net && !memeAccord(meilleur, actuel) ? meilleur : null;
  }

  // Accord d'une mesure jouée (l'analyse affichée « toi : … »). Les notes sont des logarithmes de
  // probabilités : ramenées à une somme de 1, elles disent la certitude de chaque accord.
  private accordDe(m: Mesure, precedent: Accord | null): Accord | null {
    if (somme(m.parPlace.flat()) < PREUVE_ACCORD) return precedent;
    const notes = TOUS_LES_ACCORDS.map((a) => ({
      accord: a,
      note:
        CONFIANCE_SAX * this.ecoute(m.parPlace, a) +
        FORME * forme(m.parPlace, a) +
        (this.gamme ? dansLaTonalite(a, this.gamme) : 0) +
        (precedent ? enchainement(precedent, a) : 0),
    })).sort((a, b) => b.note - a.note);
    const total = somme(notes.map((n) => Math.exp(n.note - notes[0].note)));
    m.candidats = notes.slice(0, 2).map((n) => ({ accord: n.accord, certitude: Math.exp(n.note - notes[0].note) / total }));
    return notes[0].accord;
  }

  // Part des notes jouées ces dernières secondes qui sont dans la gamme reconnue (0 à 1).
  couverture() {
    const total = somme(this.poids);
    return this.gamme && total ? somme(notesDeLaGamme(this.gamme).map((pc) => this.poids[pc])) / total : 0;
  }

  // Probabilité (en log) que l'accord explique ces notes, d'après ce que jouent de vrais solistes sur chaque accord.
  private ecoute(parPlace: number[][], a: Accord) {
    let s = 0;
    parPlace.forEach((poids, place) => {
      for (let pc = 0; pc < 12; pc++) if (poids[pc]) s += poids[pc] * vraisemblanceNote(pc, a, place as Place);
    });
    return s;
  }
}

// Part de l'accord que l'on entend dans la mesure (0 à 1) : chaque note de l'accord jouée au moins
// un quart de temps compte, la fondamentale et la tierce un peu plus.
export function forme(parPlace: number[][], a: Accord) {
  let entendu = 0;
  let total = 0;
  ACCORDS[a.type].notes.forEach((n, k) => {
    const importance = k < 2 ? 1.5 : 1; // fondamentale et tierce
    total += importance;
    const pc = (a.fondamentale + n) % 12;
    if (parPlace.reduce((s, p) => s + p[pc], 0) >= 0.25) entendu += importance;
  });
  return Math.max(0, entendu / total - 0.5) * 2; // rien en dessous de la moitié de l'accord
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
