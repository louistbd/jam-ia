// Le groupe : réunit les musiciens et fait le lien entre l'écoute du sax, la conduite (jam ou grille)
// et ce que chacun joue.
// - Réflexe, à chaque temps : l'intensité du sax règle le jeu de chacun ; on repère s'il joue
//   ou s'il vient de finir une phrase.
// - Conduite, à chaque mesure : l'accord à jouer (choisi d'après le sax, ou lu dans la grille).
import { Batterie, type Intensite } from './batterie';
import { Batteur, type Coup } from './batteur';
import { Cerveau } from './cerveau';
import { troncon, type Conduite, type ConduiteGrille } from './conduite';
import { Contrebasse } from './contrebasse';
import type { Ecoute } from './ecoute';
import { ACCORDS, gammeDeLAccord, type Accord } from './harmonie';
import type { Journal } from './journal';
import { ENREGISTREES as NOTES_DE_PIANO, Piano } from './piano';
import { Repondeur, type Voix } from './reponse';
import { Echantillonneur } from './echantillons';
import { creerSalle } from './salle';

// Équilibre de départ, mesuré : à volume égal, la ride sonne à peu près aussi fort que la contrebasse,
// le piano un peu en dessous (les enregistrements de batterie sont beaucoup plus bas que les autres).
const EQUILIBRE = { batterie: 2.5, contrebasse: 0.1, piano: 0.23, trompette: 0.23 };
// Trompette (VSCO 2 CE, CC0), ramenée au niveau du piano : avec sourdine harmon, ou ouverte.
export const NOTES_DE_TROMPETTE = { harmon: [58, 60, 63, 68, 70, 74, 77, 81], ouverte: [53, 57, 60, 63, 67, 70, 74, 77, 81, 84] };
export type SonDeTrompette = keyof typeof NOTES_DE_TROMPETTE;
type Instrument = keyof typeof EQUILIBRE;
const SILENCE_DE_PHRASE = 0.35; // s sans note : le sax ne joue plus

export class Groupe {
  conduite: Conduite;
  intensiteBatterie: Intensite | 'auto' = 'auto';
  repondeur!: Repondeur; // le piano, puis la trompette, qui répondent à tes phrases
  // Le partage des solos, sur une grille, à partir du deuxième tour (le premier est à toi).
  // Au feeling : quand tu t'arrêtes au moins une mesure, le piano prend la parole ; tu reprends, il te la rend.
  partageDesSolos: 'feeling' | 'jamais' | 'echanges4' | 'echanges8' | 'chorus' = 'feeling';
  private grilleDesSolos: ConduiteGrille | null = null;
  private solosDecides = new Set<number>(); // au feeling : mesures (de la session) où le piano a pris la parole
  readonly batteur: Batteur | null; // le batteur-agent ; null si son réseau n'a pas pu être chargé (l'ancien batteur à règles joue)
  journal: Journal | null = null; // chaque temps y est noté : ce que le sax jouait, ce que le groupe a fait
  // Le cerveau (sur la carte graphique) : quand il est branché, il écrit la contrebasse et le piano ;
  // premierTemps : le temps (de la session) où commence la grille.
  private cerveau: Cerveau | null = null;
  private premierTemps = 0;
  private niveauAuto: Intensite = 1;
  private intensite = 0; // intensité du sax, lissée : elle monte vite et redescend lentement
  private mesuresCalmes = 4; // mesures de suite au niveau 1 : à partir de 4, la basse passe en two-feel
  private tempsJoues = 0; // temps consécutifs où le sax a joué
  private tempsMuets = 0; // temps consécutifs de silence du sax
  private saxAJoue = false;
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

  static async creer(ctx: AudioContext, sortie: AudioNode, ecoute: Ecoute, conduite: Conduite, trompette: SonDeTrompette = 'harmon') {
    const volumes = { batterie: ctx.createGain(), contrebasse: ctx.createGain(), piano: ctx.createGain(), trompette: ctx.createGain() };
    // Placement d'un trio vu du public : batterie un peu à gauche, contrebasse au milieu, piano à droite.
    const salle = creerSalle(ctx, sortie);
    salle.placer(volumes.batterie, -0.25, 0.6);
    salle.placer(volumes.contrebasse, 0, 0.35);
    salle.placer(volumes.piano, 0.35, 0.7);
    salle.placer(volumes.trompette, -0.45, 0.8); // la trompette devant, côté batterie
    const musiciens = await Promise.all([
      Batterie.creer(ctx, volumes.batterie),
      Batteur.creer(ctx, volumes.batterie).catch((e) => {
        console.error('Batteur-agent indisponible, ancien batteur à la place :', e);
        return null;
      }),
      Contrebasse.creer(ctx, volumes.contrebasse),
      Piano.creer(ctx, volumes.piano),
    ]);
    const groupe = new Groupe(ctx, ecoute, conduite, musiciens, volumes);
    // Les répondeurs : le piano toujours ; la trompette si ses sons sont là (public/trompette).
    const voix: Voix[] = [{ nom: 'piano', sons: await Echantillonneur.creer(ctx, 'piano', NOTES_DE_PIANO), sortie: volumes.piano,
      registre: [60, 91], idees: ['echo', 'contour', 'rythme', 'accords', 'espace'] }];
    try {
      voix.push({ nom: 'trompette', sons: await Echantillonneur.creer(ctx, `trompette/${trompette}`, NOTES_DE_TROMPETTE[trompette]),
        sortie: volumes.trompette, registre: [58, 81], idees: ['echo', 'contour', 'rythme', 'espace'] });
    } catch {
      console.info('Pas de sons de trompette : le piano répond seul.');
    }
    groupe.repondeur = new Repondeur(voix);
    return groupe;
  }

  // Branche le cerveau sur la grille (et sur celles qui la suivront) : il lit les accords dans la conduite.
  // Rend sa version ; 'v0' s'il n'a pas encore été entraîné, null s'il ne répond pas (lancer.bat le démarre).
  // Sans lui, la contrebasse et le piano jouent avec leurs règles.
  async brancherCerveau(conduite: ConduiteGrille, tempo: number) {
    const premiere = conduite.debut; // mesure de la session où commence la grille
    const accords = (k: number) => {
      const p = conduite.position(premiere + k);
      return p ? p.grille.mesures[p.mesure].map((a) => ACCORDS[a.type].notes.map((n) => (a.fondamentale + n) % 12)) : [];
    };
    try {
      this.cerveau = await Cerveau.creer(this.ctx, this.volumes, accords, tempo, this.ecoute.notesJouees);
      this.premierTemps = 4 * (premiere - 1);
      this.grilleDesSolos = conduite;
      if (this.cerveau) this.cerveau.soloAu = (k) => this.deciderSolo(premiere + k);
      return this.cerveau?.version ?? 'v0';
    } catch (e) {
      console.error('Cerveau indisponible, le groupe joue avec ses règles :', e);
      return null;
    }
  }

  // Le piano a-t-il le solo dans cette mesure de la session ? Il faut un cerveau qui sait improviser.
  pianoEnSolo(mesure: number) {
    const p = this.cerveau?.improvise && !this.cerveau.enPanne ? this.grilleDesSolos?.position(mesure) : null;
    if (this.partageDesSolos === 'feeling') return p !== null && this.solosDecides.has(mesure) && this.tempsMuets > 0;
    if (!p || p.tour < 2 || this.partageDesSolos === 'jamais') return false;
    if (this.partageDesSolos === 'chorus') return p.tour % 2 === 0;
    const n = this.partageDesSolos === 'echanges4' ? 4 : 8;
    return Math.floor(p.mesure / n) % 2 === 1; // toi d'abord, puis lui
  }

  // Le cerveau demande, deux mesures à l'avance, s'il prend le solo. Au feeling : oui si tu te tais depuis une mesure.
  private deciderSolo(mesure: number) {
    if (this.partageDesSolos !== 'feeling') return this.pianoEnSolo(mesure);
    if (this.tempsMuets < 4 || !this.saxAJoue) return false; // au début, c'est toi qui commences
    this.solosDecides.add(mesure);
    return true;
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
    const repriseDePhrase = saxActif && this.tempsMuets >= 4;
    this.tempsJoues = saxActif ? this.tempsJoues + 1 : 0;
    this.tempsMuets = saxActif ? 0 : this.tempsMuets + 1;
    this.saxAJoue ||= saxActif;
    const niveau = this.intensiteBatterie === 'auto' ? this.niveau(intensite) : this.intensiteBatterie;
    // Walking dès que ça monte ; retour au two-feel après quatre mesures calmes.
    if (n % 4 === 0) this.mesuresCalmes = niveau === 1 ? this.mesuresCalmes + 1 : 0;

    const decompte = c.decompte(mesure);
    const finDeSection = c.finDeSection(mesure);
    const placeDansSection = c.placeDansSection(mesure);
    const agent = this.batteur;
    let coups: Coup[] = [];
    if (agent) {
      coups = agent.jouerTemps(n, heure, duree, {
        decompte, niveau: this.intensiteBatterie, intensite, saxActif, finDePhrase, repriseDePhrase, finDeSection, placeDansSection, bpm: 60 / duree,
      });
    } else {
      this.batterie.jouerTemps(n, heure, duree, { niveau, decompte, finDeSection, saxActif, finDePhrase });
    }

    const accord = c.accordAu(n);
    const { contrebasse, piano } = c.jouent(mesure);
    if (!decompte && accord && piano && !this.pianoEnSolo(mesure)) {
      this.repondeur.jouerTemps(n, heure, duree, {
        saxActif, finDePhrase, accord, intensite, notes: this.ecoute.notesJouees, gamme: gammeDeLAccord(accord, c.gammeAu(n)),
      });
    }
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
      cerveau: this.cerveau && !this.cerveau.enPanne ? this.cerveau.version : undefined,
      reponse: this.repondeur.enJeu ?? undefined,
    });
    if (decompte || !accord) return;
    // La contrebasse et le piano accompagnent toujours avec leurs règles (de vrais voicings, une vraie marche) :
    // le cerveau, lui, accompagnait « n'importe comment » (Vincent, 19/10). Il ne joue que les solos du piano.
    if (this.cerveau !== null && !this.cerveau.enPanne) {
      this.cerveau!.intensite = intensite;
      this.cerveau!.jouerTemps(n - this.premierTemps, heure, duree, saxActif);
    }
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
        n, heure, duree, accordAu, intensite, saxActif: saxActif || this.repondeur.enJeu !== null, notesDuSax: this.ecoute.densite, // il s'efface pendant les réponses
        gammeAu: (k) => gammeDeLAccord(c.accordAu(k) ?? accord, c.gammeAu(k)),
      });
    }
  }

  // La fin, comme un vrai groupe : à « Arrêter », tout le monde tombe ensemble sur l'accord final (la tonique, en 6/9
  // ou en mineur 6), avec une cymbale, et laisse sonner. n : le temps de la fin.
  finir(n: number, heure: number) {
    const g = this.conduite.gammeAu(n);
    const mineur = g !== null && ['mineur', 'dorien', 'mineur harmonique', 'mineur mélodique', 'phrygien', 'locrien'].includes(g.type);
    const accord: Accord | null = g ? { fondamentale: g.tonique, type: mineur ? 'm6' : '6' } : this.conduite.accordAu(n);
    if (!accord) return;
    (this.batteur ?? this.batterie).finir(heure);
    this.contrebasse.finir(accord, heure);
    this.piano.finir(accord, heure);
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
