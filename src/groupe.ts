// Le groupe : réunit les musiciens et fait le lien entre l'écoute du sax, la conduite (jam ou grille)
// et ce que chacun joue.
// - Réflexe, à chaque temps : l'intensité du sax règle le jeu de chacun ; on repère s'il joue
//   ou s'il vient de finir une phrase.
// - Conduite, à chaque mesure : l'accord à jouer (choisi d'après le sax, ou lu dans la grille).
import { Batterie, type Intensite } from './batterie';
import { Batteur, type Coup } from './batteur';
import { Cerveau } from './cerveau';
import type { Grille } from './grilles';
import { troncon, type Conduite } from './conduite';
import { Contrebasse } from './contrebasse';
import type { Ecoute } from './ecoute';
import { gammeDeLAccord } from './harmonie';
import type { Journal } from './journal';
import { Piano } from './piano';
import { creerSalle } from './salle';

// Équilibre de départ, mesuré : à volume égal, la ride sonne à peu près aussi fort que la contrebasse,
// le piano un peu en dessous (les enregistrements de batterie sont beaucoup plus bas que les autres).
const EQUILIBRE = { batterie: 2.5, contrebasse: 0.1, piano: 0.23 };
type Instrument = keyof typeof EQUILIBRE;
const SILENCE_DE_PHRASE = 0.35; // s sans note : le sax ne joue plus

export class Groupe {
  conduite: Conduite;
  intensiteBatterie: Intensite | 'auto' = 'auto';
  batteurAppris = true; // le batteur-agent ; sinon l'ancien batteur à règles, gardé en secours
  readonly batteur: Batteur | null; // null si son réseau n'a pas pu être chargé
  journal: Journal | null = null; // chaque temps y est noté : ce que le sax jouait, ce que le groupe a fait
  // Le cerveau (modèle de Stanford sur la carte graphique) : quand il est branché, c'est lui qui écrit
  // ce que jouent les trois musiciens ; debutGrille : la mesure (de la session) où commence la grille.
  private cerveau: Cerveau | null = null;
  private debutGrille = 0;
  private niveauAuto: Intensite = 1;
  private intensite = 0; // intensité du sax, lissée : elle monte vite et redescend lentement
  private mesuresCalmes = 4; // mesures de suite au niveau 1 : à partir de 4, la basse passe en two-feel
  private tempsJoues = 0; // temps consécutifs où le sax a joué
  private ctx: AudioContext;
  private ecoute: Ecoute;
  private batterie: Batterie;
  private contrebasse: Contrebasse;
  private piano: Piano;
  private volumes: Record<Instrument, GainNode>;

  private constructor(
    ctx: AudioContext,
    ecoute: Ecoute,
    conduite: Conduite,
    musiciens: [Batterie, Batteur | null, Contrebasse, Piano],
    volumes: Record<Instrument, GainNode>,
  ) {
    this.ctx = ctx;
    this.ecoute = ecoute;
    this.conduite = conduite;
    [this.batterie, this.batteur, this.contrebasse, this.piano] = musiciens;
    this.volumes = volumes;
  }

  static async creer(ctx: AudioContext, sortie: AudioNode, ecoute: Ecoute, conduite: Conduite) {
    const volumes = { batterie: ctx.createGain(), contrebasse: ctx.createGain(), piano: ctx.createGain() };
    // Placement d'un trio vu du public : batterie un peu à gauche, contrebasse au milieu, piano à droite.
    const salle = creerSalle(ctx, sortie);
    salle.placer(volumes.batterie, -0.25, 0.6);
    salle.placer(volumes.contrebasse, 0, 0.35);
    salle.placer(volumes.piano, 0.35, 0.7);
    const musiciens = await Promise.all([
      Batterie.creer(ctx, volumes.batterie),
      Batteur.creer(ctx, volumes.batterie).catch((e) => {
        console.error('Batteur-agent indisponible, ancien batteur à la place :', e);
        return null;
      }),
      Contrebasse.creer(ctx, volumes.contrebasse),
      Piano.creer(ctx, volumes.piano),
    ]);
    return new Groupe(ctx, ecoute, conduite, musiciens, volumes);
  }

  // Branche le cerveau sur une grille ; rend false s'il ne répond pas (lancer.bat le démarre).
  async brancherCerveau(grille: Grille, tempo: number, debutGrille: number) {
    if (!this.batteur) return false;
    try {
      this.cerveau = await Cerveau.creer(this.ctx, this.volumes, this.batteur, grille, tempo, this.ecoute.notesJouees);
      this.debutGrille = debutGrille;
      return true;
    } catch (e) {
      console.error('Cerveau indisponible, le groupe joue avec ses règles :', e);
      return false;
    }
  }

  // v : de 0 à 1, comme le curseur.
  reglerVolume(instrument: Instrument, v: number) {
    this.volumes[instrument].gain.setTargetAtTime(v * EQUILIBRE[instrument], this.ctx.currentTime, 0.02);
  }

  // Appelée par l'horloge pour chaque temps, un peu avant qu'il sonne.
  jouerTemps(n: number, heure: number, duree: number) {
    const mesure = Math.floor(n / 4) + 1;
    // Le groupe suit vite une montée du sax, mais ne retombe pas à chaque respiration.
    const brute = this.ecoute.intensite;
    this.intensite += (brute - this.intensite) * (brute > this.intensite ? 0.5 : 0.08);
    const c = this.conduite;
    c.preparer(n, heure);
    // Une ballade (un standard joué en ballade) reste douce et en deux temps, quel que soit l'élan du sax.
    const ballade = c.jeu(mesure) === 'ballade';
    const intensite = ballade ? Math.min(this.intensite, 0.3) : this.intensite;

    // Réflexe : le sax joue-t-il, vient-il de finir une phrase (au moins trois temps de jeu) ?
    const saxActif = this.ctx.currentTime - this.ecoute.derniereActivite < SILENCE_DE_PHRASE;
    const finDePhrase = !saxActif && this.tempsJoues >= 3;
    this.tempsJoues = saxActif ? this.tempsJoues + 1 : 0;
    const niveau = this.intensiteBatterie === 'auto' ? this.niveau(intensite) : this.intensiteBatterie;
    // Walking dès que ça monte ; retour au two-feel après quatre mesures calmes.
    if (n % 4 === 0) this.mesuresCalmes = niveau === 1 ? this.mesuresCalmes + 1 : 0;

    const decompte = c.decompte(mesure);
    if (this.cerveau && !decompte) {
      this.cerveau.intensite = intensite;
      this.cerveau.jouerTemps(mesure - this.debutGrille, n % 4, heure);
      this.journal?.temps({ n, heure: Math.round(heure * 1000) / 1000, cerveau: true, sax: { intensite: brute, note: this.ecoute.note } });
      return;
    }
    const finDeSection = c.finDeSection(mesure);
    const placeDansSection = c.placeDansSection(mesure);
    const agent = this.batteurAppris ? this.batteur : null;
    let coups: Coup[] = [];
    if (agent) {
      coups = agent.jouerTemps(n, heure, duree, {
        decompte, niveau: this.intensiteBatterie, intensite, saxActif, finDePhrase, finDeSection, placeDansSection, bpm: 60 / duree,
      });
    } else {
      this.batterie.jouerTemps(n, heure, duree, { niveau, decompte, finDeSection, saxActif, finDePhrase });
    }

    const accord = c.accordAu(n);
    const arrondi = (v: number) => Math.round(v * 1000) / 1000;
    this.journal?.temps({
      n, heure: arrondi(heure), bpm: arrondi(60 / duree), decompte, place: placeDansSection, finDeSection,
      sax: { intensite: arrondi(brute), lissee: arrondi(intensite), actif: saxActif, finDePhrase, note: this.ecoute.note },
      accord: accord && [accord.fondamentale, accord.type],
      batteur: agent
        ? {
            intention: n % 4 === 0 ? { ...agent.intention, energie: arrondi(agent.intention.energie), densite: arrondi(agent.intention.densite) } : undefined,
            coups: coups.map((k) => [k.voix, k.pas, arrondi(k.nuance)]),
          }
        : 'classique',
      reglage: this.intensiteBatterie,
    });
    if (decompte || !accord) return;
    const { contrebasse, piano } = c.jouent(mesure);
    const accordAu = (k: number) => c.accordAu(k);
    if (contrebasse) {
      this.contrebasse.jouerTemps({
        temps: n % 4, heure, duree, accord, intensite,
        troncon: troncon(n, accordAu),
        gamme: gammeDeLAccord(accord, c.gammeAu(n)),
        deuxTemps: ballade || this.mesuresCalmes >= 4,
        relance: niveau === 3,
      });
    }
    if (piano) {
      this.piano.jouerTemps({
        n, heure, duree, accordAu, intensite, saxActif,
        gammeAu: (k) => gammeDeLAccord(c.accordAu(k) ?? accord, c.gammeAu(k)),
      });
    }
  }

  // Intensité du sax (0 à 1) → niveau du groupe, avec un écart entre montée et descente
  // pour ne pas osciller autour d'un seuil.
  private niveau(i: number): Intensite {
    const n = this.niveauAuto;
    if (n < 3 && i > [0, 0.35, 0.65][n]) this.niveauAuto = (n + 1) as Intensite;
    else if (n > 1 && i < [0, 0, 0.2, 0.5][n]) this.niveauAuto = (n - 1) as Intensite;
    return this.niveauAuto;
  }
}
