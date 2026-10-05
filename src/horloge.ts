// Horloge du groupe : programme chaque temps à l'avance sur l'horloge audio.
// Le minuteur du worker ne fait que réveiller l'horloge ; aucun son n'est
// déclenché par lui. Chaque note reçoit une heure exacte (AudioContext.currentTime).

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

  constructor(
    private ctx: AudioContext,
    public bpm: number, // modifiable en jeu : pris en compte au temps suivant
    private surTemps: SurTemps,
  ) {}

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
      const duree = 60 / this.bpm;
      // Un temps déjà passé (onglet gelé) est sauté plutôt que joué en retard.
      if (this.heureProchainTemps >= maintenant) {
        this.surTemps(this.numeroTemps, this.heureProchainTemps, duree);
      }
      this.heureProchainTemps += duree;
      this.numeroTemps++;
    }
  }
}
