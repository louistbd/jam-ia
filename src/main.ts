import { Horloge } from './horloge';
import type { Intensite } from './batterie';
import { Ecoute } from './ecoute';
import { Groupe } from './groupe';
import { Harmonie, degreDansGamme, fonctionDansAccord } from './harmonie';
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
const marche = $<HTMLButtonElement>('marche');
const INSTRUMENTS = ['batterie', 'contrebasse', 'piano'] as const;

let ctx: AudioContext | null = null;
let ecoute: Ecoute | null = null;
let session: { horloge: Horloge; groupe: Groupe; sortie: GainNode } | null = null;
let groupe: Groupe | null = null; // reste affiché après l'arrêt
let bpm = 120;
let intensite: Intensite | 'auto' = 'auto';
let tempsProgrammes: { n: number; heure: number }[] = []; // pour allumer les points au bon moment
let mesureEntendue = 0;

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
    const niveau = bouton.dataset.niveau!;
    intensite = niveau === 'auto' ? 'auto' : (Number(niveau) as Intensite);
    boutonsIntensite.forEach((b) => b.classList.toggle('actif', b === bouton));
    if (session) session.groupe.intensiteBatterie = intensite;
  };
});

const volume = (instrument: (typeof INSTRUMENTS)[number]) => Number($<HTMLInputElement>(`volume-${instrument}`).value) / 100;
for (const instrument of INSTRUMENTS) {
  $(`volume-${instrument}`).oninput = () =>
    session?.groupe.reglerVolume(instrument, volume(instrument));
}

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
    // Chaque session repart de zéro : la batterie seule, puis le groupe entre quand ta gamme est claire.
    ecoute.harmonie = new Harmonie();
    ecoute.dureeMesure = 240 / bpm;
    const sortie = ctx.createGain();
    const limiteur = ctx.createDynamicsCompressor(); // évite la saturation quand tout le monde joue fort
    limiteur.threshold.value = -6;
    sortie.connect(limiteur).connect(ctx.destination);
    const nouveauGroupe = await Groupe.creer(ctx, sortie, ecoute);
    nouveauGroupe.intensiteBatterie = intensite;
    for (const instrument of INSTRUMENTS) nouveauGroupe.reglerVolume(instrument, volume(instrument));
    const horloge = new Horloge(ctx, bpm, (n, heure, duree) => {
      nouveauGroupe.jouerTemps(n, heure, duree);
      tempsProgrammes.push({ n, heure });
      // Accélération progressive : on monte au début de chaque bloc de mesures.
      if (accel.checked && n > 0 && n % (4 * Number(accelMesures.value)) === 0) {
        changerTempo(bpm + Number(accelPas.value));
      }
    });
    horloge.demarrer();
    session = { horloge, groupe: nouveauGroupe, sortie };
    groupe = nouveauGroupe;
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
      mesureEntendue = Math.floor(n / 4) + 1;
      $('mesure').textContent = String(mesureEntendue);
    }
  }
  const jouent = session && groupe ? groupe.jouent(mesureEntendue) : { contrebasse: false, piano: false };
  $('joue-batterie').classList.toggle('actif', session !== null);
  $('joue-contrebasse').classList.toggle('actif', jouent.contrebasse);
  $('joue-piano').classList.toggle('actif', jouent.piano);
  $('joue-sax').classList.toggle('actif', ecoute?.note != null);
  // Ce que le groupe attend, tant qu'il n'est pas au complet.
  const gammeTrouvee = ecoute?.harmonie.gamme;
  $('etat-groupe').textContent = !session || jouent.piano
    ? ''
    : !gammeTrouvee
      ? 'Joue quelques phrases : la contrebasse et le piano entrent dès que le groupe a reconnu ta gamme.'
      : 'Gamme reconnue : la contrebasse entre, le piano la suit deux mesures après.';

  if (ecoute) {
    const e = ecoute;
    // Tout est calculé en son réel ; nomNote et consorts écrivent pour l'alto.
    const { gamme, mesures } = e.harmonie;
    const accordEntendu = groupe?.accords.get(mesureEntendue) ?? mesures.at(-1)?.accord ?? null;
    if (e.note !== null) {
      $('note').textContent = nomNote(e.note, gamme);
      $('octave').textContent = String(Math.floor((e.note + ALTO) / 12) - 1);
      const roles = [
        gamme && `<strong>${degreDansGamme(e.note, gamme)}</strong> de la gamme`,
        accordEntendu && `<strong>${fonctionDansAccord(e.note, accordEntendu)}</strong> de ${nomAccord(accordEntendu, gamme)}`,
      ];
      $('role-note').innerHTML = roles.filter(Boolean).join(' · ');
    }
    $('note').classList.toggle('muet', e.note === null);
    $('historique').innerHTML = e.dernieresNotes.map((n) => `<span>${nomNote(n, gamme)}</span>`).join('');

    $('tonalite').textContent = gamme ? nomGamme(gamme) : '–';
    $('couleur').textContent = gamme?.type ?? '';
    $('tonalite').classList.toggle('muet', !gamme);
    $('armure').innerHTML = gamme ? `Armure : <strong>${texteArmure(armure(gamme))}</strong>` : 'Joue quelques phrases…';
    $('notes-gamme').innerHTML = gamme ? notesGamme(gamme).map((n) => `<span>${n}</span>`).join('') : '';

    // Grille : accord du groupe (en grand) et accord que tu as joué (en dessous),
    // mesure en cours encadrée, mesure suivante en pointillé dès que le groupe l'a choisie.
    const cases = mesures.slice(-7).map((m) => ({ numero: m.numero, toi: m.accord }));
    const suivante = mesureEntendue + 1;
    if (session && groupe?.accords.has(suivante) && !cases.some((c) => c.numero === suivante)) cases.push({ numero: suivante, toi: null });
    $('grille').innerHTML = Array.from({ length: 8 }, (_, i) => {
      const c = cases[i];
      if (!c) return '<div class="case"><small>&nbsp;</small><div class="muet">–</div></div>';
      const duGroupe = groupe?.accords.get(c.numero);
      const etat = !session ? '' : c.numero === mesureEntendue ? ' courante' : c.numero > mesureEntendue ? ' suivante' : '';
      return `<div class="case${etat}"><small>${c.numero}</small><div>${duGroupe ? nomAccord(duGroupe, gamme) : '–'}</div><em>${c.toi ? `toi : ${nomAccord(c.toi, gamme)}` : '&nbsp;'}</em></div>`;
    }).join('');

    $('jauge-micro').style.width = `${100 * Math.max(0, (20 * Math.log10(e.niveau) + 60) / 60)}%`;
    $('jauge-intensite').style.width = `${100 * e.intensite}%`;
    $('jauge-densite').style.width = `${100 * Math.min(1, e.densite / 8)}%`;
    $('densite').textContent = String(e.densite);
  }
  requestAnimationFrame(afficher);
}
requestAnimationFrame(afficher);
