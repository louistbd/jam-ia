// Le groupe suit ton tempo, comme un batteur qui écoute : avant chaque temps, on regarde où sont tombées
// tes dernières notes jouées près d'un temps. Si tu pousses, le temps suivant arrive un peu plus tôt et le
// tempo monte ; si tu traînes, l'inverse. Ta façon habituelle de jouer devant ou derrière le temps est
// apprise et respectée : seul un changement fait bouger le groupe. Rien ne part d'un minuteur : l'horloge
// applique la correction au temps qu'elle programme.

const PRES_DU_TEMPS = 0.15; // fraction de temps : une note plus loin d'un temps ne dit rien du tempo
const GAIN_PLACEMENT = 0.4; // part de l'écart rattrapée tout de suite
const GAIN_TEMPO = 0.12; // part de l'écart qui devient un changement de tempo
const APPRENTISSAGE = 0.01; // vitesse à laquelle ta façon de placer tes notes est apprise
const LIBERTE = 0.25; // le groupe ne s'éloigne pas de plus de 25 % du tempo choisi
const ZONE_CALME = 0.05; // fraction de temps : les petites imprécisions de tout musicien ne font pas bouger le tempo
const PAS_MAX = 0.01; // le tempo bouge d'1 % au plus d'un temps à l'autre

export class Suivi {
  base: number; // le tempo choisi
  private placement = 0; // ta façon habituelle de jouer devant (−) ou derrière (+) le temps, en fraction de temps
  private lu = -Infinity; // heure de la dernière note déjà lue

  constructor(bpm: number) {
    this.base = bpm;
  }

  // entendus : heures où les derniers temps ont sonné ; attaques : [heure, midi] de tes notes ; maintenant : seules
  // les notes passées sont lues. Rend le tempo du temps à programmer et son décalage (s, positif : plus tard).
  regler(bpm: number, entendus: number[], attaques: [number, number][], maintenant: number) {
    const duree = 60 / bpm;
    const ecarts: number[] = [];
    for (const [heure] of attaques) {
      if (heure <= this.lu || heure > maintenant) continue;
      this.lu = heure;
      const proche = entendus.reduce((a, t) => (Math.abs(heure - t) < Math.abs(heure - a) ? t : a), Infinity);
      const e = (heure - proche) / duree;
      if (Math.abs(e) < PRES_DU_TEMPS) ecarts.push(e);
    }
    if (!ecarts.length) return { bpm, decalage: 0 };
    ecarts.sort((a, b) => a - b);
    const e = ecarts[Math.floor(ecarts.length / 2)] - this.placement;
    this.placement += APPRENTISSAGE * e;
    const correction = Math.abs(e) < ZONE_CALME ? 0 : Math.max(-PAS_MAX, Math.min(PAS_MAX, GAIN_TEMPO * e));
    const suivi = Math.min(this.base * (1 + LIBERTE), Math.max(this.base * (1 - LIBERTE), bpm / (1 + correction)));
    return { bpm: suivi, decalage: GAIN_PLACEMENT * e * duree };
  }
}
