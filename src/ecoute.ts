// Écoute du sax : reçoit les mesures du worklet et en tire la note jouée,
// le volume, la densité et l'intensité. Tout est en notes réelles (MIDI).

import urlWorklet from './ecoute-worklet.ts?worker&url';
import { Harmonie } from './harmonie';
import type { Instrument } from './instruments';
import type { Journal } from './journal';

const SEUIL_SON = 0.0015; // en dessous, on considère que le sax ne joue pas
const SEUIL_CLARTE = 0.7; // netteté minimale de la note (0 à 1)
const ANALYSES_POUR_VALIDER = 6; // ~30 ms : ignore les bruits d'attaque
const ANALYSES_POUR_OCTAVE = 25; // ~130 ms : un saut d'octave sans silence est suspect
const ANALYSES_POUR_LACHER = 8; // ~40 ms de silence avant de lâcher la note
const MARGE_DEMI_TON = 0.65; // on ne change de note qu'au-delà (évite le vibrato à cheval)
const REPRISE_RAPIDE = 0.1; // s : même note qui revient aussitôt = pas une nouvelle attaque
const ANALYSES_CALIBRAGE = 600; // ~3 s de jeu pour régler le volume de référence
const NOTES_PAR_MESURE_MAX = 8; // huit croches = densité maximale

const moduleCharge = new WeakSet<BaseAudioContext>();
type Analyse = { heure: number; rms: number; frequence: number; clarte: number };

export class Ecoute {
  note: number | null = null;
  niveau = 0; // niveau instantané du micro
  volume = 0; // 0 à 1, moyenne sur une mesure
  densite = 0; // notes par mesure
  intensite = 0; // 0 à 1
  dureeMesure = 2;
  harmonie = new Harmonie();
  dernieresNotes: number[] = []; // les 8 dernières notes attaquées
  derniereActivite = -Infinity; // heure (horloge audio) de la dernière analyse où le sax jouait
  journal: Journal | null = null; // pendant une session : chaque note attaquée y est notée
  notesJouees: [number, number][] = []; // [heure, midi] de chaque note attaquée (le cerveau du groupe les lit)

  private historique: { heure: number; rms: number }[] = [];
  private attaques: number[] = [];
  private candidate: number | null = null;
  private compte = 0;
  private frequences: number[] = []; // dernières mesures, pour un filtre médian
  private derniereNote: number | null = null;
  private heureFin = -1; // quand la dernière note a été lâchée
  private sommeCalibrage = 0;
  private nbCalibrage = 0;

  // Même contexte audio que la batterie : les notes et les mesures partagent la même horloge.
  // fichier : une piste audio de l'ordinateur, écoutée à la place du micro (et jouée dans le casque).
  static async creer(ctx: AudioContext, fichier: HTMLAudioElement | null = null) {
    if (!moduleCharge.has(ctx)) await ctx.audioWorklet.addModule(urlWorklet); // une fois par contexte
    moduleCharge.add(ctx);
    const noeud = new AudioWorkletNode(ctx, 'ecoute', { numberOfOutputs: 0 });
    if (fichier) {
      const source = ctx.createMediaElementSource(fichier);
      source.connect(noeud);
      source.connect(ctx.destination);
      return new Ecoute(noeud, 0.01, () => source.disconnect());
    }
    const flux = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    });
    ctx.createMediaStreamSource(flux).connect(noeud);
    // Une note est datée à son analyse, soit après le aller-retour son → casque → micro → analyse.
    // On recule d'autant pour la ranger dans la bonne mesure.
    const latence = (ctx.baseLatency || 0) + (ctx.outputLatency || 0) + 0.01;
    return new Ecoute(noeud, latence, () => flux.getTracks().forEach((piste) => piste.stop()));
  }

  private constructor(
    private noeud: AudioWorkletNode,
    private latence: number,
    readonly fermer: () => void, // libère le micro ou la piste
  ) {
    noeud.port.onmessage = (e) => this.recevoir(e.data);
  }

  // La détection se règle sur la tessiture de l'instrument.
  reglerInstrument(instrument: Instrument) {
    this.noeud.port.postMessage({ grave: instrument.grave, aigu: instrument.aigu });
  }

  private recevoir({ heure, rms, frequence, clarte }: Analyse) {
    this.niveau = rms;
    const sonne = rms > SEUIL_SON && frequence > 0 && clarte > SEUIL_CLARTE;

    // Filtre médian sur 5 mesures : une mesure folle isolée ne compte pas.
    this.frequences.push(sonne ? frequence : 0);
    if (this.frequences.length > 5) this.frequences.shift();
    const mediane = [...this.frequences].sort((a, b) => a - b)[this.frequences.length >> 1];

    // Hauteur précise ; on ne change de note que si l'on s'éloigne assez de la note en cours.
    let midi: number | null = null;
    if (mediane > 0) {
      const precise = 69 + 12 * Math.log2(mediane / 440);
      midi =
        this.note !== null && Math.abs(precise - this.note) < MARGE_DEMI_TON
          ? this.note
          : Math.round(precise);
    }

    // Une note (ou un silence) n'est validée qu'après plusieurs analyses d'accord.
    if (midi === this.candidate) this.compte++;
    else {
      this.candidate = midi;
      this.compte = 1;
    }
    const saut = this.note !== null && midi !== null && Math.abs(midi - this.note) % 12 === 0;
    const requis =
      midi === null ? ANALYSES_POUR_LACHER : saut ? ANALYSES_POUR_OCTAVE : ANALYSES_POUR_VALIDER;
    if (this.compte === requis && midi !== this.note) {
      if (midi === null) this.heureFin = heure;
      else if (midi !== this.derniereNote || heure - this.heureFin > REPRISE_RAPIDE) {
        this.attaques.push(heure);
        this.dernieresNotes = [...this.dernieresNotes, midi].slice(-8);
        this.journal?.note(heure - this.latence, midi);
        this.notesJouees.push([heure - this.latence, midi]);
        if (this.notesJouees.length > 512) this.notesJouees.splice(0, 256);
      }
      if (midi !== null) this.derniereNote = midi;
      this.note = midi;
    }
    if (this.note !== null) this.derniereActivite = heure;
    this.harmonie.ajouter(this.note, heure - this.latence, this.dureeMesure);

    // Calibrage : le volume moyen des premières notes devient le milieu de l'échelle.
    if (sonne && this.nbCalibrage < ANALYSES_CALIBRAGE) {
      this.sommeCalibrage += rms;
      this.nbCalibrage++;
    }

    this.historique.push({ heure, rms });
    const debutMesure = heure - this.dureeMesure;
    while (this.historique[0].heure < debutMesure) this.historique.shift();
    while (this.attaques.length && this.attaques[0] < debutMesure) this.attaques.shift();

    const moyenne = this.historique.reduce((s, h) => s + h.rms, 0) / this.historique.length;
    const reference = this.nbCalibrage ? this.sommeCalibrage / this.nbCalibrage : 0;
    this.volume = reference ? Math.min(1, moyenne / (2 * reference)) : 0;
    this.densite = this.attaques.length;
    this.intensite = (this.volume + Math.min(1, this.densite / NOTES_PAR_MESURE_MAX)) / 2;
  }
}
