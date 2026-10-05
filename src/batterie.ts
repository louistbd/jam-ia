// Agent batteur : swing à la ride, charleston au pied sur 2 et 4, trois niveaux d'intensité.
// Il écoute le sax : petites notes de caisse claire dans ses silences plutôt que par-dessus,
// réponse caisse claire + grosse caisse quand une phrase se termine, relance en triolets
// à la fin des sections et cymbale crash sur le 1 qui suit.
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

    // Ride : « ding, ding-ga, ding, ding-ga », accent sur 2 et 4.
    this.jouer('ride', heure, niveau * (deuxOuQuatre ? 1 : 0.8));
    if (deuxOuQuatre) {
      this.jouer('ride', croche, niveau * 0.55);
      this.jouer('charleston', heure, 0.5 + 0.15 * j.niveau);
    }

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
    // Petites notes de caisse claire sur le contretemps : moins quand le sax joue, plus dans ses silences.
    if (Math.random() < [0, 0.05, 0.15, 0.3][j.niveau] * (j.saxActif ? 0.6 : 1.6)) {
      this.jouer('caisseClaire', croche, j.niveau === 3 ? 0.3 : 0.2);
    }
  }

  // v de 0 à 1 : choisit la couche de nuance, puis une prise au hasard (pour ne pas sonner « machine »).
  private jouer(instrument: Instrument, t: number, v: number) {
    const couches = this.sons[instrument];
    const prises = couches[Math.min(couches.length - 1, Math.floor(v * couches.length))];
    const source = this.ctx.createBufferSource();
    source.buffer = prises[Math.floor(Math.random() * prises.length)];
    const gain = this.ctx.createGain();
    gain.gain.value = 0.4 + 0.6 * v;
    source.connect(gain).connect(this.sortie);
    source.start(t);
  }
}
