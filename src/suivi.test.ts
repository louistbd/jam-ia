// Vérification du suivi de tempo : `npm test`. Un soliste simulé joue sur ses propres temps ; l'horloge du
// groupe les suit comme dans horloge.ts.
import { Suivi } from './suivi.ts';

let erreurs = 0;
const verifier = (ok: boolean, message: string) => {
  console.log(`${ok ? '✓' : '✗'} ${message}`);
  if (!ok) erreurs++;
};
let graine = 7;
const hasard = () => ((graine = (graine * 16807) % 2147483647) / 2147483647);

// tempoDuSoliste(k) : son tempo au k-ième temps ; il joue chaque temps avec un retard fixe et un peu d'imprécision.
function jouer(tempoDuSoliste: (k: number) => number, retard: number, temps = 96, flou = 0.02) {
  const suivi = new Suivi(120);
  let bpm = 120, prochain = 0, soliste = 0;
  const entendus: number[] = [], attaques: [number, number][] = [];
  const ecarts: number[] = [];
  let bougeMax = 0;
  for (let k = 0; k < temps; k++) {
    // Le soliste a joué ce temps-ci (et ceux d'avant) ; l'horloge programme le suivant.
    attaques.push([soliste + retard + (hasard() - 0.5) * flou, 60]);
    soliste += 60 / tempoDuSoliste(k);
    entendus.push(prochain);
    ecarts.push(attaques[k][0] - prochain);
    const r = suivi.regler(bpm, entendus.slice(-4), attaques, prochain + 0.4 * (60 / bpm));
    if (k > 8) bougeMax = Math.max(bougeMax, Math.abs(r.bpm - tempoDuSoliste(k)));
    bpm = r.bpm;
    prochain += 60 / bpm + r.decalage;
  }
  // Sur les 16 derniers temps : où tombe le soliste par rapport au groupe, et de combien cela varie.
  const fin = ecarts.slice(-16);
  const moyen = fin.reduce((a, b) => a + b, 0) / fin.length;
  return { bpm, bougeMax, ecart: moyen, variation: Math.max(...fin.map((e) => Math.abs(e - moyen))) };
}

const stable = jouer(() => 120, 0.03);
verifier(Math.abs(stable.bpm - 120) < 1.5, `soliste régulier, un peu derrière le temps : le groupe reste à ${stable.bpm.toFixed(1)} (120)`);
// Un musicien réel n'est jamais pile : ± 25 ms autour du temps ne doivent pas faire bouger le tempo.
const flou = jouer(() => 120, 0.03, 96, 0.05);
verifier(flou.bougeMax < 1.5, `soliste régulier mais imprécis (± 25 ms) : le tempo du groupe reste à ± ${flou.bougeMax.toFixed(1)} BPM`);
const presse = jouer((k) => 120 + Math.min(12, k / 4), 0.03);
verifier(Math.abs(presse.bpm - 132) < 3 && Math.abs(presse.ecart) < 0.04 && presse.variation < 0.02,
  `soliste qui pousse de 120 à 132 : le groupe arrive à ${presse.bpm.toFixed(1)}, le soliste reste à ${(1000 * presse.ecart).toFixed(0)} ms du temps (± ${(1000 * presse.variation).toFixed(0)})`);
const traine = jouer((k) => 120 - Math.min(12, k / 4), -0.02);
verifier(Math.abs(traine.bpm - 108) < 3 && Math.abs(traine.ecart) < 0.04 && traine.variation < 0.02,
  `soliste qui ralentit de 120 à 108 : le groupe arrive à ${traine.bpm.toFixed(1)}, le soliste reste à ${(1000 * traine.ecart).toFixed(0)} ms du temps (± ${(1000 * traine.variation).toFixed(0)})`);
const muet = new Suivi(120).regler(120, [0, 0.5], [], 1);
verifier(muet.bpm === 120 && muet.decalage === 0, 'sans note du soliste, rien ne bouge');

if (erreurs) process.exit(1);
