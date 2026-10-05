// Vérification rapide de la détection de tonalité : `npm test`.
// Joue des phrases simulées (5 ms par analyse, comme le worklet) et contrôle la tonalité trouvée.
import { Tonalite, type Cle } from './tonalite.ts';

const MESURE = 2; // s, à 120 bpm
const NOMS = ['Do', 'Ré♭', 'Ré', 'Mi♭', 'Mi', 'Fa', 'Fa♯', 'Sol', 'La♭', 'La', 'Si♭', 'Si'];
const nom = (c: Cle | null) => (c ? `${NOMS[c.tonique]} ${c.couleur}` : 'aucune');

// Phrases en degrés (demi-tons depuis la tonique) et durées en temps (0,5 s).
const PHRASES = {
  majeur: [[0, 1], [4, 0.5], [7, 0.5], [9, 0.5], [7, 0.5], [4, 1], [2, 0.5], [5, 0.5], [4, 0.5], [2, 0.5], [11, 0.5], [0, 1.5], [null, 0.5]],
  mineur: [[0, 1], [3, 0.5], [7, 0.5], [8, 0.5], [7, 0.5], [3, 1], [2, 0.5], [5, 0.5], [3, 0.5], [2, 0.5], [11, 0.5], [0, 1.5], [null, 0.5]],
  blues: [[0, 1], [3, 0.5], [5, 0.5], [6, 0.5], [7, 1], [10, 0.5], [7, 0.5], [3, 0.5], [4, 0.5], [0, 1.5], [null, 0.5]],
} as const;

let heure = 0;
function jouer(t: Tonalite, couleur: keyof typeof PHRASES, tonique: number, secondes: number, attendue: Cle) {
  const debut = heure;
  let trouveeA: number | null = null;
  while (heure - debut < secondes) {
    for (const [degre, temps] of PHRASES[couleur]) {
      for (let k = 0; k < temps * 0.5 / 0.005; k++) {
        t.ajouter(degre === null ? null : 60 + ((tonique + degre) % 12), (heure += 0.005), MESURE);
        const ok = t.cle?.tonique === attendue.tonique && t.cle.couleur === attendue.couleur;
        if (ok && trouveeA === null) trouveeA = heure - debut;
        if (!ok) trouveeA = null;
      }
    }
  }
  const delai = trouveeA === null ? 'jamais' : `${(trouveeA / MESURE).toFixed(1)} mesure(s)`;
  console.log(`${nom(attendue).padEnd(14)} → ${nom(t.cle).padEnd(14)} trouvée après ${delai}`);
  if (trouveeA === null) throw new Error(`attendu ${nom(attendue)}, obtenu ${nom(t.cle)}`);
  return trouveeA;
}

const t = new Tonalite();
jouer(t, 'majeur', 0, 10, { tonique: 0, couleur: 'majeur' });
// Changements de tonalité : le cahier des charges demande d'avoir suivi en une ou deux mesures,
// en plus de la mesure de confirmation.
const delais = [
  jouer(t, 'majeur', 3, 12, { tonique: 3, couleur: 'majeur' }),
  jouer(t, 'mineur', 9, 12, { tonique: 9, couleur: 'mineur' }),
  jouer(t, 'blues', 5, 12, { tonique: 5, couleur: 'blues' }),
  jouer(t, 'majeur', 7, 12, { tonique: 7, couleur: 'majeur' }),
];
const pire = Math.max(...delais) / MESURE;
console.log(`Changement le plus lent : ${pire.toFixed(1)} mesures`);
if (pire > 3) throw new Error('changement de tonalité trop lent');

// Stabilité : des notes de passage chromatiques ne doivent pas faire changer la tonalité.
const chromatique = [[0, 1], [1, 0.25], [2, 0.5], [3, 0.25], [4, 1], [6, 0.25], [7, 1], [8, 0.25], [9, 0.5], [7, 0.5], [0, 1.5], [null, 0.5]] as const;
const stable = new Tonalite();
let changements = 0;
let avant = null as Cle | null;
for (let tour = 0; tour < 8; tour++) {
  for (const [degre, temps] of chromatique) {
    for (let k = 0; k < temps * 100; k++) {
      stable.ajouter(degre === null ? null : 67 + degre, (heure += 0.005), MESURE);
      if (avant && stable.cle !== avant) changements++;
      avant = stable.cle;
    }
  }
}
console.log(`Sol majeur avec notes de passage → ${nom(stable.cle)}, ${changements} changement(s)`);
if (stable.cle?.tonique !== 7 || changements > 0) throw new Error('tonalité instable');
console.log('OK');
