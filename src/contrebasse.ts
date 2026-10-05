// Agent contrebassiste : walking bass, une note par temps.
// 1er temps : fondamentale de l'accord. 2e et 3e : notes de l'accord ou de la gamme, par petits
// intervalles, en gardant une direction. 4e : note d'approche qui mène à l'accord suivant.
import { Echantillonneur } from './echantillons.ts';
import { ACCORDS, notesDeLaGamme, type Accord, type Gamme } from './harmonie.ts';

const GRAVE = 28; // Mi1, la corde à vide la plus grave
const AIGU = 50; // Ré3 : au-delà, la basse marcherait sur le piano
const ENREGISTREES = [28, 30, 31, 34, 36, 38, 40, 42, 44, 45, 49, 52, 56];

// Note de la classe `pc` la plus proche de `ref`, ramenée dans la tessiture.
function proche(pc: number, ref: number) {
  let m = ref + ((((pc - ref) % 12) + 18) % 12) - 6;
  while (m < GRAVE) m += 12;
  while (m > AIGU) m -= 12;
  return m;
}

// Tirage au sort pondéré parmi [note, poids].
function tirer(candidats: [number, number][], hasard: () => number) {
  let r = hasard() * candidats.reduce((s, [, p]) => s + p, 0);
  for (const [note, poids] of candidats) if ((r -= poids) < 0) return note;
  return candidats.at(-1)?.[0];
}

export class LigneDeBasse {
  derniere: number | null = null;
  private direction = 1;

  // temps : 0 à 3 dans la mesure. suivant : l'accord de la mesure suivante, s'il est déjà choisi.
  prochaine(temps: number, accord: Accord, suivant: Accord | null, gamme: Gamme, hasard = Math.random) {
    const d = this.derniere;
    const note =
      temps === 0 || d === null
        ? proche(accord.fondamentale, d ?? 40)
        : temps === 3 && suivant
          ? this.approche(d, suivant, gamme, hasard)
          : this.pas(d, temps, accord, gamme, hasard);
    if (d !== null && note !== d) this.direction = Math.sign(note - d);
    // Près des bords de la tessiture, on repart dans l'autre sens.
    if (note > AIGU - 4) this.direction = -1;
    if (note < GRAVE + 4) this.direction = 1;
    this.derniere = note;
    return note;
  }

  // 2e et 3e temps : une note proche (une quarte au plus), de l'accord de préférence sur le 3e (temps fort).
  private pas(d: number, temps: number, accord: Accord, gamme: Gamme, hasard: () => number) {
    const accordPcs = ACCORDS[accord.type].notes.map((n) => (accord.fondamentale + n) % 12);
    const gammePcs = notesDeLaGamme(gamme);
    const candidats: [number, number][] = [];
    for (let m = Math.max(GRAVE, d - 5); m <= Math.min(AIGU, d + 5); m++) {
      const dansAccord = accordPcs.includes(m % 12);
      if (m === d || (!dansAccord && !gammePcs.includes(m % 12))) continue;
      let poids = 1;
      if (dansAccord) poids += temps === 2 ? 3 : 1;
      if (Math.sign(m - d) === this.direction) poids += 3;
      if (Math.abs(m - d) <= 2) poids += 1;
      candidats.push([m, poids]);
    }
    return tirer(candidats, hasard) ?? d;
  }

  // 4e temps : demi-ton (de préférence du côté d'où l'on vient), degré voisin ou quinte de l'accord suivant.
  private approche(d: number, suivant: Accord, gamme: Gamme, hasard: () => number) {
    const cible = proche(suivant.fondamentale, d);
    const gammePcs = notesDeLaGamme(gamme);
    const candidats: [number, number][] = [];
    const ajouter = (m: number, poids: number) => {
      if (m >= GRAVE && m <= AIGU && m !== d && m !== cible && Math.abs(m - d) <= 7) candidats.push([m, poids]);
    };
    const cote = d < cible ? -1 : 1;
    ajouter(cible + cote, 5);
    ajouter(cible - cote, 2);
    for (const pas of [-2, -1, 1, 2]) if (gammePcs.includes((cible + pas + 12) % 12)) ajouter(cible + pas, 2);
    ajouter(cible + 7, 1);
    ajouter(cible - 5, 1);
    return tirer(candidats, hasard) ?? (cible + 1 <= AIGU ? cible + 1 : cible - 1);
  }
}

export class Contrebasse {
  private ligne = new LigneDeBasse();
  private sons: Echantillonneur;
  private sortie: AudioNode;

  private constructor(sons: Echantillonneur, sortie: AudioNode) {
    this.sons = sons;
    this.sortie = sortie;
  }

  static async creer(ctx: BaseAudioContext, sortie: AudioNode) {
    return new Contrebasse(await Echantillonneur.creer(ctx, 'contrebasse', ENREGISTREES, ['a', 'b']), sortie);
  }

  jouerTemps(temps: number, heure: number, duree: number, accord: Accord, suivant: Accord | null, gamme: Gamme, intensite: number) {
    const note = this.ligne.prochaine(temps, accord, suivant, gamme);
    // Notes liées : chacune sonne jusqu'à la suivante ; le 2 et le 4 à peine plus appuyés.
    const v = (0.45 + 0.5 * intensite) * (temps % 2 ? 1 : 0.92);
    this.sons.jouer(note, heure, duree * 0.95, v, this.sortie);
  }
}
