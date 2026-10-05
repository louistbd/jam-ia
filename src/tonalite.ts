// Tonalité du sax : centre tonal et couleur (majeur, mineur, blues).
// Histogramme des 12 notes, pondéré par la durée jouée et qui s'efface avec le temps
// (les notes longues et récentes comptent plus), comparé à des profils de gammes.
// Tout est en son réel ; seul l'affichage transpose pour l'alto.

export type Couleur = 'majeur' | 'mineur' | 'blues';
export type Cle = { tonique: number; couleur: Couleur }; // tonique : 0 = Do, 1 = Ré♭…

const OUBLI = 3; // s : une note jouée il y a 3 s pèse 2,7 fois moins (~8 s de mémoire)
const PREUVE_MIN = 1.5; // s de notes avant d'annoncer une première tonalité
const SEUIL_VALIDATION = 0.6; // ≈ avoir mené pendant une mesure (l'avance s'use au rythme d'une mesure)

const PROFILS: Record<Couleur, number[]> = {
  // Krumhansl-Kessler, de la tonique à la septième majeure.
  majeur: [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88],
  mineur: [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17],
  // Gamme blues (1 ♭3 4 ♭5 5 ♭7), avec la tierce et la sixte majeures de passage.
  blues: [6, 1.5, 2.5, 5, 3, 4, 3.5, 5, 1.5, 2.5, 4.5, 1.5],
};

export class Tonalite {
  cle: Cle | null = null; // tonalité validée
  private poids = new Array<number>(12).fill(0);
  private derniereHeure = -1;
  private avance = new Map<string, number>(); // temps passé en tête, récent, par tonalité

  // Appelée à chaque analyse (~5 ms) avec la note en cours (MIDI réel) ou null.
  ajouter(note: number | null, heure: number, dureeMesure: number) {
    const dt = this.derniereHeure < 0 ? 0 : Math.min(0.1, heure - this.derniereHeure);
    this.derniereHeure = heure;
    const effacement = Math.exp(-dt / OUBLI);
    for (let i = 0; i < 12; i++) this.poids[i] *= effacement;
    if (note === null) return;
    this.poids[note % 12] += dt;
    if (this.poids.reduce((a, b) => a + b) < PREUVE_MIN) return;

    // Une tonalité n'est validée qu'après avoir mené l'essentiel d'une mesure
    // (un bref passage d'une autre tonalité en tête retarde sans tout remettre à zéro).
    const meilleure = this.meilleureCle();
    const cle = `${meilleure.tonique}-${meilleure.couleur}`;
    const usure = Math.exp(-dt / dureeMesure);
    for (const [k, v] of this.avance) this.avance.set(k, v * usure);
    const avance = (this.avance.get(cle) ?? 0) + dt;
    this.avance.set(cle, avance);
    if (!memeCle(meilleure, this.cle) && avance >= (this.cle ? SEUIL_VALIDATION : 0.25) * dureeMesure) {
      this.cle = meilleure;
    }
  }

  private meilleureCle(): Cle {
    let meilleure: Cle = { tonique: 0, couleur: 'majeur' };
    let max = -Infinity;
    for (const couleur of Object.keys(PROFILS) as Couleur[]) {
      for (let tonique = 0; tonique < 12; tonique++) {
        const r = correlation(this.poids, PROFILS[couleur], tonique);
        if (r > max) [max, meilleure] = [r, { tonique, couleur }];
      }
    }
    return meilleure;
  }
}

function memeCle(a: Cle | null, b: Cle | null) {
  return a !== null && b !== null && a.tonique === b.tonique && a.couleur === b.couleur;
}

// Corrélation de Pearson entre l'histogramme et le profil posé sur la tonique.
function correlation(poids: number[], profil: number[], tonique: number) {
  const n = 12;
  const mx = poids.reduce((a, b) => a + b) / n;
  const my = profil.reduce((a, b) => a + b) / n;
  let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < n; i++) {
    const x = poids[(tonique + i) % n] - mx;
    const y = profil[i] - my;
    sxy += x * y;
    sxx += x * x;
    syy += y * y;
  }
  return sxx > 0 ? sxy / Math.sqrt(sxx * syy) : 0;
}
