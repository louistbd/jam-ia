// Conduite du groupe : qui décide des accords, et quand. Les musiciens lui demandent
// l'accord de n'importe quel temps de la session (n = 0, 1, 2… ; quatre temps par mesure).
// - Jam : le groupe suit le sax. Sur le 4e temps, le cerveau choisit l'accord de la mesure suivante.
// - Grille : le groupe joue une grille en boucle, après une mesure de décompte.
import { accordDansGrille, type Grille } from './grilles.ts';
import { accordsDeLaGamme, memeAccord, type Accord, type Gamme, type Harmonie } from './harmonie.ts';

const MESURES_AVANT_PIANO = 2;
const mesureDu = (n: number) => Math.floor(n / 4) + 1; // mesures numérotées à partir de 1

export interface Conduite {
  accordAu(n: number): Accord | null; // accord qui sonne au temps n, s'il est déjà décidé
  gammeAu(n: number): Gamme | null;
  preparer(n: number, heure: number): void; // appelée à chaque temps, avant les musiciens
  jouent(mesure: number): { contrebasse: boolean; piano: boolean };
  decompte(mesure: number): boolean;
  finDeSection(mesure: number): boolean; // la mesure suivante ouvre une section : la batterie relance
  placeDansSection(mesure: number): number; // mesures depuis le début de la section (0 : la première)
  jeu(mesure: number): Grille['jeu'] | null; // ballade, swing… quand on joue un standard
}

export class ConduiteJam implements Conduite {
  accords = new Map<number, Accord>(); // accord joué par le groupe, par mesure
  milieux = new Map<number, Accord>(); // accord pris au 3e temps, quand le sax en a dessiné un autre
  entreeBasse: number | null = null; // mesure où la contrebasse est entrée
  harmonie: Harmonie;

  constructor(harmonie: Harmonie) {
    this.harmonie = harmonie;
  }

  accordAu(n: number) {
    const mesure = mesureDu(n);
    return (n % 4 >= 2 ? this.milieux.get(mesure) : undefined) ?? this.accords.get(mesure) ?? null;
  }

  gammeAu() {
    return this.harmonie.gamme;
  }

  // Une mesure de décompte, comme sur une grille : le groupe part avec toi.
  decompte(mesure: number) {
    return mesure < 2;
  }

  finDeSection(mesure: number) {
    return mesure % 8 === 0;
  }

  placeDansSection(mesure: number) {
    return (mesure - 1) % 8;
  }

  jeu() {
    return null;
  }

  // La contrebasse entre dès que la gamme est reconnue, le piano deux mesures après.
  jouent(mesure: number) {
    const basse = this.entreeBasse !== null && mesure >= this.entreeBasse;
    return { contrebasse: basse, piano: basse && mesure >= this.entreeBasse! + MESURES_AVANT_PIANO };
  }

  preparer(n: number, heure: number) {
    const mesure = mesureDu(n);
    const h = this.harmonie;
    if (n % 4 === 0) {
      h.nouvelleMesure(mesure, heure);
      // Gamme changée depuis la décision : on décide à nouveau, pour rejoindre le sax dès ce temps 1.
      const prevu = this.accords.get(mesure) ?? null;
      if (h.gamme && !accordsDeLaGamme(h.gamme).some((a) => memeAccord(a, prevu))) {
        this.accords.set(mesure, h.accordSuivant(this.accords.get(mesure - 1) ?? null, this.attendu(mesure))!);
      }
      if (this.entreeBasse === null && h.gamme) this.entreeBasse = mesure;
    }
    // Sur le 3e temps, réflexe : un accord nettement dessiné par le sax est rejoint tout de suite.
    if (n % 4 === 2 && this.entreeBasse !== null) {
      const nouveau = h.accordEnCours(this.accordAu(n));
      if (nouveau) this.milieux.set(mesure, nouveau);
    }
    // Sur le 4e temps, le cerveau choisit l'accord de la mesure suivante : la basse peut y mener.
    if (n % 4 === 3 && h.gamme) {
      this.accords.set(mesure + 1, h.accordSuivant(this.accordAu(n), this.attendu(mesure + 1))!);
    }
  }

  // Dans les deux dernières mesures d'une section de 8, faute d'indice du sax, le groupe
  // ramène la tonique par un II – V, comme le ferait une vraie section rythmique.
  private attendu(mesure: number): Accord | null {
    const g = this.harmonie.gamme;
    if (!g || !['majeur', 'mineur', 'mineur harmonique', 'mineur mélodique'].includes(g.type)) return null;
    const place = (mesure - 1) % 8;
    if (place === 6) return { fondamentale: (g.tonique + 2) % 12, type: g.type === 'majeur' ? 'm7' : 'm7♭5' };
    if (place === 7) return { fondamentale: (g.tonique + 7) % 12, type: '7' };
    return null;
  }
}

export class ConduiteGrille implements Conduite {
  grille: Grille;
  debut = 2; // la mesure 1 est le décompte
  private suivante: { grille: Grille; debut: number } | null = null;

  constructor(grille: Grille) {
    this.grille = grille;
  }

  // Une nouvelle grille commence au début du tour suivant, sans couper la musique.
  changer(grille: Grille, mesureCourante: number) {
    if (mesureCourante < this.debut) {
      this.grille = grille;
      return;
    }
    const tour = Math.floor((mesureCourante - this.debut) / this.grille.mesures.length);
    this.suivante = { grille, debut: this.debut + (tour + 1) * this.grille.mesures.length };
  }

  // Grille, mesure dans la grille (à partir de 0) et tour, pour une mesure de la session ; null pendant le décompte.
  position(mesure: number) {
    const { grille, debut } = this.suivante && mesure >= this.suivante.debut ? this.suivante : this;
    const rel = mesure - debut;
    if (rel < 0) return null;
    return { grille, mesure: rel % grille.mesures.length, tour: Math.floor(rel / grille.mesures.length) + 1 };
  }

  accordAu(n: number) {
    const p = this.position(mesureDu(n));
    return p ? accordDansGrille(p.grille, p.mesure, n % 4) : null;
  }

  gammeAu(n: number) {
    return (this.position(mesureDu(n))?.grille ?? this.grille).gamme;
  }

  preparer(n: number) {
    if (this.suivante && mesureDu(n) >= this.suivante.debut) {
      ({ grille: this.grille, debut: this.debut } = this.suivante);
      this.suivante = null;
    }
  }

  decompte(mesure: number) {
    return mesure < this.debut;
  }

  finDeSection(mesure: number) {
    const p = this.position(mesure);
    return p !== null && p.grille.sections.includes((p.mesure + 1) % p.grille.mesures.length);
  }

  placeDansSection(mesure: number) {
    const p = this.position(mesure);
    return p ? p.mesure - Math.max(0, ...p.grille.sections.filter((s) => s <= p.mesure)) : 0;
  }

  jeu(mesure: number) {
    return (this.position(mesure)?.grille ?? this.grille).jeu ?? null;
  }

  jouent(mesure: number) {
    const joue = !this.decompte(mesure);
    return { contrebasse: joue, piano: joue };
  }
}

// Tronçon d'accord autour du temps n : il commence à une barre de mesure ou à un changement d'accord.
// pos : place du temps dans le tronçon ; reste : temps avant le prochain ; cible : l'accord qui suit ;
// suite : l'accord continuait déjà avant ce tronçon (accord tenu sur plusieurs mesures).
export function troncon(n: number, accordAu: (k: number) => Accord | null) {
  const debutMesure = n - (n % 4);
  const coupe = accordAu(debutMesure + 2) !== null && !memeAccord(accordAu(debutMesure), accordAu(debutMesure + 2));
  const debut = coupe && n % 4 >= 2 ? debutMesure + 2 : debutMesure;
  const fin = coupe && n % 4 < 2 ? debutMesure + 2 : debutMesure + 4;
  return { pos: n - debut, reste: fin - n, cible: accordAu(fin), suite: memeAccord(accordAu(debut - 1), accordAu(n)) };
}
