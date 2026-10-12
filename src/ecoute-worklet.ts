// Tourne sur le fil audio : toutes les 256 échantillons (~5 ms), mesure le volume et la hauteur
// de l'instrument (méthode YIN) et les envoie à la page. La fenêtre d'analyse dure 2,5 périodes de
// la note la plus grave de l'instrument (~19 ms pour un alto) : la note est connue en moins de 50 ms.
// Pour les instruments graves (baryton, trombone…), le son est analysé à demi-fréquence :
// quatre fois moins de calcul pour une fenêtre aussi longue.

declare const sampleRate: number;
declare const currentTime: number;
declare function registerProcessor(nom: string, classe: unknown): void;
declare class AudioWorkletProcessor {
  readonly port: MessagePort;
}

const SAUT = 256;
const SEUIL_YIN = 0.15;

class Ecoute extends AudioWorkletProcessor {
  private pas = 1; // 2 : on garde un échantillon sur deux (moyenne de la paire)
  private taux = sampleRate;
  private tauMin = 0;
  private tauMax = 0;
  private tampon = new Float32Array(0);
  private diff = new Float32Array(0);
  private brut = new Float32Array(SAUT); // derniers échantillons, pour le volume
  private depuisDernier = 0;

  constructor() {
    super();
    this.regler(130, 900); // sax alto, jusqu'au réglage de la page
    this.port.onmessage = (e: MessageEvent<{ grave: number; aigu: number }>) => this.regler(e.data.grave, e.data.aigu);
  }

  // Tessiture de l'instrument, en Hz (son réel).
  private regler(grave: number, aigu: number) {
    this.pas = grave < 120 ? 2 : 1;
    this.taux = sampleRate / this.pas;
    this.tauMin = Math.floor(this.taux / aigu);
    this.tauMax = Math.ceil(this.taux / grave);
    this.tampon = new Float32Array(Math.ceil(2.5 * this.tauMax));
    this.diff = new Float32Array(this.tauMax + 2);
  }

  process(inputs: Float32Array[][]) {
    const entree = inputs[0]?.[0];
    if (!entree) return true;
    const n = entree.length;
    this.brut.copyWithin(0, n);
    this.brut.set(entree, SAUT - n);
    const m = n / this.pas;
    this.tampon.copyWithin(0, m);
    for (let i = 0; i < m; i++) {
      let s = 0;
      for (let k = 0; k < this.pas; k++) s += entree[i * this.pas + k];
      this.tampon[this.tampon.length - m + i] = s / this.pas;
    }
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
    for (let i = 0; i < SAUT; i++) somme += this.brut[i] ** 2;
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
    if (meilleur < 1 || d[meilleur] > 0.35) return [0, 0];
    // Affinage entre deux échantillons (interpolation parabolique).
    const a = d[meilleur - 1], b = d[meilleur], c = d[meilleur + 1];
    const courbure = a - 2 * b + c;
    return [this.taux / (meilleur + (courbure > 0 ? (a - c) / (2 * courbure) : 0)), 1 - b];
  }
}

registerProcessor('ecoute', Ecoute);

export {};
