// Agent batteur : swing à la ride, charleston au pied sur 2 et 4,
// trois niveaux d'intensité. Sons : batterie jazz enregistrée « Virtuosity Drums »
// (Versilian Studios, licence CC0), micros d'ambiance.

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
  grosseCaisse: [['oh_kick_snoff_vl1_rr1', 'oh_kick_snoff_vl1_rr2'], ['oh_kick_snoff_vl4_rr1']],
  caisseClaire: [
    ['oh_snare_center_vl3', 'oh_snare_center_vl6'],
    ['oh_snare_center_vl24', 'oh_snare_center_vl30'],
  ],
};
type Instrument = keyof typeof ECHANTILLONS;
type Sons = Record<Instrument, AudioBuffer[][]>;

let chargement: Promise<Sons> | null = null;

// Charge les sons une seule fois (environ 7 Mo).
function chargerSons(ctx: AudioContext): Promise<Sons> {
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

export class Batterie {
  intensite: Intensite = 2;
  private ctx: AudioContext;
  private sortie: AudioNode;
  private sons: Sons;

  private constructor(ctx: AudioContext, sortie: AudioNode, sons: Sons) {
    this.ctx = ctx;
    this.sortie = sortie;
    this.sons = sons;
  }

  static async creer(ctx: AudioContext, sortie: AudioNode) {
    return new Batterie(ctx, sortie, await chargerSons(ctx));
  }

  jouerTemps(numeroTemps: number, heure: number, duree: number) {
    const croche = heure + ratioSwing(60 / duree) * duree;
    const tempsDansMesure = numeroTemps % 4;
    const deuxOuQuatre = tempsDansMesure === 1 || tempsDansMesure === 3;
    const niveau = [0, 0.6, 0.8, 1][this.intensite];

    // Ride : « ding, ding-ga, ding, ding-ga », accent sur 2 et 4.
    this.jouer('ride', heure, niveau * (deuxOuQuatre ? 1 : 0.8));
    if (deuxOuQuatre) {
      this.jouer('ride', croche, niveau * 0.55);
      this.jouer('charleston', heure, 0.5 + 0.15 * this.intensite);
    }

    // Grosse caisse effleurée sur les quatre temps (intensité 2 et 3).
    if (this.intensite >= 2) this.jouer('grosseCaisse', heure, this.intensite === 2 ? 0.25 : 0.35);

    // Petites notes de caisse claire sur le contretemps, au hasard.
    if (Math.random() < [0, 0, 0.15, 0.3][this.intensite]) {
      this.jouer('caisseClaire', croche, this.intensite === 2 ? 0.25 : 0.45);
    }

    // Intensité 3 : relance appuyée à la fin de chaque groupe de 4 mesures.
    if (this.intensite === 3 && numeroTemps % 16 === 15) {
      this.jouer('caisseClaire', croche, 0.8);
      this.jouer('grosseCaisse', croche, 0.7);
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
