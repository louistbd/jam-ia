// Agent batteur : swing à la ride, charleston au pied sur 2 et 4,
// trois niveaux d'intensité. Sons synthétisés (pas d'échantillons pour l'instant).

export type Intensite = 1 | 2 | 3;

export class Batterie {
  intensite: Intensite = 2;
  private bruitBlanc: AudioBuffer;

  constructor(
    private ctx: AudioContext,
    private sortie: AudioNode,
  ) {
    this.bruitBlanc = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const donnees = this.bruitBlanc.getChannelData(0);
    for (let i = 0; i < donnees.length; i++) donnees[i] = Math.random() * 2 - 1;
  }

  jouerTemps(numeroTemps: number, heure: number, duree: number) {
    const bpm = 60 / duree;
    // Croche swing : proche du triolet (0,67) à 80 bpm, plus droite (0,59) à 160 bpm.
    const swing = 0.67 - ((bpm - 80) / 80) * 0.08;
    const croche = heure + swing * duree;
    const tempsDansMesure = numeroTemps % 4;
    const deuxOuQuatre = tempsDansMesure === 1 || tempsDansMesure === 3;
    const niveau = [0, 0.6, 0.8, 1][this.intensite];

    // Ride : « ding, ding-ga, ding, ding-ga », accent sur 2 et 4.
    this.ride(heure, niveau * (deuxOuQuatre ? 1 : 0.8));
    if (deuxOuQuatre) {
      this.ride(croche, niveau * 0.55);
      this.charleston(heure, 0.5 + 0.15 * this.intensite);
    }

    // Grosse caisse effleurée sur les quatre temps (intensité 2 et 3).
    if (this.intensite >= 2) this.grosseCaisse(heure, this.intensite === 2 ? 0.25 : 0.35);

    // Petites notes de caisse claire sur le contretemps, au hasard.
    if (Math.random() < [0, 0, 0.15, 0.3][this.intensite]) {
      this.caisseClaire(croche, this.intensite === 2 ? 0.25 : 0.45);
    }

    // Intensité 3 : relance appuyée à la fin de chaque groupe de 4 mesures.
    if (this.intensite === 3 && numeroTemps % 16 === 15) {
      this.caisseClaire(croche, 0.8);
      this.grosseCaisse(croche, 0.7);
    }
  }

  private ride(t: number, v: number) {
    // Corps métallique : six ondes carrées non harmoniques, filtrées dans l'aigu.
    const passeBande = this.filtre('bandpass', 9000, 0.6);
    const passeHaut = this.filtre('highpass', 6000);
    passeBande.connect(passeHaut).connect(this.enveloppe(t, v * 0.12, 1.2));
    for (const f of [205.3, 304.4, 369.6, 522.7, 540, 800]) {
      const osc = this.ctx.createOscillator();
      osc.type = 'square';
      osc.frequency.value = f * 1.7;
      osc.connect(passeBande);
      osc.start(t);
      osc.stop(t + 1.2);
    }
    // Attaque de la baguette.
    this.bruit(t, 0.05, this.filtre('highpass', 3000), this.enveloppe(t, v * 0.25, 0.05));
  }

  private charleston(t: number, v: number) {
    this.bruit(t, 0.08, this.filtre('bandpass', 6000, 1.5), this.enveloppe(t, v * 0.5, 0.07));
  }

  private grosseCaisse(t: number, v: number) {
    const osc = this.ctx.createOscillator();
    osc.frequency.setValueAtTime(110, t);
    osc.frequency.exponentialRampToValueAtTime(50, t + 0.08);
    osc.connect(this.enveloppe(t, v * 0.9, 0.3));
    osc.start(t);
    osc.stop(t + 0.3);
  }

  private caisseClaire(t: number, v: number) {
    this.bruit(t, 0.18, this.filtre('bandpass', 2000, 0.7), this.enveloppe(t, v * 0.6, 0.18));
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.value = 185;
    osc.connect(this.enveloppe(t, v * 0.5, 0.1));
    osc.start(t);
    osc.stop(t + 0.1);
  }

  private bruit(t: number, duree: number, filtre: BiquadFilterNode, enveloppe: GainNode) {
    const source = this.ctx.createBufferSource();
    source.buffer = this.bruitBlanc;
    source.connect(filtre).connect(enveloppe);
    source.start(t, Math.random() * 1.5);
    source.stop(t + duree);
  }

  private filtre(type: BiquadFilterType, frequence: number, q = 0.7) {
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = frequence;
    f.Q.value = q;
    return f;
  }

  private enveloppe(t: number, pic: number, declin: number) {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(pic, t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, t + declin);
    g.connect(this.sortie);
    return g;
  }
}
