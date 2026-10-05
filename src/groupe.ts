// Le groupe : réunit les musiciens et fait le lien entre l'écoute du sax et ce qu'ils jouent.
// - Réflexe, à chaque temps : l'intensité du sax règle le jeu de chacun.
// - Cerveau, à chaque mesure : choisit l'accord de la mesure suivante et fait entrer les musiciens.
// La contrebasse entre dès que la gamme est stable, le piano deux mesures après.
import { Batterie, type Intensite } from './batterie';
import { Contrebasse } from './contrebasse';
import type { Ecoute } from './ecoute';
import { accordsDeLaGamme, memeAccord, type Accord } from './harmonie';
import { Piano } from './piano';

const MESURES_AVANT_PIANO = 2;
// Équilibre de départ, mesuré : à volume égal, la ride sonne à peu près aussi fort que la contrebasse,
// le piano un peu en dessous (les enregistrements de batterie sont beaucoup plus bas que les autres).
const EQUILIBRE = { batterie: 2.5, contrebasse: 0.1, piano: 0.23 };
type Instrument = keyof typeof EQUILIBRE;

export class Groupe {
  accords = new Map<number, Accord>(); // accord joué par le groupe, par numéro de mesure
  entreeBasse: number | null = null; // mesure où la contrebasse est entrée
  intensiteBatterie: Intensite | 'auto' = 'auto';
  private niveauAuto: Intensite = 1;

  private constructor(
    private ecoute: Ecoute,
    private batterie: Batterie,
    private contrebasse: Contrebasse,
    private piano: Piano,
    private volumes: Record<Instrument, GainNode>,
  ) {}

  static async creer(ctx: AudioContext, sortie: AudioNode, ecoute: Ecoute) {
    const volumes = { batterie: ctx.createGain(), contrebasse: ctx.createGain(), piano: ctx.createGain() };
    Object.values(volumes).forEach((v) => v.connect(sortie));
    const [batterie, contrebasse, piano] = await Promise.all([
      Batterie.creer(ctx, volumes.batterie),
      Contrebasse.creer(ctx, volumes.contrebasse),
      Piano.creer(ctx, volumes.piano),
    ]);
    return new Groupe(ecoute, batterie, contrebasse, piano, volumes);
  }

  // v : de 0 à 1, comme le curseur.
  reglerVolume(instrument: Instrument, v: number) {
    const gain = this.volumes[instrument].gain;
    gain.setTargetAtTime(v * EQUILIBRE[instrument], this.volumes[instrument].context.currentTime, 0.02);
  }

  // Qui joue à cette mesure.
  jouent(mesure: number) {
    const basse = this.entreeBasse !== null && mesure >= this.entreeBasse;
    return { contrebasse: basse, piano: basse && mesure >= this.entreeBasse! + MESURES_AVANT_PIANO };
  }

  // Appelée par l'horloge pour chaque temps, un peu avant qu'il sonne.
  jouerTemps(n: number, heure: number, duree: number) {
    const mesure = Math.floor(n / 4) + 1;
    const temps = n % 4;
    const { harmonie, intensite } = this.ecoute;

    this.batterie.intensite = this.intensiteBatterie === 'auto' ? this.niveau(intensite) : this.intensiteBatterie;

    if (temps === 0) {
      harmonie.nouvelleMesure(mesure, heure);
      // Gamme changée depuis la décision : on décide à nouveau, pour rejoindre le sax dès ce temps 1.
      const prevu = this.accords.get(mesure) ?? null;
      if (harmonie.gamme && !accordsDeLaGamme(harmonie.gamme).some((a) => memeAccord(a, prevu))) {
        this.accords.set(mesure, harmonie.accordSuivant(this.accords.get(mesure - 1) ?? null)!);
      }
      if (this.entreeBasse === null && harmonie.gamme) this.entreeBasse = mesure;
    }
    // Sur le 4e temps, le cerveau choisit l'accord de la mesure suivante : la basse peut y mener.
    if (temps === 3 && harmonie.gamme) {
      this.accords.set(mesure + 1, harmonie.accordSuivant(this.accords.get(mesure) ?? null)!);
    }

    this.batterie.jouerTemps(n, heure, duree);
    const accord = this.accords.get(mesure);
    if (!accord || !harmonie.gamme) return;
    const suivant = this.accords.get(mesure + 1) ?? null;
    const { contrebasse, piano } = this.jouent(mesure);
    if (contrebasse) this.contrebasse.jouerTemps(temps, heure, duree, accord, suivant, harmonie.gamme, intensite);
    if (piano) this.piano.jouerTemps(temps, heure, duree, accord, suivant, harmonie.gamme, intensite);
  }

  // Intensité du sax (0 à 1) → niveau de batterie, avec un écart entre montée et descente
  // pour ne pas osciller autour d'un seuil.
  private niveau(i: number): Intensite {
    const n = this.niveauAuto;
    if (n < 3 && i > [0, 0.35, 0.65][n]) this.niveauAuto = (n + 1) as Intensite;
    else if (n > 1 && i < [0, 0, 0.25, 0.55][n]) this.niveauAuto = (n - 1) as Intensite;
    return this.niveauAuto;
  }
}
