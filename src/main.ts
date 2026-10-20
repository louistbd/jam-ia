import { Horloge } from './horloge';
import type { Intensite } from './batterie';
import { ConduiteGrille, ConduiteJam } from './conduite';
import { Ecoute } from './ecoute';
import { STYLES, genererGrille, type Grille, type StyleGrille } from './grilles';
import { Groupe, type SonDeTrompette } from './groupe';
import { Harmonie, degreDansGamme, fonctionDansAccord, placeDansAccord, type Accord, type Gamme } from './harmonie';
import { INSTRUMENTS } from './instruments';
import { Journal } from './journal';
import { STANDARDS, grilleDuStandard } from './standards';
import { comprendre, reglage, repondre } from './assistant';
import { armure, nomAccord, nomGamme, nomNote, notesGamme, reglerTransposition, texteArmure, transposition } from './notation';

const TEMPO_MIN = 60;
const TEMPO_MAX = 240;
const TONALITES_ECRITES = ['Do', 'Ré♭', 'Ré', 'Mi♭', 'Mi', 'Fa', 'Fa♯', 'Sol', 'La♭', 'La', 'Si♭', 'Si'];

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const activer = (boutons: NodeListOf<HTMLButtonElement>, choix: HTMLButtonElement) => boutons.forEach((b) => {
  b.classList.toggle('actif', b === choix);
  b.setAttribute('aria-pressed', String(b === choix));
});

// Les réglages restent à portée de main sans prendre la place de la musique.
document.querySelectorAll<HTMLButtonElement>('[data-dialogue]').forEach((b) => {
  b.onclick = () => $<HTMLDialogElement>(b.dataset.dialogue!).showModal();
});
document.querySelectorAll<HTMLButtonElement>('[data-fermer]').forEach((b) => {
  b.onclick = () => b.closest('dialog')!.close();
});
document.querySelectorAll('dialog').forEach((dialogue) => {
  dialogue.onclick = (e) => {
    if (e.target !== dialogue) return;
    const r = dialogue.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) dialogue.close();
  };
});

function afficherCurseur(curseur: HTMLInputElement) {
  curseur.style.setProperty('--progression', `${100 * (Number(curseur.value) - Number(curseur.min)) / (Number(curseur.max) - Number(curseur.min))}%`);
  const valeur = curseur.nextElementSibling;
  if (valeur instanceof HTMLOutputElement) valeur.value = `${curseur.value} %`;
}
document.querySelectorAll<HTMLInputElement>('input[type=range]').forEach((curseur) => {
  afficherCurseur(curseur);
  curseur.addEventListener('input', () => afficherCurseur(curseur));
});

const points = document.querySelectorAll<HTMLElement>('.point');
const boutonsIntensite = document.querySelectorAll<HTMLButtonElement>('#intensite-batterie button');
const boutonsMode = document.querySelectorAll<HTMLButtonElement>('.modes button');
const tempo = $<HTMLInputElement>('tempo');
const accel = $<HTMLInputElement>('accel');
const accelPas = $<HTMLSelectElement>('accel-pas');
const accelMesures = $<HTMLSelectElement>('accel-mesures');
const styleGrille = $<HTMLSelectElement>('style-grille');
const tonaliteGrille = $<HTMLSelectElement>('tonalite-grille');
const marche = $<HTMLButtonElement>('marche');
const MUSICIENS = ['batterie', 'contrebasse', 'piano', 'trompette'] as const; // ceux du groupe, chacun avec son volume

type Mode = 'jam' | 'grille' | 'seul';
let mode: Mode = 'jam';
let grille: Grille | null = null; // grille affichée (et jouée au prochain démarrage)
let ctx: AudioContext | null = null;
let ecoute: Ecoute | null = null;
// groupe : null en mode Seul (personne ne joue avec toi).
let session: { horloge: Horloge; groupe: Groupe | null; sortie: GainNode; journal: Journal } | null = null;
let conduite: ConduiteJam | ConduiteGrille | null = null; // reste affichée après l'arrêt
let bpm = 120;
let intensite: Intensite | 'auto' = 'auto';
let tempsProgrammes: { n: number; heure: number }[] = []; // pour allumer les points au bon moment
let tempsEntendu = -1;
let tempsProgramme = -1; // dernier temps confié aux musiciens (un peu en avance sur ce qu'on entend)
const mesureEntendue = () => Math.floor(tempsEntendu / 4) + 1;

// ---------- Tempo ----------

function changerTempo(v: number) {
  bpm = Math.round(Math.min(TEMPO_MAX, Math.max(TEMPO_MIN, v)));
  tempo.value = String(bpm);
  afficherCurseur(tempo);
  $('bpm').textContent = String(bpm);
  if (session) session.horloge.regler(bpm); // pris en compte dès le temps suivant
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

// ---------- Instrument ----------

// Tout est calculé en son réel ; l'instrument change l'affichage (transposition) et la tessiture écoutée.
const choixInstrument = $<HTMLSelectElement>('instrument');
for (const [cle, { nom }] of Object.entries(INSTRUMENTS)) choixInstrument.add(new Option(nom, cle));
function reglerInstrument() {
  const instrument = INSTRUMENTS[choixInstrument.value];
  reglerTransposition(instrument.transposition);
  ecoute?.reglerInstrument(instrument);
  $('titre-note').textContent = `Note écrite · ${instrument.nom}`;
  try {
    localStorage.setItem('instrument', choixInstrument.value);
  } catch {}
}
try {
  const memorise = localStorage.getItem('instrument');
  if (memorise && INSTRUMENTS[memorise]) choixInstrument.value = memorise;
} catch {}
choixInstrument.onchange = reglerInstrument;
reglerInstrument();

// ---------- Mode et grille ----------

for (const [valeur, libelle] of Object.entries(STYLES)) styleGrille.add(new Option(libelle, valeur));
// Les standards, rangés par famille et par titre, avec le musicien qui les a écrits ou rendus célèbres.
const familles = new Map<string, HTMLOptGroupElement>();
for (const [cle, { nom, par, famille }] of Object.entries(STANDARDS).sort(([, a], [, b]) => a.nom.localeCompare(b.nom))) {
  if (!familles.has(famille)) familles.set(famille, Object.assign(document.createElement('optgroup'), { label: famille }));
  familles.get(famille)!.append(new Option(par ? `${nom} · ${par}` : nom, `standard:${cle}`));
}
for (const famille of ['Standards', 'Blues', 'Bebop : Charlie Parker', 'John Coltrane', 'Sonny Rollins', 'Rhythm changes', 'Modal, latin et soul']) {
  if (familles.has(famille)) styleGrille.append(familles.get(famille)!);
}
TONALITES_ECRITES.forEach((nom, ecrit) => tonaliteGrille.add(new Option(nom, String(ecrit))));

function nouvelleGrille() {
  const styles = Object.keys(STYLES) as StyleGrille[];
  const ecrit = tonaliteGrille.value === 'hasard' ? Math.floor(Math.random() * 12) : Number(tonaliteGrille.value);
  if (styleGrille.value.startsWith('standard:')) {
    // Un standard : dans sa tonalité habituelle, sauf si tu en choisis une.
    const cle = styleGrille.value.slice('standard:'.length);
    grille = grilleDuStandard(cle, tonaliteGrille.value === 'hasard' ? undefined : (ecrit - transposition + 120) % 12);
  } else {
    const style = styleGrille.value === 'hasard' ? styles[Math.floor(Math.random() * styles.length)] : (styleGrille.value as StyleGrille);
    grille = genererGrille(style, (ecrit - transposition + 120) % 12);
  }
  // En cours de jeu, elle commence au tour suivant, sans couper la musique.
  if (session && conduite instanceof ConduiteGrille) {
    conduite.changer(grille, Math.floor(tempsProgramme / 4) + 1);
    $('info-grille').textContent = 'Nouvelle grille prête : elle commence au prochain tour.';
  } else {
    $('info-grille').textContent = '';
  }
}

$('nouvelle-grille').onclick = nouvelleGrille;
styleGrille.onchange = () => {
  // Un standard arrive avec son tempo habituel (tu peux le changer ensuite).
  if (styleGrille.value.startsWith('standard:')) changerTempo(STANDARDS[styleGrille.value.slice('standard:'.length)].tempo);
  nouvelleGrille();
};
tonaliteGrille.onchange = nouvelleGrille;

boutonsMode.forEach((bouton) => {
  bouton.onclick = () => {
    mode = bouton.dataset.mode as Mode;
    activer(boutonsMode, bouton);
    document.body.dataset.jeu = mode;
    $('reglages-grille').hidden = mode !== 'grille';
    $('reglages-seul').hidden = mode !== 'seul';
    $('carte-groupe').hidden = mode === 'seul';
    $('aide-contrebasse').textContent = mode === 'grille' ? 'Entre après le décompte' : 'Entre quand la tonalité est stable';
    $('aide-piano').textContent = mode === 'grille' ? 'Entre après le décompte' : 'Entre deux mesures après';
    if (mode === 'grille' && !grille) nouvelleGrille();
    conduite = null;
  };
});

// ---------- Assistant ----------

// Tonalité annoncée en son réel, et ce qu'elle donne écrit pour ton instrument.
const NOMS_REELS = ['Do', 'Ré♭', 'Ré', 'Mi♭', 'Mi', 'Fa', 'Fa♯', 'Sol', 'La♭', 'La', 'Si♭', 'Si'];
const nomTon = (t: number) => (transposition % 12 ? `${NOMS_REELS[t]} (${TONALITES_ECRITES[(t + transposition) % 12]} écrit)` : NOMS_REELS[t]);

function demander(texte: string) {
  if (session) {
    $('reponse-assistant').textContent = 'Arrêtez d’abord le groupe pour changer de morceau.';
    return;
  }
  const d = comprendre(texte);
  $('reponse-assistant').textContent = repondre(d, nomTon);
  $('cest-parti').hidden = !(d.standard || d.style);
  if (!d.standard && !d.style) return;
  // Le réglage passe par le mode Grille : morceau ou style, tonalité écrite pour toi, tempo.
  const { jeu, tempo, tonique } = reglage(d);
  document.querySelector<HTMLButtonElement>('[data-mode=grille]')!.click();
  styleGrille.value = d.standard ? `standard:${d.standard}` : d.style!;
  tonaliteGrille.value = tonique === undefined ? 'hasard' : String((tonique + transposition) % 12);
  changerTempo(tempo);
  nouvelleGrille();
  grille!.jeu = jeu;
}

$<HTMLFormElement>('assistant').onsubmit = (e) => {
  e.preventDefault();
  demander($<HTMLInputElement>('demande').value);
};
document.querySelectorAll<HTMLButtonElement>('.assistant .suggestions button').forEach((b) => {
  b.onclick = () => {
    $<HTMLInputElement>('demande').value = b.textContent ?? '';
    demander(b.textContent ?? '');
  };
});
$('cest-parti').onclick = () => {
  $<HTMLDialogElement>('morceau').close();
  $('cest-parti').hidden = true;
  if (!session) marche.click();
};

// ---------- Groupe ----------

boutonsIntensite.forEach((bouton) => {
  bouton.onclick = () => {
    const niveau = bouton.dataset.niveau!;
    intensite = niveau === 'auto' ? 'auto' : (Number(niveau) as Intensite);
    activer(boutonsIntensite, bouton);
    if (session?.groupe) session.groupe.intensiteBatterie = intensite;
  };
});

$<HTMLSelectElement>('partage-solos').onchange = (e) => {
  if (session?.groupe) session.groupe.partageDesSolos = (e.target as HTMLSelectElement).value as Groupe['partageDesSolos'];
};
$<HTMLSelectElement>('entree-trompette').onchange = (e) => {
  if (session?.groupe) session.groupe.repondeur.entreeTrompette = Number((e.target as HTMLSelectElement).value);
};

$<HTMLInputElement>('suivre').onchange = (e) => {
  if (session && !(e.target as HTMLInputElement).checked) session.horloge.regler(bpm); // retour au tempo choisi
};

const volume = (musicien: (typeof MUSICIENS)[number]) => Number($<HTMLInputElement>(`volume-${musicien}`).value) / 100;
for (const musicien of MUSICIENS) {
  $(`volume-${musicien}`).oninput = () => session?.groupe?.reglerVolume(musicien, volume(musicien));
}

// Métronome du mode Seul : un petit clic, plus aigu sur le 1, programmé sur l'horloge audio.
function clic(heure: number, premier: boolean, sortie: AudioNode) {
  const oscillateur = ctx!.createOscillator();
  const gain = ctx!.createGain();
  oscillateur.frequency.value = premier ? 1600 : 1100;
  gain.gain.setValueAtTime(premier ? 0.12 : 0.06, heure);
  gain.gain.exponentialRampToValueAtTime(0.001, heure + 0.04);
  oscillateur.connect(gain).connect(sortie);
  oscillateur.start(heure);
  oscillateur.stop(heure + 0.05);
}

// Une piste audio de l'ordinateur, écoutée à la place du micro : pour entendre le groupe réagir sans jouer.
// Elle part juste après le décompte, programmée sur l'horloge audio comme le groupe.
let piste: File | null = null;
let sonPiste: AudioBuffer | null = null; // la piste décodée, au premier démarrage
let entreePiste: GainNode | null = null; // ce que l'écoute analyse
let ecoutePiste: GainNode | null = null; // ce que tu entends (son volume ne change pas ce que l'appli entend)
const volumePiste = $<HTMLInputElement>('volume-piste');
volumePiste.oninput = () => ecoutePiste?.gain.setTargetAtTime(Number(volumePiste.value) / 100, ctx!.currentTime, 0.02);
let lecture: AudioBufferSourceNode | null = null;
function choisirPiste(fichier: File | null) {
  if (session) return;
  piste = fichier;
  sonPiste = entreePiste = null;
  ecoute?.fermer();
  ecoute = null; // recréée au prochain démarrage, sur la bonne source
  $('nom-piste').textContent = fichier ? fichier.name.replace(/\.[^.]+$/, '') : 'Jouer sur une piste audio';
  $('sans-piste').hidden = volumePiste.hidden = !fichier;
  $('etat-micro').textContent = 'Micro inactif';
  $('etat-micro').classList.remove('actif');
}
$<HTMLInputElement>('piste').onchange = (e) => choisirPiste((e.target as HTMLInputElement).files?.[0] ?? null);
$('sans-piste').onclick = () => {
  $<HTMLInputElement>('piste').value = '';
  choisirPiste(null);
};

marche.onclick = async () => {
  if (session) {
    // Arrêt : on coupe l'horloge ; le groupe finit sur l'accord final au temps suivant et le laisse sonner,
    // puis tout s'éteint en douceur.
    session.horloge.arreter();
    const fin = (tempsProgrammes.at(-1)?.heure ?? ctx!.currentTime) + 60 / bpm;
    session.groupe?.finir(tempsProgramme + 1, fin);
    session.sortie.gain.setTargetAtTime(0, session.groupe ? fin + 3 : ctx!.currentTime, session.groupe ? 0.8 : 0.05);
    session.journal.enregistrer();
    ecoute!.journal = null;
    lecture?.stop();
    lecture = null;
    session = null;
    tempsProgrammes = [];
    tempsEntendu = tempsProgramme = -1;
    points.forEach((p) => p.classList.remove('actif'));
  } else {
    marche.disabled = true;
    marche.textContent = 'Chargement…';
    ctx ??= new AudioContext({ latencyHint: 'interactive' });
    await ctx.resume();
    if (!ecoute) {
      try {
        if (piste) {
          sonPiste = await ctx.decodeAudioData(await piste.arrayBuffer());
          entreePiste = ctx.createGain();
          ecoutePiste = ctx.createGain();
          ecoutePiste.gain.value = Number(volumePiste.value) / 100;
          ecoutePiste.connect(ctx.destination);
        }
        ecoute = await Ecoute.creer(ctx, entreePiste);
      } catch {
        alert(piste ? 'Cette piste ne se lit pas : essayez un fichier mp3 ou wav.' : 'Le micro n’est pas accessible. Autorisez-le dans le navigateur, puis réessayez.');
        marche.disabled = false;
        marche.textContent = 'Démarrer';
        return;
      }
      ecoute.reglerInstrument(INSTRUMENTS[choixInstrument.value]);
      $('etat-micro').textContent = piste ? 'Piste' : 'Micro actif';
      $('etat-micro').classList.add('actif');
    }
    // Chaque session repart de zéro. Jam : la batterie seule, puis le groupe entre quand ta gamme
    // est claire. Grille : une mesure de décompte, puis tout le groupe joue la grille en boucle.
    // Seul : personne ne joue, l'horloge marque seulement les mesures (et le métronome, si tu veux).
    const harmonie = (ecoute.harmonie = new Harmonie());
    ecoute.dureeMesure = 240 / bpm;
    conduite = mode === 'grille' ? new ConduiteGrille(grille!) : mode === 'jam' ? new ConduiteJam(harmonie) : null;
    $('info-grille').textContent = '';
    const sortie = ctx.createGain();
    const limiteur = ctx.createDynamicsCompressor(); // évite la saturation quand tout le monde joue fort
    limiteur.threshold.value = -6;
    sortie.connect(limiteur).connect(ctx.destination);
    const groupe = conduite ? await Groupe.creer(ctx, sortie, ecoute, conduite, $<HTMLSelectElement>('son-trompette').value as SonDeTrompette) : null;
    if (groupe) {
      groupe.intensiteBatterie = intensite;
      $('aide-batterie').textContent = groupe.batteur ? 'Batteur IA · installe le swing' : 'Le batteur IA n’a pas pu se charger : batteur de secours';
      for (const musicien of MUSICIENS) groupe.reglerVolume(musicien, volume(musicien));
      groupe.repondeur.entreeTrompette = Number($<HTMLSelectElement>('entree-trompette').value);
      // Sur une grille, le cerveau IA (s'il est là) ne prend que les solos du piano dans tes silences.
      if (conduite instanceof ConduiteGrille) {
        groupe.partageDesSolos = $<HTMLSelectElement>('partage-solos').value as Groupe['partageDesSolos'];
        const version = await groupe.brancherCerveau(conduite, bpm);
        if (version && version !== 'v0') $('aide-piano').textContent = `Accompagne · solos du cerveau IA ${version}`;
      }
    }
    // Journal de la session (ton oui du 13 octobre) : de quoi apprendre plus tard à jouer avec toi.
    const journal = new Journal({
      date: new Date().toISOString(), mode, instrument: choixInstrument.value, source: piste ? 'piste' : 'micro',
      grille: mode === 'grille' ? { style: grille!.style, tonique: grille!.gamme.tonique } : null,
      batteur: groupe?.batteur?.reseau.fiche.resultats ?? null,
    });
    ecoute.journal = journal;
    if (groupe) groupe.journal = journal;
    const metronome = $<HTMLInputElement>('metronome');
    const horloge = new Horloge(ctx, bpm, (n, heure, duree) => {
      // Le groupe suit ton tempo, sauf quand tu travailles l'accélération (le tempo est alors imposé).
      horloge.attaques = groupe && !accel.checked && $<HTMLInputElement>('suivre').checked ? ecoute!.notesJouees : null;
      if (groupe) {
        groupe.jouerTemps(n, heure, duree);
        // Le décompte se fait entendre comme le métronome du mode Seul : « 1, 2, 3, 4 ».
        if (conduite?.decompte(Math.floor(n / 4) + 1)) clic(heure, n % 4 === 0, sortie);
      } else {
        // Seul : une mesure de décompte (toujours au clic), puis ta mesure 1.
        if (n % 4 === 0 && n >= 4) harmonie.nouvelleMesure(Math.floor(n / 4), heure);
        if (metronome.checked || n < 4) clic(heure, n % 4 === 0, sortie);
      }
      // La piste part sur la mesure 1, juste après le décompte ; sa fin arrête la session.
      if (n === 4 && sonPiste && entreePiste) {
        lecture = ctx!.createBufferSource();
        lecture.buffer = sonPiste;
        lecture.connect(entreePiste);
        lecture.connect(ecoutePiste!);
        lecture.start(heure);
        lecture.onended = () => session && marche.click();
      }
      if (n % 64 === 63) journal.enregistrer(); // toutes les 16 mesures, au cas où l'onglet se ferme
      tempsProgrammes.push({ n, heure });
      tempsProgramme = n;
      // Accélération progressive : on monte au début de chaque bloc de mesures.
      if (accel.checked && n > 0 && n % (4 * Number(accelMesures.value)) === 0) changerTempo(bpm + Number(accelPas.value));
    });
    horloge.demarrer();
    session = { horloge, groupe, sortie, journal };
    marche.disabled = false;
  }
  $('avis').hidden = session === null;
  marche.textContent = session ? 'Arrêter' : 'Démarrer';
  marche.classList.toggle('joue', session !== null);
  boutonsMode.forEach((b) => (b.disabled = session !== null));
};

// Ton avis pendant le jeu, noté au journal sur le temps que tu entends.
function donnerAvis(aime: boolean) {
  if (!session) return;
  session.journal.avis(ctx!.currentTime, tempsEntendu, aime);
  const bouton = document.querySelector<HTMLElement>(`#avis [data-aime="${aime ? 1 : 0}"]`)!;
  bouton.classList.add('vu');
  requestAnimationFrame(() => requestAnimationFrame(() => bouton.classList.remove('vu')));
}
document.querySelectorAll<HTMLElement>('#avis button').forEach((b) => (b.onclick = () => donnerAvis(b.dataset.aime === '1')));

// Les commandes de jeu laissent les champs et les dialogues utiliser leur clavier.
document.addEventListener('click', (e) => {
  if (e.detail > 0 && e.target instanceof Element) (e.target.closest('button') as HTMLButtonElement | null)?.blur();
});
document.addEventListener('keydown', (e) => {
  if (document.querySelector('dialog[open]') || e.repeat) return;
  if (e.target instanceof HTMLSelectElement || e.target instanceof HTMLInputElement || e.target instanceof HTMLButtonElement) return;
  if (e.code === 'Space') {
    e.preventDefault();
    marche.click();
  } else if (e.code === 'KeyJ' || e.code === 'KeyN') {
    donnerAvis(e.code === 'KeyJ');
  } else if (!(e.target instanceof HTMLInputElement) && (e.code === 'ArrowUp' || e.code === 'ArrowDown')) {
    e.preventDefault();
    changerTempo(bpm + (e.code === 'ArrowUp' ? 1 : -1));
  }
});

// ---------- Affichage (tout est calculé en son réel ; nomNote et consorts écrivent pour l'alto) ----------

const TYPES_AFFICHES: Record<string, string> = { dorien: 'dorien (modal)' };
const nomsAccords = (accords: Accord[], gamme: Gamme | null) =>
  accords.map((a) => `<span>${nomAccord(a, gamme)}</span>`).join('');

function afficherMusicien(id: string, joue: boolean) {
  const musicien = $(id);
  musicien.classList.toggle('actif', joue);
  const texte = joue ? 'En jeu' : 'En attente';
  if (musicien.textContent !== texte) musicien.textContent = texte;
  musicien.setAttribute('aria-label', texte);
}

// couverture : part de tes notes récentes qui sont dans la gamme (null quand la gamme vient de la grille).
function afficherGamme(gamme: Gamme | null, titre: string, couverture: number | null) {
  $('titre-gamme').textContent = titre;
  $('tonalite').textContent = gamme ? nomGamme(gamme) : '–';
  $('couleur').textContent = gamme ? (TYPES_AFFICHES[gamme.type] ?? gamme.type) : '';
  $('tonalite').classList.toggle('muet', !gamme);
  const part = couverture === null ? '' : ` · <strong>${Math.round(100 * couverture)} %</strong> de vos notes`;
  $('armure').innerHTML = gamme ? `Armure : <strong>${texteArmure(armure(gamme))}</strong>${part}` : 'Jouez quelques phrases…';
  $('notes-gamme').innerHTML = gamme ? notesGamme(gamme).map((n) => `<span>${n}</span>`).join('') : '';
}

function afficherGrille(e: Ecoute | null) {
  const cases: string[] = [];
  if (mode === 'grille') {
    const pos = session && conduite instanceof ConduiteGrille ? conduite.position(mesureEntendue()) : null;
    const g = pos?.grille ?? (conduite instanceof ConduiteGrille ? conduite.grille : grille);
    if (!g) return;
    $('titre-grille').textContent = `Grille · ${g.nom ?? STYLES[g.style]}${g.jeu ? ` · ${g.jeu}` : ''}${pos ? ` · tour ${pos.tour}` : ''}`;
    g.mesures.forEach((m, i) => {
      const etat = pos?.mesure === i ? ' courante' : '';
      const section = g.sections.includes(i) && i > 0 ? ' section' : '';
      cases.push(`<div class="case${etat}${section}${m.length > 1 ? ' deux' : ''}"><small>${i + 1}</small><div>${nomsAccords(m, g.gamme)}</div></div>`);
    });
  } else if (mode === 'seul') {
    // Seul : les 16 dernières mesures, l'accord entendu en grand, sa certitude et le deuxième choix en dessous.
    $('titre-grille').textContent = 'Vos accords · les 16 dernières mesures';
    const gamme = e?.harmonie.gamme ?? null;
    const mesures = (e?.harmonie.mesures ?? []).slice(-16);
    for (let i = 0; i < 16; i++) {
      const m = mesures[i];
      const [premier, second] = m?.candidats ?? [];
      const etat = session && m?.numero === mesureEntendue() - 1 ? ' courante' : '';
      const detail = premier
        ? `sûr à ${Math.round(100 * premier.certitude)} %${second ? ` · sinon ${nomAccord(second.accord, gamme)}` : ''}`
        : m?.accord ? "pas assez de notes : l'accord d'avant" : '&nbsp;';
      cases.push(`<div class="case${etat}"><small>${m?.numero ?? '&nbsp;'}</small><div${m?.accord ? '' : ' class="muet"'}>${m?.accord ? nomAccord(m.accord, gamme) : '–'}</div><em>${detail}</em></div>`);
    }
  } else {
    // Jam : les 8 dernières mesures, l'accord du groupe en grand et celui que tu as joué en dessous ;
    // la mesure suivante en pointillé dès que le groupe l'a choisie.
    $('titre-grille').textContent = 'Le fil de la session · accords du groupe';
    const jam = conduite instanceof ConduiteJam ? conduite : null;
    const gamme = e?.harmonie.gamme ?? null;
    const mesures = (e?.harmonie.mesures ?? []).filter((m) => m.numero > 1).slice(-7).map((m) => ({ numero: m.numero, toi: m.accord })); // sans le décompte
    const suivante = mesureEntendue() + 1;
    if (session && jam?.accords.has(suivante) && !mesures.some((m) => m.numero === suivante)) mesures.push({ numero: suivante, toi: null });
    for (let i = 0; i < 8; i++) {
      const m = mesures[i];
      if (!m) {
        cases.push('<div class="case"><small>&nbsp;</small><div class="muet">–</div></div>');
        continue;
      }
      const duGroupe = [jam?.accords.get(m.numero), jam?.milieux.get(m.numero)].filter((a): a is Accord => !!a);
      const etat = !session ? '' : m.numero === mesureEntendue() ? ' courante' : m.numero > mesureEntendue() ? ' suivante' : '';
      const deux = duGroupe.length > 1 ? ' deux' : '';
      cases.push(`<div class="case${etat}${deux}"><small>${m.numero - 1}</small><div>${duGroupe.length ? nomsAccords(duGroupe, gamme) : '–'}</div><em>${m.toi ? `vous : ${nomAccord(m.toi, gamme)}` : '&nbsp;'}</em></div>`);
    }
  }
  $('grille').innerHTML = cases.join('');
  $('grille').style.setProperty('--lignes-grille', String(Math.ceil(cases.length / (mode === 'jam' ? 4 : 8))));
  $('grille').classList.toggle('grille-compacte', cases.length > 24); // 4 lignes et plus : le format serré, pour que deux accords tiennent dans une case
}

function afficher() {
  // Pulsation : on allume le point du temps qu'on entend en ce moment.
  if (ctx && session) {
    const entendu = ctx.getOutputTimestamp().contextTime || ctx.currentTime;
    while (tempsProgrammes.length && tempsProgrammes[0].heure <= entendu) {
      tempsEntendu = tempsProgrammes.shift()!.n;
      points.forEach((p, i) => p.classList.toggle('actif', i === tempsEntendu % 4));
    }
  }
  const enDecompte = session !== null && (conduite ? conduite.decompte(mesureEntendue()) : mesureEntendue() < 2); // une mesure de décompte, dans tous les modes
  const pos = conduite instanceof ConduiteGrille && session ? conduite.position(mesureEntendue()) : null;
  $('mesure').textContent = !session || tempsEntendu < 0 ? '–' : enDecompte ? 'Décompte' : String(pos ? pos.mesure + 1 : mesureEntendue() - 1); // la mesure 1 vient après le décompte
  $('etat-session').textContent = marche.disabled ? 'Chargement des instruments…' : session ? enDecompte ? 'Décompte' : 'Session en cours' : 'Prêt à jouer';
  $('etat-session').classList.toggle('actif', session !== null);
  if (session) $('bpm').textContent = String(Math.round(session.horloge.bpm)); // le tempo du groupe, qui te suit

  // Qui joue, et ce que le groupe attend.
  const jouent = session && conduite && !enDecompte ? conduite.jouent(mesureEntendue()) : { contrebasse: false, piano: false };
  afficherMusicien('joue-batterie', session !== null && mode !== 'seul');
  afficherMusicien('joue-contrebasse', jouent.contrebasse);
  afficherMusicien('joue-piano', jouent.piano);
  afficherMusicien('joue-trompette', session?.groupe?.repondeur.enJeu === 'trompette');
  $('joue-sax').classList.toggle('actif', ecoute?.note != null);
  const message = !session
    ? mode === 'jam'
      ? 'Un décompte, puis la batterie commence seule. Jouez : le groupe vous rejoint.'
      : mode === 'grille' ? 'Une mesure de décompte, puis le groupe entre.' : 'Un décompte, puis jouez : vos accords apparaissent mesure par mesure.'
    : enDecompte
      ? `Un, deux, trois, quatre… ${mode === 'grille' ? 'La grille commence' : mode === 'jam' ? 'La batterie part' : 'À vous'} à la mesure suivante.`
      : mode === 'seul'
        ? ecoute?.harmonie.gamme
          ? 'Votre jeu, mesure par mesure. Écoutez, explorez.'
          : 'Jouez quelques phrases pour trouver votre tonalité.'
      : mode === 'jam' && !jouent.piano
        ? ecoute?.harmonie.gamme
          ? 'Tonalité reconnue. La contrebasse entre, puis le piano.'
          : 'À vous de jouer. La contrebasse et le piano cherchent votre tonalité.'
        : session.groupe?.pianoEnSolo(mesureEntendue()) ? 'Solo du piano : écoutez-le, vous reprenez juste après.'
          : 'Le groupe vous accompagne. À vous de jouer.';
  if ($('etat-groupe').textContent !== message) $('etat-groupe').textContent = message;

  const e = ecoute;
  const grilleVue = conduite instanceof ConduiteGrille ? (pos?.grille ?? conduite.grille) : grille;
  const gamme = mode === 'grille' ? (grilleVue?.gamme ?? null) : (e?.harmonie.gamme ?? null);
  afficherGamme(
    gamme,
    mode === 'grille' ? 'Tonalité de la grille · notes écrites' : 'Votre tonalité · notes écrites',
    mode === 'grille' || !e ? null : e.harmonie.couverture(),
  );
  afficherGrille(e);

  if (e) {
    // La note, son degré dans la gamme et son rôle dans l'accord qui sonne ; sa couleur dit si elle
    // est dans l'accord (vert), une tension (orangé) ou étrangère (rouge).
    const accordDuGroupe = session && conduite ? conduite.accordAu(Math.max(0, tempsEntendu)) : null;
    const accord = accordDuGroupe ?? (mode !== 'grille' ? (e.harmonie.mesures.at(-1)?.accord ?? null) : null);
    if (e.note !== null) {
      $('note').textContent = nomNote(e.note, gamme);
      $('octave').textContent = String(Math.floor((e.note + transposition) / 12) - 1);
      const roles = [
        gamme && `<strong>${degreDansGamme(e.note, gamme)}</strong> de la gamme`,
        accord && `<strong>${fonctionDansAccord(e.note, accord)}</strong> de ${nomAccord(accord, gamme)}`,
      ];
      $('role-note').innerHTML = roles.filter(Boolean).join(' · ');
    }
    $('note').className = e.note === null ? 'muet' : accord ? `note-${placeDansAccord(e.note, accord)}` : '';
    $('historique').innerHTML = e.dernieresNotes.map((n) => `<span>${nomNote(n, gamme)}</span>`).join('');
    $('jauge-micro').style.width = `${100 * Math.max(0, (20 * Math.log10(e.niveau) + 60) / 60)}%`;
    $('jauge-intensite').style.width = `${100 * e.intensite}%`;
    $('jauge-densite').style.width = `${100 * Math.min(1, e.densite / 8)}%`;
    $('densite').textContent = String(e.densite);
  }
  requestAnimationFrame(afficher);
}
requestAnimationFrame(afficher);
