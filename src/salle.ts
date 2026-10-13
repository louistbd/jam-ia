// La salle : chaque musicien a sa place dans la stéréo, et tous partagent la même réverbération légère,
// comme un trio dans un club. Sans elle, des sons enregistrés de près sonnent secs, « en boîte ».
// La réponse de la salle est fabriquée une fois (un bruit qui s'éteint en s'assombrissant), sans fichier.

const DUREE = 1.3; // s avant que la salle ne se taise (-60 dB)
const PRE_DELAI = 0.018; // s : le premier écho arrive un peu après le son direct
// Niveau de la salle : mesuré hors ligne sur une caisse claire, un envoi de 1 donne une salle 7 dB sous le
// son direct. Les envois de groupe.ts la placent entre -10 dB (piano) et -14 dB (contrebasse).
const RETOUR = 1.4;

export function creerSalle(ctx: BaseAudioContext, sortie: AudioNode) {
  const reverb = ctx.createConvolver();
  reverb.buffer = reponseDeSalle(ctx);
  const retour = ctx.createGain();
  retour.gain.value = RETOUR;
  reverb.connect(retour).connect(sortie);
  return {
    // pan : de -1 (gauche) à 1 (droite) ; envoi : part du son envoyée dans la salle.
    placer(source: AudioNode, pan: number, envoi: number) {
      const place = ctx.createStereoPanner();
      place.pan.value = pan;
      source.connect(place).connect(sortie);
      const vers = ctx.createGain();
      vers.gain.value = envoi;
      place.connect(vers).connect(reverb);
    },
  };
}

function reponseDeSalle(ctx: BaseAudioContext) {
  const taux = ctx.sampleRate;
  const n = Math.round((PRE_DELAI + DUREE) * taux);
  const debut = Math.round(PRE_DELAI * taux);
  const buffer = ctx.createBuffer(2, n, taux);
  for (let c = 0; c < 2; c++) {
    const x = buffer.getChannelData(c);
    let filtre = 0;
    for (let i = debut; i < n; i++) {
      const t = (i - debut) / taux;
      // Les aigus s'éteignent plus vite que les graves : un filtre qui se ferme au fil du temps.
      const ouverture = 0.9 * Math.exp(-t / 0.35) + 0.08;
      filtre += ouverture * ((Math.random() * 2 - 1) - filtre);
      x[i] = filtre * Math.exp((-6.9 * t) / DUREE);
    }
  }
  return buffer;
}
