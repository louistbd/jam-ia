// Agent batteur : swing à la ride, charleston au pied sur 2 et 4, trois niveaux d'intensité.
// Il écoute le sax : à chaque mesure, une figure de comping (caisse claire, grosse caisse) choisie
// selon l'intensité, plus discrète quand le sax joue, plus active dans ses silences ; réponse
// quand une phrase se termine, relance en triolets à la fin des sections et crash sur le 1 qui suit.
// Comme un vrai batteur, il n'est jamais exactement sur la grille : quelques millisecondes et
// un peu de nuance changent à chaque coup.
// Sons : batterie jazz enregistrée « Virtuosity Drums » (Versilian Studios, licence CC0).

export type Intensite = 1 | 2 | 3;

// Place de la croche « et » dans le temps : proche du triolet (0,67) à 80 bpm, plus droite (0,59) à 160 bpm.
export const ratioSwing = (bpm: number) => Math.min(0.68, Math.max(0.56, 0.67 - ((bpm - 80) / 80) * 0.08));

// Par instrument : couches de nuance (de piano à forte), chacune avec plusieurs prises.
const ECHANTILLONS = {
  ride: [
    ['oh_ride_ride_vl1_rr1', 'oh_ride_ride_vl1_rr2'],
    ['oh_ride_ride_vl2_rr1', 'oh_ride_ride_vl2_rr2'],
    ['oh_ride_ride_vl3_rr1', 'oh_ride_ride_vl3_rr2'],
  ],
  charleston: [['oh_hh_pedal_vl2_rr1', 'oh_hh_pedal_vl2_rr2']],
  grosseCaisse: [['oh_kick_snoff_vl1_rr1', 'oh_kick_snoff_vl1_rr2'], ['oh_kick_snoff_vl2_rr1', 'oh_kick_snoff_vl3_rr1'], ['oh_kick_snoff_vl4_rr1']],
  caisseClaire: [
    ['oh_snare_center_vl3', 'oh_snare_center_vl6'],
    ['oh_snare_center_vl12', 'oh_snare_center_vl18'],
    ['oh_snare_center_vl24', 'oh_snare_center_vl30'],
  ],
  crash: [['oh_crash_crash_vl1_rr1'], ['oh_crash_crash_vl2_rr1'], ['oh_crash_crash_vl3_rr1']],
  baguettes: [['oh_snare_crossstick_vl10'], ['oh_snare_crossstick_vl14']], // coup de cercle, pour le décompte
};
type Instrument = keyof typeof ECHANTILLONS;
type Sons = Record<Instrument, AudioBuffer[][]>;

let chargement: Promise<Sons> | null = null;

// Charge les sons une seule fois (environ 12 Mo).
function chargerSons(ctx: BaseAudioContext): Promise<Sons> {
  const charger = async (nom: string) =>
    ctx.decodeAudioData(await (await fetch(`batterie/${nom}.flac`)).arrayBuffer());
  chargement ??= (async () => {
    const sons = {} as Sons;
    for (const [instrument, couches] of Object.entries(ECHANTILLONS)) {
      sons[instrument as Instrument] = await Promise.all(couches.map((prises) => Promise.all(prises.map(charger))));
    }
    return sons;
  })();
  return chargement;
}

// Figures de comping d'une mesure : [place en temps, instrument, nuance]. Une décimale ,33 est le milieu
// du triolet, ,67 le « et » swingué. Classées de la plus discrète à la plus active.
type Coup = [number, 'caisseClaire' | 'grosseCaisse', number];
export const FIGURES: Coup[][] = [
  [],
  [[1.67, 'caisseClaire', 0.2]],
  [[3.67, 'caisseClaire', 0.25]],
  [[1.67, 'caisseClaire', 0.2], [3.67, 'caisseClaire', 0.25]],
  [[2.67, 'grosseCaisse', 0.4]],
  [[0.67, 'caisseClaire', 0.2], [2.67, 'caisseClaire', 0.3]],
  [[1.67, 'caisseClaire', 0.3], [3.67, 'grosseCaisse', 0.45]],
  [[1.33, 'caisseClaire', 0.2], [1.67, 'caisseClaire', 0.3], [3.67, 'caisseClaire', 0.35]],
  [[0.67, 'grosseCaisse', 0.4], [1.67, 'caisseClaire', 0.35], [2.67, 'caisseClaire', 0.3], [3.67, 'grosseCaisse', 0.5]],
  [[1.67, 'caisseClaire', 0.4], [2, 'grosseCaisse', 0.45], [3.33, 'caisseClaire', 0.3], [3.67, 'caisseClaire', 0.45]],
];

// Figure de la mesure : plus active quand c'est intense, plus discrète quand le sax joue ; jamais deux fois la même.
export function choisirFigure(niveau: Intensite, saxActif: boolean, precedente: number, hasard = Math.random) {
  const [min, max] = [[0, 0], [0, 3], [1, 6], [4, 9]][niveau];
  const decalage = saxActif ? -2 : 1;
  const borne = (i: number) => Math.max(0, Math.min(FIGURES.length - 1, i));
  let i = borne(Math.round(min + hasard() * (max - min)) + decalage);
  if (i === precedente && i > 0) i = i === FIGURES.length - 1 ? i - 1 : i + (hasard() < 0.5 ? -1 : 1);
  return i;
}

export type JeuDeBatterie = {
  niveau: Intensite;
  decompte: boolean; // mesure de décompte avant la grille : « 1, 2, 3, 4 » en coups de cercle
  finDeSection: boolean; // la mesure suivante ouvre une section
  saxActif: boolean;
  finDePhrase: boolean; // le sax vient de se taire après une phrase
};

export class Batterie {
  private ctx: BaseAudioContext;
  private sortie: AudioNode;
  private sons: Sons;
  private crashAuProchainTemps = false;
  private figure = 0;

  private constructor(ctx: BaseAudioContext, sortie: AudioNode, sons: Sons) {
    this.ctx = ctx;
    this.sortie = sortie;
    this.sons = sons;
  }

  static async creer(ctx: BaseAudioContext, sortie: AudioNode) {
    return new Batterie(ctx, sortie, await chargerSons(ctx));
  }

  jouerTemps(n: number, heure: number, duree: number, j: JeuDeBatterie) {
    const temps = n % 4;
    if (j.decompte) {
      this.jouer('baguettes', heure, temps === 0 ? 0.9 : 0.4);
      return;
    }
    const croche = heure + ratioSwing(60 / duree) * duree;
    const deuxOuQuatre = temps === 1 || temps === 3;
    const niveau = [0, 0.6, 0.8, 1][j.niveau];

    if (this.crashAuProchainTemps) {
      this.jouer('crash', heure, 0.2 + 0.12 * j.niveau);
      this.jouer('grosseCaisse', heure, 0.5 + 0.1 * j.niveau);
      this.crashAuProchainTemps = false;
    }

    // Ride : « ding, ding-ga, ding, ding-ga », accent sur 2 et 4. De temps en temps, comme un vrai
    // batteur : un « ga » oublié quand c'est calme, un « ga » en plus sur 1 ou 3 quand ça chauffe.
    this.jouer('ride', heure, niveau * (deuxOuQuatre ? 1 : 0.8));
    const ga = deuxOuQuatre ? !(j.niveau === 1 && Math.random() < 0.1) : j.niveau === 3 && Math.random() < 0.15;
    if (ga) this.jouer('ride', croche, niveau * 0.55);
    if (deuxOuQuatre) this.jouer('charleston', heure, 0.5 + 0.15 * j.niveau);

    // Grosse caisse effleurée sur les quatre temps (intensité 2 et 3).
    if (j.niveau >= 2) this.jouer('grosseCaisse', heure, j.niveau === 2 ? 0.2 : 0.3);

    // Relance de fin de section : triolet de caisse claire sur le dernier temps, crash sur le 1 qui suit.
    if (temps === 3 && j.finDeSection && (j.niveau >= 2 || Math.random() < 0.4)) {
      [0, 1 / 3, 2 / 3].forEach((f, k) => this.jouer('caisseClaire', heure + f * duree, 0.4 + 0.12 * k + 0.05 * j.niveau));
      this.jouer('grosseCaisse', heure + (2 / 3) * duree, 0.5);
      this.crashAuProchainTemps = true;
      return;
    }
    // Le sax termine une phrase : caisse claire et grosse caisse ensemble sur le « et », pour lui répondre.
    if (j.finDePhrase && Math.random() < [0, 0.35, 0.6, 0.75][j.niveau]) {
      this.jouer('caisseClaire', croche, 0.45 + 0.1 * j.niveau);
      this.jouer('grosseCaisse', croche, 0.5);
      if (j.niveau === 3 && Math.random() < 0.4) this.crashAuProchainTemps = true;
      return;
    }
    // Comping : la figure choisie au début de la mesure, coup par coup.
    if (temps === 0) this.figure = choisirFigure(j.niveau, j.saxActif, this.figure);
    const ratio = ratioSwing(60 / duree);
    for (const [place, instrument, v] of FIGURES[this.figure]) {
      if (Math.floor(place) !== temps) continue;
      const fraction = place % 1 > 0.5 ? ratio : place % 1 > 0.2 ? ratio / 2 : 0;
      this.jouer(instrument, heure + fraction * duree, v + 0.05 * (j.niveau - 2));
    }
  }

  // La fin du morceau : cymbale et grosse caisse ensemble, sur l'accord final.
  finir(t: number) {
    this.jouer('crash', t, 0.6);
    this.jouer('grosseCaisse', t, 0.6);
  }

  // v de 0 à 1 : choisit la couche de nuance, puis une prise au hasard (pour ne pas sonner « machine »).
  // Chaque coup bouge de quelques millisecondes et d'un peu de nuance, comme sous de vraies baguettes.
  private jouer(instrument: Instrument, t: number, v: number) {
    const humain = instrument === 'baguettes' ? 0 : 1;
    const nuance = Math.max(0, Math.min(1, v * (1 + humain * 0.12 * (Math.random() - 0.5))));
    const couches = this.sons[instrument];
    const prises = couches[Math.min(couches.length - 1, Math.floor(nuance * couches.length))];
    const source = this.ctx.createBufferSource();
    source.buffer = prises[Math.floor(Math.random() * prises.length)];
    const gain = this.ctx.createGain();
    gain.gain.value = 0.4 + 0.6 * nuance;
    t += humain * 0.006 * (Math.random() - 0.5);
    source.connect(gain).connect(this.sortie);
    source.start(t);
  }
}
