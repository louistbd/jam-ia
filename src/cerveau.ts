// Le cerveau du groupe : le modèle de Stanford, spécialisé sur ton ordi (entrainement/atelier.py), écrit la
// contrebasse et le piano mesure après mesure, à partir de la grille et de ce que tu viens de jouer. Il tourne
// sur ta carte graphique (entrainement/serveur.py, lancé par lancer.bat) ; la batterie reste au batteur-agent.
// L'appli lui demande chaque mesure deux mesures à l'avance (il en écrit une en 0,3 s environ).
// Tout se compte en temps depuis le début de la grille : chaque note est posée sur le vrai temps, à l'heure
// exacte de l'horloge audio, même si le tempo change en route.
import { ENREGISTREES as BASSES } from './contrebasse.ts';
import { Echantillonneur } from './echantillons.ts';
import { ENREGISTREES as NOTES_DE_PIANO } from './piano.ts';

type Note = [number, number, number, number]; // début et durée (en temps), instrument, hauteur
const PIANO = 0, SOLO = 1, CONTREBASSE = 32; // instruments General MIDI (1 : le piano soliste)
const AVANCE = 2; // mesures demandées d'avance
const GRILLE_ANNONCEE = 8; // mesures de grille envoyées avec chaque demande (il lit la grille 5 s à l'avance)

export class Cerveau {
  intensite = 0.5; // intensité du sax, lissée : la nuance de ce que joue le groupe la suit
  enPanne = false; // le serveur ne répond plus : le groupe reprend ses règles
  readonly version: string;
  readonly improvise: boolean; // la version sait prendre un solo (rôle « soliste » appris)
  soloAu: (mesure: number) => boolean = () => false; // le piano prend-il le solo dans cette mesure de la grille ?
  private ctx: BaseAudioContext;
  private sorties: { contrebasse: AudioNode; piano: AudioNode };
  private basse: Echantillonneur;
  private piano: Echantillonneur;
  private accords: (mesure: number) => number[][];
  private notesDuSax: [number, number][];
  private temps = new Map<number, [number, number]>(); // heure et durée de chaque temps déjà programmé
  private enAttente = new Map<number, Note[]>(); // notes reçues, rangées par temps
  private demandees = new Set<number>();
  private dernierEnvoi = -Infinity; // heure de la dernière note de sax déjà envoyée

  private constructor(ctx: BaseAudioContext, sorties: Cerveau['sorties'], basse: Echantillonneur, piano: Echantillonneur,
    accords: (mesure: number) => number[][], notesDuSax: [number, number][], version: string, improvise: boolean) {
    this.ctx = ctx;
    this.sorties = sorties;
    this.basse = basse;
    this.piano = piano;
    this.accords = accords;
    this.notesDuSax = notesDuSax;
    this.version = version;
    this.improvise = improvise;
  }

  // accords(k) : les accords de la mesure k de la grille, chacun en classes de hauteur (0 = Do).
  // notesDuSax : les notes attaquées par le sax, [heure, midi] (Ecoute.notesJouees), lues au fil du jeu.
  // Rend null tant qu'aucune version n'a été entraînée (le modèle de départ n'a pas appris à jouer ainsi).
  static async creer(ctx: BaseAudioContext, sorties: Cerveau['sorties'], accords: (mesure: number) => number[][],
    tempo: number, notesDuSax: [number, number][]) {
    const reponse = await fetch('/cerveau/debut', { method: 'POST', body: JSON.stringify({ tempo }) });
    if (!reponse.ok) throw new Error(`cerveau : ${reponse.status}`);
    const { version, solo } = await reponse.json();
    if (version === 'v0') return null;
    const [basse, piano] = await Promise.all([
      Echantillonneur.creer(ctx, 'contrebasse', BASSES, ['a', 'b']),
      Echantillonneur.creer(ctx, 'piano', NOTES_DE_PIANO),
    ]);
    const cerveau = new Cerveau(ctx, sorties, basse, piano, accords, notesDuSax, version, Boolean(solo));
    for (let k = 0; k < AVANCE; k++) await cerveau.demander(k); // les premières mesures, avant de démarrer
    if (cerveau.enPanne) throw new Error('cerveau : premières mesures');
    return cerveau;
  }

  // Appelée à chaque temps de la grille ; b : temps depuis le début de la grille (0 = le premier).
  // saxActif : tu joues. Si tu reprends pendant son solo, le piano finit sa mesure et s'arrête là.
  jouerTemps(b: number, heure: number, duree: number, saxActif = false) {
    if (saxActif) {
      const finDeMesure = Math.ceil((b + 1) / 4) * 4;
      for (const [k, notes] of this.enAttente) if (k >= finDeMesure) this.enAttente.set(k, notes.filter((n) => n[2] !== SOLO));
    }
    this.temps.set(b, [heure, duree]);
    this.temps.delete(b - 64); // seize mesures suffisent pour situer tes notes
    for (const note of this.enAttente.get(b) ?? []) this.jouer(note, heure, duree);
    this.enAttente.delete(b);
    if (b % 4 === 0) void this.demander(b / 4 + AVANCE);
  }

  private async demander(k: number) {
    if (this.demandees.has(k) || this.enPanne) return;
    this.demandees.add(k);
    const accords: Record<number, number[][]> = {};
    for (let m = k; m < k + GRILLE_ANNONCEE; m++) accords[m] = this.accords(m);
    try {
      const reponse = await fetch('/cerveau/mesure', { method: 'POST', body: JSON.stringify({ numero: k, accords, sax: this.saxEnTemps(), solo: this.improvise && this.soloAu(k) }) });
      if (!reponse.ok) throw new Error(String(reponse.status));
      this.recevoir((await reponse.json()).notes);
    } catch (e) {
      console.error('cerveau : mesure', k, e);
      this.enPanne = true;
    }
  }

  // Chaque note attend son temps ; arrivée après lui, elle est jouée si elle est encore à venir.
  private recevoir(notes: Note[]) {
    for (const note of notes) {
      const b = Math.floor(note[0]);
      const deja = this.temps.get(b);
      if (deja) this.jouer(note, ...deja);
      else this.enAttente.set(b, [...(this.enAttente.get(b) ?? []), note]);
    }
  }

  private jouer([debut, longueur, instrument, hauteur]: Note, heure: number, duree: number) {
    const t = heure + (debut - Math.floor(debut)) * duree;
    if (t < this.ctx.currentTime) return; // arrivée trop tard : on ne joue pas en retard
    const nuance = Math.max(0.2, Math.min(1, 0.4 + 0.45 * this.intensite + 0.1 * (Math.random() - 0.5)));
    if (instrument === CONTREBASSE) this.basse.jouer(hauteur, t, longueur * duree, nuance, this.sorties.contrebasse);
    else if (instrument === PIANO) this.piano.jouer(hauteur, t, longueur * duree, 0.8 * nuance, this.sorties.piano);
    else if (instrument === SOLO) this.piano.jouer(hauteur, t, longueur * duree, Math.min(1, 1.1 * nuance), this.sorties.piano);
  }

  // Ton sax depuis la dernière demande, en temps depuis le début de la grille ; une note dure jusqu'à la
  // suivante (deux temps au plus). Les notes jouées avant la grille (pendant le décompte) sont laissées.
  private saxEnTemps() {
    const enTemps = (h: number) => {
      for (const [b, [heure, duree]] of this.temps) if (h >= heure && h < heure + duree) return b + (h - heure) / duree;
      return null;
    };
    const nouvelles = this.notesDuSax.filter(([h]) => h > this.dernierEnvoi);
    if (nouvelles.length) this.dernierEnvoi = nouvelles[nouvelles.length - 1][0];
    const places = nouvelles.map(([h, midi]) => [enTemps(h), midi] as const);
    return places.flatMap(([debut, midi], i) =>
      debut === null ? [] : [[debut, Math.min(2, (places[i + 1]?.[0] ?? debut + 0.5) - debut), midi]]);
  }
}
