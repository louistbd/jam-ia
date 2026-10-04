import { Horloge } from './horloge';
import { Batterie, type Intensite } from './batterie';
import { Ecoute } from './ecoute';

const NOMS = ['Do', 'Do♯', 'Ré', 'Mi♭', 'Mi', 'Fa', 'Fa♯', 'Sol', 'Sol♯', 'La', 'Si♭', 'Si'];
const SIXTE_MAJEURE = 9; // l'alto lit une sixte majeure au-dessus du son réel

const noteJouee = document.querySelector<HTMLElement>('#note-jouee')!;
const jaugeMicro = document.querySelector<HTMLMeterElement>('#jauge-micro')!;
const jaugeIntensite = document.querySelector<HTMLMeterElement>('#jauge-intensite')!;
const affichageDensite = document.querySelector<HTMLElement>('#densite')!;
const tempo = document.querySelector<HTMLInputElement>('#tempo')!;
const affichageBpm = document.querySelector<HTMLElement>('#bpm')!;
const marche = document.querySelector<HTMLButtonElement>('#marche')!;
const boutonsIntensite = document.querySelectorAll<HTMLButtonElement>('.intensite button');

let ctx: AudioContext | null = null;
let ecoute: Ecoute | null = null;
let session: { horloge: Horloge; batterie: Batterie; volume: GainNode } | null = null;
let intensite: Intensite = 2;

tempo.oninput = () => (affichageBpm.textContent = tempo.value);

boutonsIntensite.forEach((bouton) => {
  bouton.onclick = () => {
    intensite = Number(bouton.dataset.niveau) as Intensite;
    boutonsIntensite.forEach((b) => b.classList.toggle('actif', b === bouton));
    if (session) session.batterie.intensite = intensite;
  };
});

marche.onclick = async () => {
  if (session) {
    // Arrêt : on coupe l'horloge et on éteint en douceur ce qui était déjà programmé.
    session.horloge.arreter();
    session.volume.gain.setTargetAtTime(0, ctx!.currentTime, 0.02);
    session = null;
  } else {
    ctx ??= new AudioContext({ latencyHint: 'interactive' });
    await ctx.resume();
    if (!ecoute) {
      try {
        ecoute = await Ecoute.creer(ctx);
      } catch {
        alert("Le micro n'est pas accessible. Autorise-le dans Chrome puis réessaie.");
        return;
      }
      requestAnimationFrame(afficher);
    }
    ecoute.dureeMesure = (4 * 60) / Number(tempo.value);
    const volume = ctx.createGain();
    volume.gain.value = 0.8;
    volume.connect(ctx.destination);
    const batterie = new Batterie(ctx, volume);
    batterie.intensite = intensite;
    const horloge = new Horloge(ctx, Number(tempo.value), (n, heure, duree) =>
      batterie.jouerTemps(n, heure, duree),
    );
    horloge.demarrer();
    session = { horloge, batterie, volume };
  }
  // Le tempo ne change pas pendant la session.
  tempo.disabled = session !== null;
  marche.textContent = session ? 'Arrêter' : 'Démarrer';
  marche.classList.toggle('joue', session !== null);
};

// Affichage seulement : la note est transposée pour l'alto, en notation internationale (Do4 = do du milieu du piano).
function afficher() {
  const e = ecoute!;
  if (e.note !== null) {
    const ecrite = e.note + SIXTE_MAJEURE;
    noteJouee.textContent = NOMS[ecrite % 12] + (Math.floor(ecrite / 12) - 1);
  }
  jaugeMicro.value = Math.max(0, (20 * Math.log10(e.niveau) + 60) / 60);
  jaugeIntensite.value = e.intensite;
  affichageDensite.textContent = String(e.densite);
  requestAnimationFrame(afficher);
}
