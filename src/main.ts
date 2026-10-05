import { Horloge } from './horloge';
import { Batterie, type Intensite } from './batterie';
import { Ecoute } from './ecoute';
import { degreDansGamme, fonctionDansAccord } from './harmonie';
import { ALTO, armure, nomAccord, nomGamme, nomNote, notesGamme, texteArmure } from './notation';

const TEMPO_MIN = 60;
const TEMPO_MAX = 240;

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const points = document.querySelectorAll<HTMLElement>('.point');
const boutonsIntensite = document.querySelectorAll<HTMLButtonElement>('.segments button');
const tempo = $<HTMLInputElement>('tempo');
const accel = $<HTMLInputElement>('accel');
const accelPas = $<HTMLSelectElement>('accel-pas');
const accelMesures = $<HTMLSelectElement>('accel-mesures');
const volume = $<HTMLInputElement>('volume');
const marche = $<HTMLButtonElement>('marche');

let ctx: AudioContext | null = null;
let ecoute: Ecoute | null = null;
let session: { horloge: Horloge; batterie: Batterie; sortie: GainNode } | null = null;
let bpm = 120;
let intensite: Intensite = 2;
let tempsProgrammes: { n: number; heure: number }[] = []; // pour allumer les points au bon moment

function changerTempo(v: number) {
  bpm = Math.round(Math.min(TEMPO_MAX, Math.max(TEMPO_MIN, v)));
  tempo.value = String(bpm);
  $('bpm').textContent = String(bpm);
  if (session) session.horloge.bpm = bpm; // pris en compte dès le temps suivant
  if (ecoute) ecoute.dureeMesure = 240 / bpm;
}

tempo.oninput = () => changerTempo(Number(tempo.value));
$('moins').onclick = () => changerTempo(bpm - 1);
$('plus').onclick = () => changerTempo(bpm + 1);

// Tap : moyenne des derniers intervalles tapés ; une pause de plus de 2 s recommence.
let taps: number[] = [];
$('tap').onclick = () => {
  const t = performance.now();
  if (taps.length && t - taps[taps.length - 1] > 2000) taps = [];
  taps = [...taps, t].slice(-5);
  if (taps.length >= 2) changerTempo((60000 * (taps.length - 1)) / (t - taps[0]));
};

boutonsIntensite.forEach((bouton) => {
  bouton.onclick = () => {
    intensite = Number(bouton.dataset.niveau) as Intensite;
    boutonsIntensite.forEach((b) => b.classList.toggle('actif', b === bouton));
    if (session) session.batterie.intensite = intensite;
  };
});

volume.oninput = () => session?.sortie.gain.setTargetAtTime(Number(volume.value) / 100, ctx!.currentTime, 0.02);

marche.onclick = async () => {
  if (session) {
    // Arrêt : on coupe l'horloge et on éteint en douceur ce qui était déjà programmé.
    session.horloge.arreter();
    session.sortie.gain.setTargetAtTime(0, ctx!.currentTime, 0.05);
    session = null;
    tempsProgrammes = [];
    points.forEach((p) => p.classList.remove('actif'));
    $('mesure').textContent = '–';
  } else {
    marche.disabled = true;
    marche.textContent = 'Chargement…';
    ctx ??= new AudioContext({ latencyHint: 'interactive' });
    await ctx.resume();
    if (!ecoute) {
      try {
        ecoute = await Ecoute.creer(ctx);
      } catch {
        alert("Le micro n'est pas accessible. Autorise-le dans le navigateur puis réessaie.");
        marche.disabled = false;
        marche.textContent = 'Démarrer';
        return;
      }
      $('etat-micro').textContent = 'Micro actif';
      $('etat-micro').classList.add('actif');
    }
    ecoute.dureeMesure = 240 / bpm;
    ecoute.harmonie.oublierMesures();
    const harmonie = ecoute.harmonie;
    const sortie = ctx.createGain();
    sortie.gain.value = Number(volume.value) / 100;
    sortie.connect(ctx.destination);
    const batterie = await Batterie.creer(ctx, sortie);
    batterie.intensite = intensite;
    const horloge = new Horloge(ctx, bpm, (n, heure, duree) => {
      batterie.jouerTemps(n, heure, duree);
      tempsProgrammes.push({ n, heure });
      if (n % 4 === 0) harmonie.nouvelleMesure(n / 4 + 1, heure);
      // Accélération progressive : on monte au début de chaque bloc de mesures.
      if (accel.checked && n > 0 && n % (4 * Number(accelMesures.value)) === 0) {
        changerTempo(bpm + Number(accelPas.value));
      }
    });
    horloge.demarrer();
    session = { horloge, batterie, sortie };
    marche.disabled = false;
  }
  marche.textContent = session ? 'Arrêter' : 'Démarrer';
  marche.classList.toggle('joue', session !== null);
};

// Clavier : Espace pour démarrer/arrêter, flèches pour le tempo.
document.addEventListener('click', (e) => (e.target as HTMLElement).closest('button')?.blur());
document.addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLSelectElement) return;
  if (e.code === 'Space') {
    e.preventDefault();
    marche.click();
  } else if (!(e.target instanceof HTMLInputElement) && (e.code === 'ArrowUp' || e.code === 'ArrowDown')) {
    e.preventDefault();
    changerTempo(bpm + (e.code === 'ArrowUp' ? 1 : -1));
  }
});

function afficher() {
  // Pulsation : on allume le point du temps qu'on entend en ce moment.
  if (ctx && session) {
    const entendu = ctx.getOutputTimestamp().contextTime || ctx.currentTime;
    while (tempsProgrammes.length && tempsProgrammes[0].heure <= entendu) {
      const { n } = tempsProgrammes.shift()!;
      points.forEach((p, i) => p.classList.toggle('actif', i === n % 4));
      $('mesure').textContent = String(Math.floor(n / 4) + 1);
    }
  }

  if (ecoute) {
    const e = ecoute;
    // Tout est calculé en son réel ; nomNote et consorts écrivent pour l'alto.
    const { gamme, mesures } = e.harmonie;
    const accord = mesures.at(-1)?.accord ?? null;
    if (e.note !== null) {
      $('note').textContent = nomNote(e.note, gamme);
      $('octave').textContent = String(Math.floor((e.note + ALTO) / 12) - 1);
      const roles = [
        gamme && `<strong>${degreDansGamme(e.note, gamme)}</strong> de la gamme`,
        accord && `<strong>${fonctionDansAccord(e.note, accord)}</strong> de ${nomAccord(accord, gamme)}`,
      ];
      $('role-note').innerHTML = roles.filter(Boolean).join(' · ');
    }
    $('note').classList.toggle('muet', e.note === null);
    $('historique').innerHTML = e.dernieresNotes.map((n) => `<span>${nomNote(n, gamme)}</span>`).join('');

    if (gamme) {
      $('tonalite').textContent = nomGamme(gamme);
      $('couleur').textContent = gamme.type;
      $('tonalite').classList.remove('muet');
      $('armure').innerHTML = `Armure : <strong>${texteArmure(armure(gamme))}</strong>`;
      $('notes-gamme').innerHTML = notesGamme(gamme).map((n) => `<span>${n}</span>`).join('');
    }

    // Grille : les 8 dernières mesures, la mesure en cours encadrée.
    $('grille').innerHTML = Array.from({ length: 8 }, (_, i) => {
      const m = mesures[i];
      if (!m) return '<div class="case"><small>&nbsp;</small><div class="muet">–</div></div>';
      const courante = i === mesures.length - 1 && session ? ' courante' : '';
      return `<div class="case${courante}"><small>${m.numero}</small><div>${m.accord ? nomAccord(m.accord, gamme) : '–'}</div></div>`;
    }).join('');

    $('jauge-micro').style.width = `${100 * Math.max(0, (20 * Math.log10(e.niveau) + 60) / 60)}%`;
    $('jauge-intensite').style.width = `${100 * e.intensite}%`;
    $('jauge-densite').style.width = `${100 * Math.min(1, e.densite / 8)}%`;
    $('densite').textContent = String(e.densite);
  }
  requestAnimationFrame(afficher);
}
requestAnimationFrame(afficher);
