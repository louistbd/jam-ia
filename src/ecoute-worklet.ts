// Tourne sur le fil audio : toutes les 256 échantillons (~5 ms), mesure
// le volume et la hauteur du sax (méthode YIN) et les envoie à la page.
// Fenêtre d'analyse ~19 ms : la note est connue en bien moins de 50 ms.

declare const sampleRate: number;
declare const currentTime: number;
declare function registerProcessor(nom: string, classe: unknown): void;
declare class AudioWorkletProcessor {
  readonly port: MessagePort;
}

const SAUT = 256;
const FREQ_MIN = 130; // un peu sous le Ré♭ grave réel de l'alto (138 Hz)
const FREQ_MAX = 900; // un peu au-dessus du La♭ aigu réel (830 Hz)
const SEUIL_YIN = 0.15;

class Ecoute extends AudioWorkletProcessor {
  private tauMin = Math.floor(sampleRate / FREQ_MAX);
  private tauMax = Math.ceil(sampleRate / FREQ_MIN);
  private tampon = new Float32Array(Math.ceil(2.5 * this.tauMax));
  private diff = new Float32Array(this.tauMax + 2);
  private depuisDernier = 0;

  process(inputs: Float32Array[][]) {
    const entree = inputs[0]?.[0];
    if (!entree) return true;
    const n = entree.length;
    this.tampon.copyWithin(0, n);
    this.tampon.set(entree, this.tampon.length - n);
    this.depuisDernier += n;
    if (this.depuisDernier >= SAUT) {
      this.depuisDernier = 0;
      const [frequence, clarte] = this.hauteur();
      this.port.postMessage({ heure: currentTime, rms: this.rms(), frequence, clarte });
    }
    return true;
  }

  private rms() {
    let somme = 0;
    for (let i = this.tampon.length - SAUT; i < this.tampon.length; i++) somme += this.tampon[i] ** 2;
    return Math.sqrt(somme / SAUT);
  }

  // Renvoie [fréquence en Hz, clarté de 0 à 1], ou [0, 0] s'il n'y a pas de note.
  private hauteur(): [number, number] {
    const x = this.tampon;
    const d = this.diff;
    const largeur = x.length - this.tauMax;
    let cumul = 0;
    d[0] = 1;
    for (let tau = 1; tau <= this.tauMax; tau++) {
      let somme = 0;
      for (let j = 0; j < largeur; j++) {
        const ecart = x[j] - x[j + tau];
        somme += ecart * ecart;
      }
      cumul += somme;
      d[tau] = cumul > 0 ? (somme * tau) / cumul : 1;
    }
    // Premier creux sous le seuil ; sinon, le creux le plus profond s'il est net (sons faibles).
    let meilleur = -1;
    for (let tau = this.tauMin; tau < this.tauMax; tau++) {
      if (d[tau] < SEUIL_YIN) {
        while (tau + 1 < this.tauMax && d[tau + 1] < d[tau]) tau++;
        meilleur = tau;
        break;
      }
      if (meilleur < 0 || d[tau] < d[meilleur]) meilleur = tau;
    }
    if (meilleur < 0 || d[meilleur] > 0.35) return [0, 0];
    // Affinage entre deux échantillons (interpolation parabolique).
    const a = d[meilleur - 1], b = d[meilleur], c = d[meilleur + 1];
    const courbure = a - 2 * b + c;
    return [sampleRate / (meilleur + (courbure > 0 ? (a - c) / (2 * courbure) : 0)), 1 - b];
  }
}

registerProcessor('ecoute', Ecoute);

export {};
