// Agent contrebassiste.
// - Walking (une note par temps) : fondamentale au début de chaque accord, puis notes de l'accord ou
//   de sa gamme en gardant une direction, et sur le dernier temps une note d'approche qui mène à
//   l'accord suivant. La taille des pas et le choix des approches suivent ce que jouent de vrais
//   contrebassistes (modele.ts) : demi-ton dessus ou dessous, quinte, ton au-dessus…
// - Two-feel (blanches sur 1 et 3) quand la musique est calme, comme le font les bassistes de jazz.
// - Quand ça chauffe, une note fantôme sur le « et » du dernier temps relance la mesure suivante.
import { ratioSwing } from './batterie.ts';
import { Echantillonneur } from './echantillons.ts';
import { ACCORDS, type Accord } from './harmonie.ts';
import { approcheDeBasse, pasDeBasse } from './modele.ts';

const GRAVE = 28; // Mi1, la corde à vide la plus grave
const AIGU = 50; // Ré3 : au-delà, la basse marcherait sur le piano
export const ENREGISTREES = [28, 30, 31, 34, 36, 38, 40, 42, 44, 45, 49, 52, 56];

export type Troncon = { pos: number; reste: number; cible: Accord | null; suite: boolean };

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

  // gamme : notes de la gamme de l'accord. approcheDans : temps avant le changement où l'on prépare
  // l'accord suivant (1 en walking, 2 en two-feel).
  prochaine(accord: Accord, t: Troncon, gamme: number[], approcheDans = 1, hasard = Math.random) {
    const d = this.derniere;
    let note: number;
    if (d === null || t.pos === 0) {
      // Nouvel accord : sa fondamentale. Accord qui continue sur une nouvelle mesure : parfois sa tierce ou sa quinte.
      const tons = ACCORDS[accord.type].notes;
      const decalage = t.suite && hasard() < 0.35 ? tons[hasard() < 0.5 ? 1 : 2] : 0;
      note = proche(accord.fondamentale + decalage, d ?? 40);
    } else if (t.reste === approcheDans && t.cible) note = this.approche(d, t.cible, gamme, hasard);
    else note = this.pas(d, t.pos, accord, gamme, hasard);
    if (d !== null && note !== d) this.direction = Math.sign(note - d);
    // Près des bords de la tessiture, on repart dans l'autre sens.
    if (note > AIGU - 4) this.direction = -1;
    if (note < GRAVE + 4) this.direction = 1;
    this.derniere = note;
    return note;
  }

  // Une note de l'accord ou de sa gamme, une quarte au plus : la taille du pas suit les vrais
  // contrebassistes, les notes de l'accord sont préférées sur les temps forts, la direction est gardée.
  private pas(d: number, pos: number, accord: Accord, gamme: number[], hasard: () => number) {
    const accordPcs = ACCORDS[accord.type].notes.map((n) => (accord.fondamentale + n) % 12);
    const candidats: [number, number][] = [];
    for (let m = Math.max(GRAVE, d - 5); m <= Math.min(AIGU, d + 5); m++) {
      const dansAccord = accordPcs.includes(m % 12);
      if (m === d || (!dansAccord && !gamme.includes(m % 12))) continue;
      let poids = Math.exp(pasDeBasse(m - d));
      if (dansAccord) poids *= pos % 2 === 0 ? 2.5 : 1.5;
      if (Math.sign(m - d) === this.direction) poids *= 1.6;
      candidats.push([m, poids]);
    }
    return tirer(candidats, hasard) ?? d;
  }

  // Note d'approche : choisie comme le font les contrebassistes (demi-ton dessus ou dessous, quinte,
  // ton au-dessus…), sans grand saut depuis la note d'avant.
  private approche(d: number, cible: Accord, gamme: number[], hasard: () => number) {
    const but = proche(cible.fondamentale, d);
    const candidats: [number, number][] = [];
    for (let m = Math.max(GRAVE, but - 7); m <= Math.min(AIGU, but + 7); m++) {
      if (m === d || m === but || Math.abs(m - d) > 7) continue;
      const voisine = Math.abs(m - but) <= 2; // les notes voisines restent dans la gamme ou chromatiques
      if (!voisine && !gamme.includes(m % 12)) continue;
      candidats.push([m, Math.exp(approcheDeBasse(m - but) + 0.5 * pasDeBasse(m - d))]);
    }
    return tirer(candidats, hasard) ?? (but + 1 <= AIGU ? but + 1 : but - 1);
  }
}

export type JeuDeBasse = {
  temps: number; // 0 à 3 dans la mesure
  heure: number;
  duree: number; // d'un temps, en secondes
  accord: Accord;
  troncon: Troncon;
  gamme: number[];
  intensite: number;
  deuxTemps: boolean; // two-feel
  relance: boolean; // notes fantômes permises
};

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

  // La fin du morceau : la fondamentale dans le grave, laissée sonner.
  finir(accord: Accord, t: number) {
    this.sons.jouer(proche(accord.fondamentale, 33), t, 4, 0.85, this.sortie);
  }

  jouerTemps(j: JeuDeBasse) {
    if (j.deuxTemps && j.troncon.pos % 2 === 1) return; // two-feel : rien sur 2 et 4
    const note = this.ligne.prochaine(j.accord, j.troncon, j.gamme, j.deuxTemps ? 2 : 1);
    const v = (0.45 + 0.5 * j.intensite) * (j.temps % 2 ? 1 : 0.92);
    const croche = ratioSwing(60 / j.duree) * j.duree;
    const fantome = j.relance && !j.deuxTemps && j.troncon.reste === 1 && Math.random() < 0.3;
    // Notes liées : chacune sonne jusqu'à la suivante.
    const longueur = j.deuxTemps ? Math.min(2, j.troncon.reste) * j.duree : fantome ? croche : j.duree;
    // Comme les bassistes de jazz, un poil devant le temps : ça pousse le groupe.
    const heure = j.heure - 0.008 + 0.004 * (Math.random() - 0.5);
    this.sons.jouer(note, heure, longueur * 0.95, v, this.sortie);
    if (fantome) this.sons.jouer(note, heure + croche, (j.duree - croche) * 0.9, v * 0.45, this.sortie);
  }
}
