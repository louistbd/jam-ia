// Échantillonneur : joue n'importe quelle note à partir de quelques notes enregistrées,
// en transposant l'enregistrement le plus proche (deux demi-tons au plus).
// Contrebasse : VSCO 2 Community Edition ; piano : Steinway B de la VCSL (Versilian Studios, CC0).

const cache = new Map<string, Promise<AudioBuffer>>();

export function charger(ctx: BaseAudioContext, url: string) {
  if (!cache.has(url)) cache.set(url, fetch(url).then((r) => r.arrayBuffer()).then((b) => ctx.decodeAudioData(b)));
  return cache.get(url)!;
}

type Son = { midi: number; prises: AudioBuffer[] };

export class Echantillonneur {
  private ctx: BaseAudioContext;
  private sons: Son[];

  private constructor(ctx: BaseAudioContext, sons: Son[]) {
    this.ctx = ctx;
    this.sons = sons;
  }

  // Fichiers <dossier>/<midi><prise>.wav, par exemple contrebasse/40a.wav et contrebasse/40b.wav.
  static async creer(ctx: BaseAudioContext, dossier: string, notes: number[], prises = ['']) {
    const sons = await Promise.all(
      notes.map(async (midi) => ({
        midi,
        prises: await Promise.all(prises.map((p) => charger(ctx, `${dossier}/${midi}${p}.wav`))),
      })),
    );
    return new Echantillonneur(ctx, sons);
  }

  // Joue une note à l'heure t pendant `duree` secondes, puis l'étouffe en douceur. v : volume (0 à 1).
  jouer(midi: number, t: number, duree: number, v: number, sortie: AudioNode) {
    const son = this.sons.reduce((a, b) => (Math.abs(b.midi - midi) < Math.abs(a.midi - midi) ? b : a));
    const source = this.ctx.createBufferSource();
    source.buffer = son.prises[Math.floor(Math.random() * son.prises.length)];
    source.playbackRate.value = 2 ** ((midi - son.midi) / 12);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(v, t);
    gain.gain.setTargetAtTime(0, t + duree, 0.04);
    source.connect(gain).connect(sortie);
    source.start(t);
    source.stop(t + duree + 0.3);
  }
}
