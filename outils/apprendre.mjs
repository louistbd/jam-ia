// Apprend, sur la Weimar Jazz Database (456 solos de jazz transcrits), ce que les musiciens de l'app
// savent du jazz :
// 1. ce qu'un soliste joue sur chaque type d'accord : pour reconnaître l'accord dans les notes du sax ;
// 2. comment les accords s'enchaînent d'une mesure à l'autre : pour anticiper ;
// 3. où tombent les accords dans une tonalité ;
// 4. comment les contrebassistes marchent et approchent un nouvel accord.
// Puis mesure, sur des solos que le modèle n'a pas vus, combien d'accords il reconnaît et devine.
//
// Usage : node outils/apprendre.mjs chemin/vers/wjazzd.db
// Écrit src/modeles/jazz.json (données dérivées de la WJazzD, licence ODbL 1.0 : voir src/modeles/LISEZMOI.md).
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { ACCORDS, GAMMES, Harmonie } from '../src/harmonie.ts';
import { lireSolos } from './wjazzd.mjs';

const TYPES = Object.keys(ACCORDS);
const FAMILLE = { maj7: 'maj', 6: 'maj', 7: 'dom', '7sus4': 'dom', m7: 'min', m6: 'min', 'm(maj7)': 'min', 'm7♭5': 'demi', dim7: 'dim' };
const PAS = 25; // intervalles de -12 à +12
const zeros = (n) => new Array(n).fill(0);
const log = (p) => Math.round(Math.log(p) * 100) / 100;

// Mesures d'un solo : accord du 1er temps, accord du 3e temps, notes de la mesure.
function mesuresDe(solo) {
  const parMesure = new Map();
  for (const t of solo.temps) {
    if (t.mesure < 1) continue;
    if (!parMesure.has(t.mesure)) parMesure.set(t.mesure, []);
    parMesure.get(t.mesure).push(t);
  }
  return [...parMesure.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([numero, temps]) => ({
      numero,
      un: temps.find((t) => t.temps === 0)?.accord ?? null,
      trois: temps.find((t) => t.temps === 2)?.accord ?? null,
      temps,
    }));
}

const meme = (a, b) => a && b && a.fondamentale === b.fondamentale && a.type === b.type;
// Place d'une note : 0 entre les temps, 1 sur un temps faible (2e, 4e), 2 sur un temps fort (1er, 3e).
const place = (n, t) => (n.onset - t.onset < 0.15 * t.duree ? (t.temps % 2 === 0 ? 2 : 1) : 0);

function apprendre(solos) {
  const emission = Object.fromEntries(TYPES.map((t) => [t, [zeros(12), zeros(12), zeros(12)]])); // par place de la note
  const enchainements = Object.fromEntries(TYPES.map((t) => [t, zeros(12 * TYPES.length)]));
  const tonalites = { maj: zeros(12 * TYPES.length), min: zeros(12 * TYPES.length) };
  const approches = zeros(PAS);
  const pas = zeros(PAS);
  let mesures = 0, coupees = 0;
  for (const solo of solos) {
    const T = solo.temps;
    for (const t of T) {
      if (!t.accord) continue;
      for (const n of t.notes) {
        const rel = (n.pitch - t.accord.fondamentale + 120) % 12;
        emission[t.accord.type][place(n, t)][rel] += Math.min(2, n.duree / t.duree);
      }
    }
    const M = mesuresDe(solo);
    M.forEach((m, k) => {
      if (!m.un) return;
      mesures++;
      if (m.trois && !meme(m.un, m.trois)) coupees++;
      if (solo.tonalite) {
        const rel = (m.un.fondamentale - solo.tonalite.tonique + 12) % 12;
        tonalites[solo.tonalite.mode][rel * TYPES.length + TYPES.indexOf(m.un.type)]++;
      }
      const suivante = M[k + 1];
      if (suivante && suivante.numero === m.numero + 1 && suivante.un) {
        const de = m.trois ?? m.un;
        const delta = (suivante.un.fondamentale - de.fondamentale + 12) % 12;
        enchainements[de.type][delta * TYPES.length + TYPES.indexOf(suivante.un.type)]++;
      }
    });
    // Contrebasse : pas dans un même accord, et approche d'un nouvel accord quand la basse arrive sur sa fondamentale.
    for (let i = 1; i < T.length - 1; i++) {
      const [a, b, c] = [T[i - 1], T[i], T[i + 1]];
      if (a.basse === null || b.basse === null || !a.accord || !b.accord) continue;
      const d = Math.max(-12, Math.min(12, b.basse - a.basse));
      if (!meme(a.accord, b.accord)) {
        if ((b.basse - b.accord.fondamentale + 120) % 12 === 0) approches[a.basse - b.basse + 12 >= 0 && a.basse - b.basse <= 12 ? a.basse - b.basse + 12 : 12]++;
      } else if (c.accord && meme(b.accord, c.accord)) pas[d + 12]++;
    }
  }
  const normaliser = (t, alpha) => {
    const total = t.reduce((s, x) => s + x, 0) + alpha * t.length;
    return t.map((x) => log((x + alpha) / total));
  };
  return {
    emission: Object.fromEntries(TYPES.map((t) => [t, emission[t].map((ligne) => normaliser(ligne, 0.5))])),
    enchainements: Object.fromEntries(TYPES.map((t) => [t, normaliser(enchainements[t], 0.1)])),
    tonalites: { maj: normaliser(tonalites.maj, 0.2), min: normaliser(tonalites.min, 0.2) },
    basse: { approches: normaliser(approches, 1), pas: normaliser(pas, 1) },
    changementAuMilieu: Math.round((coupees / mesures) * 1000) / 1000,
  };
}

// ---------- Évaluation sur des solos jamais vus ----------

const TOUS = Array.from({ length: 12 }, (_, f) => TYPES.map((type) => ({ fondamentale: f, type }))).flat();

// Accord le plus probable pour les notes d'une mesure, selon le modèle appris.
function reconnaitre(modele, notes, tonalite, precedent) {
  let meilleur = null, max = -Infinity;
  for (const a of TOUS) {
    let s = 0;
    for (const n of notes) s += n.poids * modele.emission[a.type][n.place][(n.pitch - a.fondamentale + 120) % 12];
    if (tonalite) s += modele.tonalites[tonalite.mode][((a.fondamentale - tonalite.tonique + 12) % 12) * TYPES.length + TYPES.indexOf(a.type)];
    if (precedent) s += modele.enchainements[precedent.type][((a.fondamentale - precedent.fondamentale + 12) % 12) * TYPES.length + TYPES.indexOf(a.type)];
    if (s > max) [max, meilleur] = [s, a];
  }
  return meilleur;
}

// Le même exercice avec le cerveau écrit à la main de la version précédente (règles réglées à l'oreille),
// conservé ici tel quel pour la comparaison.
function reconnaitreALaMain(notes, tonalite) {
  const poids = zeros(12);
  for (const n of notes) poids[n.pitch % 12] += n.secondes;
  const total = poids.reduce((s, x) => s + x, 0);
  const somme = (t) => t.reduce((a, b) => a + b, 0);
  const gamme = tonalite && GAMMES[tonalite.mode === 'maj' ? 'majeur' : 'mineur'].notes.map((n) => (tonalite.tonique + n) % 12);
  let meilleur = null, max = -Infinity;
  for (const a of TOUS) {
    const def = ACCORDS[a.type];
    const notesA = def.notes.map((n) => (a.fondamentale + n) % 12);
    const dedans = somme(notesA.map((n) => poids[n]));
    const tensions = somme(def.tensions.map((n) => poids[(a.fondamentale + n) % 12]));
    const carac = somme(def.notes.filter((n) => ![0, 6, 7].includes(n)).map((n) => poids[(a.fondamentale + n) % 12]));
    let s = (dedans + 0.3 * poids[a.fondamentale] + 0.3 * carac - 0.2 * tensions - 0.8 * (total - dedans - tensions)) / total + def.priorite;
    if (gamme && notesA.every((n) => gamme.includes(n))) s += 0.15;
    if (tonalite && a.fondamentale === tonalite.tonique) s += 0.1;
    if (s > max) [max, meilleur] = [s, a];
  }
  return meilleur;
}

// Ce que fait le groupe en mode Jam : sur le 4e temps, choisir l'accord de la mesure suivante
// d'après les notes de la mesure en cours, alors qu'il joue l'accord en cours. On compare au vrai accord.
function decisionJam(solos) {
  let bons = 0, total = 0;
  for (const solo of solos) {
    if (!solo.tonalite) continue;
    const M = mesuresDe(solo);
    const h = new Harmonie();
    h.gamme = { tonique: solo.tonalite.tonique, type: solo.tonalite.mode === 'maj' ? 'majeur' : 'mineur' };
    for (let k = 1; k + 1 < M.length; k++) {
      const [avant, m, suivante] = [M[k - 1], M[k], M[k + 1]];
      if (!m.un || !suivante.un || suivante.numero !== m.numero + 1) continue;
      const resume = (mesure) => {
        const poids = zeros(12), parPlace = [zeros(12), zeros(12), zeros(12)];
        for (const t of mesure.temps.filter((t) => t.temps < 3)) // le choix se fait avant le 4e temps
          for (const n of t.notes) {
            const p = Math.min(2 * t.duree, n.duree);
            poids[n.pitch % 12] += p;
            parPlace[place(n, t)][n.pitch % 12] += p / t.duree;
          }
        return { numero: mesure.numero, debut: 0, poids, parPlace, accord: null };
      };
      h.mesures = [resume(avant), resume(m)];
      const choisi = h.accordSuivant(m.trois ?? m.un);
      total++;
      if (meme(choisi, suivante.un)) bons++;
    }
  }
  return Math.round((1000 * bons) / total) / 10;
}

function evaluer(modele, solos) {
  const score = { aLaMain: [0, 0, 0], appris: [0, 0, 0], apprisContexte: [0, 0, 0], n: 0 };
  const devine = { memeAccord: 0, appris: 0, apprisTop3: 0, n: 0 };
  const noter = (cle, prevu, vrai) => {
    if (!prevu) return;
    if (prevu.fondamentale !== vrai.fondamentale) return;
    score[cle][2]++;
    if (FAMILLE[prevu.type] === FAMILLE[vrai.type]) score[cle][1]++;
    if (prevu.type === vrai.type) score[cle][0]++;
  };
  for (const solo of solos) {
    const M = mesuresDe(solo);
    let precedent = null;
    M.forEach((m, k) => {
      // Reconnaître : mesures à un seul accord, où le soliste joue au moins un temps de notes.
      const notes = m.temps.flatMap((t) =>
        t.notes.map((n) => ({ pitch: n.pitch, place: place(n, t), poids: Math.min(2, n.duree / t.duree), secondes: Math.min(2 * t.duree, n.duree) })),
      );
      const unSeul = m.un && (!m.trois || meme(m.un, m.trois));
      if (unSeul && notes.reduce((s, n) => s + n.poids, 0) >= 1) {
        score.n++;
        noter('aLaMain', reconnaitreALaMain(notes, solo.tonalite), m.un);
        noter('appris', reconnaitre(modele, notes, solo.tonalite, null), m.un);
        const p = reconnaitre(modele, notes, solo.tonalite, precedent);
        noter('apprisContexte', p, m.un);
        precedent = p;
      } else precedent = m.trois ?? m.un ?? precedent;
      // Deviner l'accord de la mesure suivante à partir de l'accord en cours (sans entendre la suite).
      const suivante = M[k + 1];
      const de = m.trois ?? m.un;
      if (de && suivante?.un && suivante.numero === m.numero + 1) {
        devine.n++;
        if (meme(de, suivante.un)) devine.memeAccord++;
        const classes = TOUS.map((a) => ({
          a,
          s: modele.enchainements[de.type][((a.fondamentale - de.fondamentale + 12) % 12) * TYPES.length + TYPES.indexOf(a.type)] +
            (solo.tonalite ? modele.tonalites[solo.tonalite.mode][((a.fondamentale - solo.tonalite.tonique + 12) % 12) * TYPES.length + TYPES.indexOf(a.type)] : 0),
        })).sort((x, y) => y.s - x.s);
        if (meme(classes[0].a, suivante.un)) devine.appris++;
        if (classes.slice(0, 3).some((c) => meme(c.a, suivante.un))) devine.apprisTop3++;
      }
    });
  }
  const pc = (x, n) => Math.round((1000 * x) / n) / 10;
  return {
    reconnaissance: Object.fromEntries(['aLaMain', 'appris', 'apprisContexte'].map((c) => [c, { accordExact: pc(score[c][0], score.n), bonneFamille: pc(score[c][1], score.n), bonneFondamentale: pc(score[c][2], score.n) }])),
    mesuresTestees: score.n,
    anticipation: { memeAccord: pc(devine.memeAccord, devine.n), appris: pc(devine.appris, devine.n), apprisTop3: pc(devine.apprisTop3, devine.n), enchainementsTestes: devine.n },
  };
}

const ecrire = (modele, evaluation) => {
  fs.mkdirSync('src/modeles', { recursive: true });
  fs.writeFileSync(
    'src/modeles/jazz.json',
    JSON.stringify({
      source: 'Weimar Jazz Database 2.1 (Jazzomat Research Project), licence ODbL 1.0 ; modèle dérivé sous la même licence',
      types: TYPES,
      evaluation,
      ...modele,
    }),
  );
};

const solos = lireSolos(process.argv[2]);
const test = solos.filter((s) => s.melid % 5 === 0);
const entrainement = solos.filter((s) => s.melid % 5 !== 0);

if (process.argv[3] === '--jam') {
  // Processus séparé : l'app (src/harmonie.ts) charge ici le modèle appris sans les solos de test.
  console.log(JSON.stringify(decisionJam(test)));
} else {
  ecrire(apprendre(entrainement), null);
  const evaluation = evaluer(apprendre(entrainement), test);
  // Le cerveau du mode Jam tel qu'il tourne dans l'app, avec le modèle appris sans les solos de test.
  evaluation.decisionJam = JSON.parse(execFileSync(process.execPath, [process.argv[1], process.argv[2], '--jam'], { encoding: 'utf8' }));
  console.log(`Entraînement : ${entrainement.length} solos ; test : ${test.length} solos jamais vus.`);
  console.log(JSON.stringify(evaluation, null, 2));
  ecrire(apprendre(solos), { ...evaluation, solosEntrainement: entrainement.length, solosTest: test.length });
  console.log(`Modèle écrit : src/modeles/jazz.json (${fs.statSync('src/modeles/jazz.json').size} octets)`);
}
