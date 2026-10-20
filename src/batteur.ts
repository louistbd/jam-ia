// Le batteur-agent.
// - Ses mains : un réseau de neurones entraîné sur 13,6 h de vrais batteurs (entrainement/batteur.py,
//   Groove MIDI Dataset). À chaque temps, il joue une grille de 12 pas pour 11 voix, avec les nuances
//   et le placement qu'il a appris, swing compris. Il se souvient de ce qu'il vient de jouer.
// - Sa tête : au début de chaque mesure, il choisit son intention (énergie, densité de ponctuations,
//   ride ou charleston, break) d'après ton jeu, la forme et ce qu'il fait depuis un moment.
// Sons : batterie jazz « Virtuosity Drums » (Versilian Studios, licence CC0).
import { charger } from './echantillons.ts';
import { Reseau, sigmoide, type Fiche } from './reseau.ts';

// Couches de nuance de chaque voix (de piano à forte), chacune avec ses prises.
const SONS: Record<string, string[][]> = {
  'grosse caisse': [['oh_kick_snoff_vl1_rr1', 'oh_kick_snoff_vl1_rr2'], ['oh_kick_snoff_vl2_rr1', 'oh_kick_snoff_vl3_rr1'], ['oh_kick_snoff_vl4_rr1']],
  'caisse claire': [['oh_snare_center_vl3', 'oh_snare_center_vl6'], ['oh_snare_center_vl12', 'oh_snare_center_vl18'], ['oh_snare_center_vl24', 'oh_snare_center_vl30']],
  cercle: [['oh_snare_crossstick_vl10'], ['oh_snare_crossstick_vl14']],
  'charleston fermé': [['oh_hh_closed_vl1_rr1'], ['oh_hh_closed_vl2_rr1'], ['oh_hh_closed_vl3_rr1'], ['oh_hh_closed_vl4_rr1']],
  'charleston pied': [['oh_hh_pedal_vl2_rr1', 'oh_hh_pedal_vl2_rr2']],
  'charleston ouvert': [['oh_hh_open_vl1_rr1'], ['oh_hh_open_vl2_rr1'], ['oh_hh_open_vl3_rr1'], ['oh_hh_open_vl4_rr1']],
  ride: [['oh_ride_ride_vl1_rr1', 'oh_ride_ride_vl1_rr2'], ['oh_ride_ride_vl2_rr1', 'oh_ride_ride_vl2_rr2'], ['oh_ride_ride_vl3_rr1', 'oh_ride_ride_vl3_rr2']],
  cloche: [['oh_ride_bell_vl1_rr1'], ['oh_ride_bell_vl2_rr1'], ['oh_ride_bell_vl3_rr1']],
  crash: [['oh_crash_crash_vl1_rr1'], ['oh_crash_crash_vl2_rr1'], ['oh_crash_crash_vl3_rr1']],
  'tom aigu': [['oh_htom_center_vl3'], ['oh_htom_center_vl7'], ['oh_htom_center_vl11'], ['oh_htom_center_vl15']],
  'tom grave': [['oh_ltom_center_vl3'], ['oh_ltom_center_vl7'], ['oh_ltom_center_vl11'], ['oh_ltom_center_vl15']],
};
export const GROSSE_CAISSE = 0, CAISSE_CLAIRE = 1, CERCLE = 2, FERME = 3, PIED = 4, OUVERT = 5, RIDE = 6, CRASH = 8, TOM_AIGU = 9, TOM_GRAVE = 10; // places dans la liste des voix
// Audace du tirage : en dessous de 1, le batteur s'en tient à ce qu'il juge le plus probable.
// Mesuré avec src/batteur.test.ts : à 0,7, il lui arrive d'oublier son pied de charleston pour de bon.
export const TEMPERATURE = 0.85;
// Mixage du kit, en dB par rapport à la ride, pour un coup de même nuance. Les enregistrements sont très
// inégaux (toms 20 dB au-dessus de la ride, sauts de 18 dB entre deux couches) : chaque couche est
// ramenée à son niveau mesuré au chargement, puis placée sur une même courbe de nuance.
const MIXAGE: Record<string, number> = {
  ride: 0, cloche: 0, 'caisse claire': 2, cercle: -2, 'grosse caisse': 0, 'charleston fermé': -4,
  'charleston pied': -6, 'charleston ouvert': -2, crash: 4, 'tom aigu': 2, 'tom grave': 2,
};
const COURBE = 36; // dB par décade de nuance : un coup à mi-nuance sonne 11 dB sous un coup à fond
// Niveau d'une ride frappée à fond, en dB : réglé pour sonner comme l'ancien batteur à intensité moyenne
// (rendu hors ligne de 16 mesures), et garder l'équilibre mesuré avec la contrebasse et le piano.
const NIVEAU = -36;

export type JeuDuBatteur = {
  decompte: boolean; // mesure de décompte : « 1, 2, 3, 4 » en coups de cercle
  niveau: 1 | 2 | 3 | 'auto'; // réglage Léger / Moyen / Fort, ou d'après le sax
  intensite: number; // intensité du sax, lissée (0 à 1)
  saxActif: boolean;
  finDePhrase: boolean; // le sax vient de se taire après une phrase
  repriseDePhrase: boolean; // le sax reprend après au moins une mesure de silence
  finDeSection: boolean; // la mesure suivante ouvre une section
  placeDansSection: number; // mesures depuis le début de la section
  bpm: number;
};

// pied : le charleston au pied sur 2 et 4, que le batteur de jazz garde presque toujours.
export type Intention = { energie: number; densite: number; tenue: number; break: boolean; pied: boolean };
// Déciles 1, 5 et 9 des vrais batteurs de jazz à la ride, et valeurs médianes de leurs breaks.
type Reperes = { energie: number[]; densite: number[]; break: { energie: number; densite: number } };
export type Coup = { pas: number; voix: number; nuance: number; decalage: number };

const borne = (v: number) => Math.max(0, Math.min(1, v));
// Ce que font les batteurs de 357 trios de la Jazz Trio Database (Cheston et al., MIT), mesuré sur les
// coups de batterie : ils jouent un peu plus dans les 6e et 7e mesures d'une phrase de 8 et un peu moins
// dans la 1re (écart à leur moyenne, en écarts types). Le lien avec ce que joue le pianiste y est très
// faible (corrélation de +0,09 sur 8 mesures, nulle d'un temps à l'autre).
const ELAN_DE_PHRASE = [-0.12, -0.08, 0.01, -0.06, -0.03, 0.11, 0.17, 0.01];

// La tête du batteur, mesure par mesure : des règles de musicien, ajustées sur ce que montrent les trios.
// Elle apprendra vraiment l'écoute en jouant avec toi (sessions enregistrées).
export class Tete {
  private reperes: Reperes;
  private tenue = 0; // 0 : ride, 1 : charleston
  private envie = 0.4; // envie de ponctuer, qui varie lentement d'une mesure à l'autre

  constructor(reperes: Reperes) {
    this.reperes = reperes;
  }

  get energieMediane() {
    return this.reperes.energie[1];
  }

  choisir(j: JeuDuBatteur, hasard = Math.random): Intention {
    const cible = j.niveau === 'auto' ? j.intensite : [0, 0.15, 0.5, 0.9][j.niveau];
    // Plus de place quand le sax joue, des relances dans ses silences et juste après ses phrases.
    this.envie = borne(this.envie + (hasard() - 0.5) * 0.3 + (j.saxActif ? -0.05 : 0.08));
    const densite = borne(0.25 * cible + 0.5 * this.envie + (j.finDePhrase ? 0.25 : 0) + 0.4 * ELAN_DE_PHRASE[j.placeDansSection % 8]);
    // Une section entière au charleston de temps en temps quand c'est calme ; la ride sinon.
    if (j.placeDansSection === 0) this.tenue = cible < 0.35 && hasard() < 0.3 ? 1 : 0;
    const { energie: [e1, , e9], densite: [d1, , d9], break: b } = this.reperes;
    const energie = e1 + (e9 - e1) * cible;
    // Un break pour amener la section suivante : plus fréquent et plus chargé quand ça chauffe.
    if (j.finDeSection && hasard() < 0.2 + 0.6 * cible) {
      return { energie, densite: Math.max(d1 + (d9 - d1) * densite, b.densite * (0.4 + 0.6 * cible)), tenue: this.tenue, break: true, pied: true };
    }
    return { energie, densite: d1 + (d9 - d1) * densite, tenue: this.tenue, break: false, pied: true };
  }
}

// Ce que le réseau reçoit, après sa grille du temps précédent : les conditions du temps, dans l'ordre de
// l'entraînement (temps dans la mesure, tempo, style, intention, mesure dans la phrase de 8).
// `fiche.conditions` les nomme dans le même ordre.
export function conditions(fiche: Fiche, temps: number, bpm: number, intention: Intention, place: number) {
  const styles = fiche.styles as string[], tenues = fiche.tenues as string[];
  const c = new Float32Array(fiche.entrees - fiche.sorties);
  c[temps] = 1;
  c[4] = (bpm - 120) / 60;
  let k = 5;
  c[k + styles.indexOf('jazz')] = 1;
  k += styles.length;
  c[k] = intention.energie;
  c[k + 1] = intention.densite;
  k += 2;
  c[k + intention.tenue] = 1;
  k += tenues.length;
  c[k] = intention.break ? 1 : 0;
  c[k + 1] = intention.pied ? 1 : 0;
  c[k + 2 + (place % 8)] = 1;
  return c;
}

// Tire au sort les coups d'un temps d'après les sorties du réseau. Rend aussi la grille jouée,
// que le réseau recevra au temps suivant (frappes, nuances, décalages).
export function tirer(fiche: Fiche, y: Float32Array, temperature = 1, hasard = Math.random) {
  const pas = fiche.pas as number, cases = fiche.sorties / 3;
  const proba = (i: number) => sigmoide(y[i] / temperature);
  const frappe = Array.from({ length: cases }, (_, i) => hasard() < proba(i));
  // Un seul geste par pas au charleston : fermé ou ouvert, on garde le plus probable.
  for (let s = 0; s < pas; s++) {
    const [a, b] = [FERME * pas + s, OUVERT * pas + s];
    if (frappe[a] && frappe[b]) frappe[proba(a) >= proba(b) ? b : a] = false;
  }
  const grille = new Float32Array(fiche.sorties);
  const coups: Coup[] = [];
  frappe.forEach((oui, i) => {
    if (!oui) return;
    const nuance = sigmoide(y[cases + i]);
    const decalage = 0.5 * Math.tanh(y[2 * cases + i]);
    grille[i] = 1;
    grille[cases + i] = nuance;
    grille[2 * cases + i] = decalage;
    coups.push({ pas: i % pas, voix: Math.floor(i / pas), nuance, decalage });
  });
  return { grille, coups };
}

export class Batteur {
  readonly reseau: Reseau;
  readonly tete: Tete;
  intention: Intention = { energie: 0.5, densite: 0.2, tenue: 0, break: false, pied: true };
  private intensiteMesure = 0.5; // ton intensité au début de la mesure
  temperature = TEMPERATURE;
  private ctx: BaseAudioContext;
  private sortie: AudioNode;
  private sons: AudioBuffer[][][];
  private precedente: Float32Array; // grille jouée au temps précédent
  private entree: Float32Array;
  private ouvert: GainNode | null = null; // charleston ouvert qui sonne encore
  private ajustements: number[][]; // par voix et par couche : gain qui la ramène au niveau du mixage

  private constructor(ctx: BaseAudioContext, sortie: AudioNode, reseau: Reseau, sons: AudioBuffer[][][]) {
    this.ctx = ctx;
    this.sortie = sortie;
    this.reseau = reseau;
    this.sons = sons;
    this.tete = new Tete(reseau.fiche.jazz as Reperes);
    this.precedente = new Float32Array(reseau.fiche.sorties);
    this.entree = new Float32Array(reseau.fiche.entrees);
    const voix = reseau.fiche.voix as string[];
    this.ajustements = sons.map((couches, v) => couches.map((prises) => 10 ** ((MIXAGE[voix[v]] - niveauDe(prises)) / 20)));
  }

  static async creer(ctx: BaseAudioContext, sortie: AudioNode) {
    const reseau = await Reseau.charger('modeles/batteur');
    const sons = await Promise.all(
      (reseau.fiche.voix as string[]).map((v) =>
        Promise.all(SONS[v].map((prises) => Promise.all(prises.map((p) => charger(ctx, `batterie/${p}.flac`))))),
      ),
    );
    return new Batteur(ctx, sortie, reseau, sons);
  }

  // Joue un temps ; rend les coups joués (pour le journal de session).
  jouerTemps(n: number, heure: number, duree: number, j: JeuDuBatteur): Coup[] {
    const temps = n % 4;
    if (j.decompte) {
      this.frapper(CERCLE, heure, temps === 0 ? 0.9 : 0.4);
      return [];
    }
    if (temps === 0) {
      this.intention = this.tete.choisir(j);
      this.intensiteMesure = j.intensite;
    }
    const f = this.reseau.fiche;
    this.entree.set(this.precedente);
    this.entree.set(conditions(f, temps, j.bpm, this.intention, j.placeDansSection), f.sorties);
    const { grille, coups } = tirer(f, this.reseau.pas(this.entree), this.temperature);
    this.precedente = grille;
    // Le réseau place les accents ; la nuance d'ensemble suit l'énergie voulue (il la suit mal tout seul :
    // il garde surtout la nuance de ce qu'il vient de jouer). Au carré : de Léger à Fort, environ 14 dB.
    // Réflexe : d'un temps à l'autre, la nuance respire avec ton souffle (l'intention, elle, se décide à la mesure).
    const souffle = Math.max(0.7, Math.min(1.35, 1 + 1.2 * (j.intensite - this.intensiteMesure)));
    const pas = f.pas as number, dynamique = souffle * (this.intention.energie / this.tete.energieMediane) ** 2;
    coups.push(...this.reflexes(j, pas, dynamique));
    coups
      .map((c) => ({ ...c, t: heure + ((c.pas + c.decalage) / pas) * duree }))
      .sort((a, b) => a.t - b.t)
      .forEach((c) => this.frapper(c.voix, c.t, c.nuance * dynamique));
    return coups;
  }

  // Réflexes du temps qui suit, comme un batteur qui écoute : il relance ta fin de phrase (caisse claire,
  // toms ou un coup de grosse caisse sur le « et »), et salue ta reprise d'une cymbale. Pas à chaque fois.
  private reflexes(j: JeuDuBatteur, pas: number, dynamique: number): Coup[] {
    const coup = (voix: number, p: number, nuance: number): Coup => ({ voix, pas: p, nuance: nuance * dynamique, decalage: 0 });
    if (j.repriseDePhrase && Math.random() < 0.6) return [coup(CRASH, 0, 0.75), coup(GROSSE_CAISSE, 0, 0.8)];
    if (!j.finDePhrase || Math.random() < 0.4) return [];
    const t = pas / 3; // triolets
    const relances: Coup[][] = [
      [coup(CAISSE_CLAIRE, 0, 0.45), coup(CAISSE_CLAIRE, t, 0.55), coup(CAISSE_CLAIRE, 2 * t, 0.7)],
      [coup(CAISSE_CLAIRE, 2 * t, 0.7), coup(GROSSE_CAISSE, 2 * t, 0.75)],
      [coup(TOM_AIGU, 0, 0.55), coup(TOM_AIGU, t, 0.6), coup(TOM_GRAVE, 2 * t, 0.7)],
    ];
    return relances[Math.floor(Math.random() * relances.length)];
  }

  // La fin du morceau : cymbale et grosse caisse ensemble, sur l'accord final.
  finir(t: number) {
    this.frapper(CRASH, t, 0.9);
    this.frapper(GROSSE_CAISSE, t, 0.8);
  }

  // La nuance (au-delà de 1 : plus fort que tout ce qu'il a joué) choisit la couche (le timbre : un coup
  // doux ne sonne pas comme un coup fort) et le volume, sur la courbe commune ; une prise au hasard.
  // Le charleston fermé ou au pied étouffe l'ouvert.
  private frapper(voix: number, t: number, nuance: number) {
    t = Math.max(t, this.ctx.currentTime);
    if ((voix === FERME || voix === PIED) && this.ouvert) {
      this.ouvert.gain.setTargetAtTime(0, t, 0.015);
      this.ouvert = null;
    }
    const couches = this.sons[voix];
    const couche = Math.min(couches.length - 1, Math.floor(nuance * couches.length));
    const prises = couches[couche];
    const source = this.ctx.createBufferSource();
    source.buffer = prises[Math.floor(Math.random() * prises.length)];
    const gain = this.ctx.createGain();
    gain.gain.value = 10 ** ((NIVEAU + COURBE * Math.log10(Math.max(0.05, nuance))) / 20) * this.ajustements[voix][couche];
    source.connect(gain).connect(this.sortie);
    source.start(t);
    if (voix === OUVERT) this.ouvert = gain;
  }
}

// Niveau d'un son en dB : énergie moyenne de ses 300 premières millisecondes (moyenne des prises).
function niveauDe(prises: AudioBuffer[]) {
  const energie = prises.reduce((somme, b) => {
    const x = b.getChannelData(0), n = Math.min(x.length, Math.round(0.3 * b.sampleRate));
    let s = 0;
    for (let i = 0; i < n; i++) s += x[i] * x[i];
    return somme + s / n;
  }, 0);
  return 10 * Math.log10(energie / prises.length);
}
