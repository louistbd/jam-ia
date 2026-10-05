import { Horloge } from './horloge';
import { Batterie, type Intensite } from './batterie';
import { Ecoute } from './ecoute';

const NOMS = ['Do', 'Do♯', 'Ré', 'Mi♭', 'Mi', 'Fa', 'Fa♯', 'Sol', 'Sol♯', 'La', 'Si♭', 'Si'];
const SIXTE_MAJEURE = 9; // l'alto lit une sixte majeure au-dessus du son réel

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const noteJouee = $('note-jouee');
const jaugeMicro = $('jauge-micro');
const jaugeIntensite = $('jauge-intensite');
const jaugeDensite = $('jauge-densite');
const affichageDensite = $('densite');
const tempo = $<HTMLInputElement>('tempo');
const affichageBpm = $('bpm');
const marche = $<HTMLButtonElement>('marche');
const boutonsIntensite = document.querySelectorAll<HTMLButtonElement>('.intensite button');

let ctx: AudioContext | null = null;
let ecoute: Ecoute | null = null;
let session: { horloge: Horloge; batterie: Batterie; volume: GainNode } | null = null;
let intensite: Intensite = 2;

tempo.oninput = () => (affichageBpm.innerHTML = `${tempo.value} <small>bpm</small>`);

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
    session.volume.gain.setTargetAtTime(0, ctx!.currentTime, 0.05);
    session = null;
  } else {
    marche.disabled = true;
    marche.textContent = 'Chargement…';
    ctx ??= new AudioContext({ latencyHint: 'interactive' });
    await ctx.resume();
    if (!ecoute) {
      try {
        ecoute = await Ecoute.creer();
      } catch {
        alert("Le micro n'est pas accessible. Autorise-le dans le navigateur puis réessaie.");
        marche.disabled = false;
        marche.textContent = 'Démarrer';
        return;
      }
      requestAnimationFrame(afficher);
    }
    ecoute.dureeMesure = (4 * 60) / Number(tempo.value);
    const volume = ctx.createGain();
    volume.gain.value = 0.9;
    volume.connect(ctx.destination);
    const batterie = await Batterie.creer(ctx, volume);
    batterie.intensite = intensite;
    const horloge = new Horloge(ctx, Number(tempo.value), (n, heure, duree) =>
      batterie.jouerTemps(n, heure, duree),
    );
    horloge.demarrer();
    session = { horloge, batterie, volume };
    marche.disabled = false;
  }
  // Le tempo ne change pas pendant la session.
  tempo.disabled = session !== null;
  marche.textContent = session ? 'Arrêter' : 'Démarrer';
  marche.classList.toggle('joue', session !== null);
};

// Affichage seulement : la note est transposée pour l'alto, en notation internationale (Do4 = do du milieu du piano).
// La dernière note reste affichée (grisée) pendant les silences.
function afficher() {
  const e = ecoute!;
  if (e.note !== null) {
    const ecrite = e.note + SIXTE_MAJEURE;
    noteJouee.textContent = NOMS[ecrite % 12] + (Math.floor(ecrite / 12) - 1);
  }
  noteJouee.classList.toggle('muette', e.note === null);
  jaugeMicro.style.width = `${100 * Math.max(0, (20 * Math.log10(e.niveau) + 60) / 60)}%`;
  jaugeIntensite.style.width = `${100 * e.intensite}%`;
  jaugeDensite.style.width = `${100 * Math.min(1, e.densite / 8)}%`;
  affichageDensite.textContent = String(e.densite);
  requestAnimationFrame(afficher);
}
