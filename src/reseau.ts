// Moteur de réseau de neurones : fait tourner dans l'appli les agents entraînés en Python (PyTorch).
// Un agent est un petit réseau récurrent (GRU) : à chaque temps, il reçoit ce qu'il entend, met à jour
// sa mémoire et dit ce qu'il joue. Le calcul tient en une ou deux millisecondes, sans bibliothèque.
// Fichiers : <nom>.json (architecture, réglages, fiche de l'agent) et <nom>.bin (poids, float32).
// Les calculs reprennent exactement ceux de PyTorch (torch.nn.GRU, torch.nn.Linear) ;
// entrainement/ écrit des exemples que reseau.test.ts compare au résultat de ce moteur.

export type Fiche = {
  nom: string;
  entrees: number;
  memoire: number; // taille de la mémoire de chaque étage du GRU
  etages: number;
  sorties: number;
  tenseurs: { nom: string; forme: number[] }[]; // dans l'ordre du fichier .bin
  [reglage: string]: unknown; // réglages propres à l'agent (voix, pas par temps…)
};

type Lineaire = { poids: Float32Array; biais: Float32Array; entrees: number; sorties: number };

// y = W x + b, W rangée ligne par ligne (forme [sorties, entrees]) comme dans PyTorch.
function appliquer(c: Lineaire, x: Float32Array, y: Float32Array, decalage = 0) {
  for (let i = 0; i < c.sorties; i++) {
    let s = c.biais[i];
    const ligne = i * c.entrees;
    for (let j = 0; j < c.entrees; j++) s += c.poids[ligne + j] * x[decalage + j];
    y[i] = s;
  }
}

const sigmoide = (v: number) => 1 / (1 + Math.exp(-v));

export class Reseau {
  readonly fiche: Fiche;
  private gru: { entree: Lineaire; memoire: Lineaire }[] = [];
  private tete: Lineaire;
  private etat: Float32Array[];
  private gi: Float32Array; // calculs intermédiaires, alloués une fois
  private gh: Float32Array;

  constructor(fiche: Fiche, poids: Float32Array) {
    this.fiche = fiche;
    const tenseurs = new Map<string, Float32Array>();
    let p = 0;
    for (const { nom, forme } of fiche.tenseurs) {
      const n = forme.reduce((a, b) => a * b, 1);
      tenseurs.set(nom, poids.subarray(p, p + n));
      p += n;
    }
    if (p !== poids.length) throw new Error(`${fiche.nom} : ${poids.length} poids pour ${p} attendus`);
    const t = (nom: string) => tenseurs.get(nom) ?? (() => { throw new Error(`${fiche.nom} : ${nom} manquant`); })();
    const H = fiche.memoire;
    for (let k = 0; k < fiche.etages; k++) {
      const entrees = k === 0 ? fiche.entrees : H;
      this.gru.push({
        entree: { poids: t(`gru.weight_ih_l${k}`), biais: t(`gru.bias_ih_l${k}`), entrees, sorties: 3 * H },
        memoire: { poids: t(`gru.weight_hh_l${k}`), biais: t(`gru.bias_hh_l${k}`), entrees: H, sorties: 3 * H },
      });
    }
    this.tete = { poids: t('tete.weight'), biais: t('tete.bias'), entrees: H, sorties: fiche.sorties };
    this.etat = Array.from({ length: fiche.etages }, () => new Float32Array(H));
    this.gi = new Float32Array(3 * H);
    this.gh = new Float32Array(3 * H);
  }

  static async charger(url: string) {
    const fiche: Fiche = await (await fetch(`${url}.json`)).json();
    const poids = new Float32Array(await (await fetch(`${url}.bin`)).arrayBuffer());
    return new Reseau(fiche, poids);
  }

  oublier() {
    this.etat.forEach((h) => h.fill(0));
  }

  // Un pas de temps : x (entrees valeurs) → sorties brutes (avant sigmoïde ou autre).
  pas(x: Float32Array): Float32Array {
    const H = this.fiche.memoire;
    let entree = x;
    for (let k = 0; k < this.gru.length; k++) {
      const h = this.etat[k];
      appliquer(this.gru[k].entree, entree, this.gi);
      appliquer(this.gru[k].memoire, h, this.gh);
      // Portes de PyTorch, dans l'ordre r (oubli), z (mise à jour), n (nouveau).
      for (let i = 0; i < H; i++) {
        const r = sigmoide(this.gi[i] + this.gh[i]);
        const z = sigmoide(this.gi[H + i] + this.gh[H + i]);
        const n = Math.tanh(this.gi[2 * H + i] + r * this.gh[2 * H + i]);
        h[i] = (1 - z) * n + z * h[i];
      }
      entree = h;
    }
    const y = new Float32Array(this.fiche.sorties);
    appliquer(this.tete, entree, y);
    return y;
  }
}

export { sigmoide };
