// Le moteur TypeScript calcule-t-il exactement comme PyTorch ? L'exemple est écrit par entrainement/reseau.py.
import exemple from './reseau.exemple.json' with { type: 'json' };
import { Reseau, type Fiche } from './reseau.ts';

const reseau = new Reseau(exemple.fiche as Fiche, Float32Array.from(exemple.poids));
let ecart = 0;
exemple.entrees.forEach((x, t) => {
  const y = reseau.pas(Float32Array.from(x));
  exemple.sorties[t].forEach((attendu, i) => (ecart = Math.max(ecart, Math.abs(y[i] - attendu))));
});
if (ecart > 1e-5) throw new Error(`moteur différent de PyTorch : écart ${ecart}`);
console.log(`ok  moteur identique à PyTorch (écart ${ecart.toExponential(1)})`);
