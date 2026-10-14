// Horloge du groupe : programme chaque temps à l'avance sur l'horloge audio.
// Le minuteur du worker ne fait que réveiller l'horloge ; aucun son n'est
// déclenché par lui. Chaque note reçoit une heure exacte (AudioContext.currentTime).
// Quand on lui donne tes notes (attaques), elle suit ton tempo (suivi.ts).
import { Suivi } from './suivi';

const ANTICIPATION = 0.1; // secondes programmées en avance

// Un worker n'est pas ralenti quand l'onglet passe en arrière-plan.
const reveil = new Worker(
  URL.createObjectURL(
    new Blob(
      [`let id; onmessage = (e) => { clearInterval(id); if (e.data === 'start') id = setInterval(() => postMessage(0), 25); };`],
      { type: 'text/javascript' },
    ),
  ),
);

export type SurTemps = (numeroTemps: number, heure: number, duree: number) => void;

export class Horloge {
  private heureProchainTemps = 0;
  private numeroTemps = 0;
  private entendus: number[] = []; // heures où les derniers temps ont sonné dans ton casque
  private suivi: Suivi;
  attaques: [number, number][] | null = null; // tes notes [heure, midi] : le groupe suit ton tempo ; null : tempo fixe

  constructor(
    private ctx: AudioContext,
    public bpm: number, // le tempo du moment (il bouge quand le groupe te suit)
    private surTemps: SurTemps,
  ) {
    this.suivi = new Suivi(bpm);
  }

  // Le tempo choisi (curseur, Tap, accélération) : pris en compte au temps suivant.
  regler(bpm: number) {
    this.bpm = this.suivi.base = bpm;
  }

  demarrer() {
    this.heureProchainTemps = this.ctx.currentTime + ANTICIPATION;
    this.numeroTemps = 0;
    reveil.onmessage = () => this.programmer();
    reveil.postMessage('start');
    this.programmer();
  }

  arreter() {
    reveil.postMessage('stop');
    reveil.onmessage = null;
  }

  private programmer() {
    const maintenant = this.ctx.currentTime;
    while (this.heureProchainTemps < maintenant + ANTICIPATION) {
      if (this.attaques) {
        const r = this.suivi.regler(this.bpm, this.entendus, this.attaques, maintenant);
        this.bpm = r.bpm;
        this.heureProchainTemps = Math.max(maintenant, this.heureProchainTemps + r.decalage);
      }
      const duree = 60 / this.bpm;
      // Un temps déjà passé (onglet gelé) est sauté plutôt que joué en retard.
      if (this.heureProchainTemps >= maintenant) {
        this.surTemps(this.numeroTemps, this.heureProchainTemps, duree);
        this.entendus = [...this.entendus.slice(-3), this.heureProchainTemps + (this.ctx.outputLatency || this.ctx.baseLatency || 0)];
      }
      this.heureProchainTemps += duree;
      this.numeroTemps++;
    }
  }
}
