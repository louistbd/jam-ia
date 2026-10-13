// Le cerveau du groupe : le modèle de Stanford, qui tourne sur ta carte graphique (entrainement/serveur.py,
// lancé par lancer.bat), écrit la batterie, la contrebasse et le piano mesure après mesure, à partir de la
// grille et de ce que tu viens de jouer. L'appli lui demande chaque mesure deux mesures à l'avance (il en
// écrit une en 0,3 s environ) et joue chaque note à l'heure exacte, sur l'horloge audio.
import type { Batteur } from './batteur.ts';
import { ENREGISTREES as BASSES } from './contrebasse.ts';
import { Echantillonneur } from './echantillons.ts';
import type { Grille } from './grilles.ts';
import { ENREGISTREES as NOTES_DE_PIANO } from './piano.ts';

type Note = [number, number, number, number]; // début (s depuis le début de la grille), durée (s), instrument, hauteur
const PIANO = 0, CONTREBASSE = 32, BATTERIE = 128; // instruments General MIDI
const AVANCE = 2; // mesures demandées d'avance

export class Cerveau {
  intensite = 0.5; // intensité du sax, lissée : la nuance de ce que joue le groupe la suit
  private ctx: BaseAudioContext;
  private sorties: { contrebasse: AudioNode; piano: AudioNode };
  private batteur: Batteur;
  private basse: Echantillonneur;
  private piano: Echantillonneur;
  private intro: Note[];
  private notesDuSax: [number, number][];
  private debut = 0; // heure (horloge audio) de la première mesure de la grille
  private demandees = new Set<number>();
  private dernierEnvoi = -Infinity; // heure de la dernière note de sax déjà envoyée

  private constructor(ctx: BaseAudioContext, sorties: Cerveau['sorties'], batteur: Batteur, basse: Echantillonneur, piano: Echantillonneur, intro: Note[], notesDuSax: [number, number][]) {
    this.ctx = ctx;
    this.sorties = sorties;
    this.batteur = batteur;
    this.basse = basse;
    this.piano = piano;
    this.intro = intro;
    this.notesDuSax = notesDuSax;
  }

  // notesDuSax : les notes attaquées par le sax, [heure, midi] (Ecoute.notesJouees), lues au fil du jeu.
  static async creer(ctx: BaseAudioContext, sorties: Cerveau['sorties'], batteur: Batteur, grille: Grille, tempo: number, notesDuSax: [number, number][]) {
    const reponse = await fetch('/cerveau/debut', {
      method: 'POST',
      body: JSON.stringify({ grille: grille.mesures.map((m) => m.map((a) => [a.fondamentale, a.type])), tempo, jeu: grille.jeu ?? 'swing' }),
    });
    if (!reponse.ok) throw new Error(`cerveau : ${reponse.status}`);
    const { notes } = await reponse.json();
    const [basse, piano] = await Promise.all([
      Echantillonneur.creer(ctx, 'contrebasse', BASSES, ['a', 'b']),
      Echantillonneur.creer(ctx, 'piano', NOTES_DE_PIANO),
    ]);
    return new Cerveau(ctx, sorties, batteur, basse, piano, notes, notesDuSax);
  }

  // Appelée à chaque temps de la grille ; k : mesure depuis le début de la grille (0 = la première).
  jouerTemps(k: number, temps: number, heure: number) {
    if (temps !== 0) return;
    if (k === 0) {
      this.debut = heure;
      this.programmer(this.intro); // les deux premières mesures, jouées par des règles, donnent le style
    }
    this.demander(k + AVANCE);
  }

  private async demander(k: number) {
    if (this.demandees.has(k)) return;
    this.demandees.add(k);
    // Ton sax depuis la dernière demande, en secondes depuis le début de la grille ; une note dure
    // jusqu'à la suivante (une seconde au plus).
    const nouvelles = this.notesDuSax.filter(([h]) => h > this.dernierEnvoi);
    if (nouvelles.length) this.dernierEnvoi = nouvelles[nouvelles.length - 1][0];
    const sax = nouvelles.map(([h, midi], i) => [h - this.debut, Math.min(1, (nouvelles[i + 1]?.[0] ?? h + 0.3) - h), midi]);
    try {
      const reponse = await fetch('/cerveau/mesure', { method: 'POST', body: JSON.stringify({ numero: k, sax }) });
      this.programmer((await reponse.json()).notes);
    } catch (e) {
      console.error('cerveau : mesure', k, e);
    }
  }

  private programmer(notes: Note[]) {
    for (const [debut, duree, instrument, hauteur] of notes) {
      const t = this.debut + debut;
      if (t < this.ctx.currentTime) continue; // arrivée trop tard : on ne joue pas en retard
      const nuance = Math.max(0.2, Math.min(1, 0.4 + 0.45 * this.intensite + 0.1 * (Math.random() - 0.5)));
      if (instrument === BATTERIE) this.batteur.frapperGM(hauteur, t, nuance);
      else if (instrument === CONTREBASSE) this.basse.jouer(hauteur, t, duree, nuance, this.sorties.contrebasse);
      else if (instrument === PIANO) this.piano.jouer(hauteur, t, duree, 0.8 * nuance, this.sorties.piano);
    }
  }
}
