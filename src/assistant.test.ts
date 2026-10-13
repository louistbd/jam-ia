// L'assistant comprend-il des demandes de musicien ?
import { comprendre, repondre } from './assistant.ts';

let erreurs = 0;
const verifier = (ok: boolean, message: string) => {
  console.log(`${ok ? '✓' : '✗'} ${message}`);
  if (!ok) erreurs++;
};
const NOMS = ['Do', 'Ré♭', 'Ré', 'Mi♭', 'Mi', 'Fa', 'Sol♭', 'Sol', 'La♭', 'La', 'Si♭', 'Si'];

const cas: [string, (d: ReturnType<typeof comprendre>) => boolean][] = [
  ['Misty en ballade', (d) => d.standard === 'misty' && d.jeu === 'ballade'],
  ['Un truc lent, doux, un peu blues. En Fa.', (d) => d.standard === 'blues-fa' && d.jeu === 'ballade' && d.tonique === 5 && d.tempo === 66],
  ['Autumn Leaves à 160', (d) => d.standard === 'autumn-leaves' && d.tempo === 160],
  ['les feuilles mortes en ré mineur', (d) => d.standard === 'autumn-leaves' && d.tonique === 2],
  ['un blues en si bémol, rapide', (d) => d.standard === 'blues-sib' && d.tonique === 10 && d.tempo === 200],
  ['juste un climat modal', (d) => d.style === 'modal' && !d.standard],
  ['quelque chose en mi bémol', (d) => d.style === 'majeur' && d.tonique === 3],
  ['bonjour', (d) => !d.standard && !d.style],
];
for (const [texte, ok] of cas) {
  const d = comprendre(texte);
  verifier(ok(d), `« ${texte} » → ${repondre(d, (t) => NOMS[t])}`);
}
if (erreurs) throw new Error(`${erreurs} erreur(s)`);
