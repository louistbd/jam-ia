// Vérification des réponses du groupe : `npm test`.
import { choisirIdee, composer, type Idee } from './reponse.ts';

let erreurs = 0;
const verifier = (ok: boolean, message: string) => {
  console.log(`${ok ? '✓' : '✗'} ${message}`);
  if (!ok) erreurs++;
};
const doMajeur = [0, 2, 4, 5, 7, 9, 11];
const sol7 = { fondamentale: 7, type: '7' as const };
// La fin d'une phrase : Sol La Si Ré, en croches, puis un Do tenu (en temps avant la fin de la phrase).
const phrase: [number, number][] = [[-3, 67], [-2.5, 69], [-2, 71], [-1.5, 74], [-1, 72]];
const piano: [number, number] = [60, 84];

const echo = composer('echo', phrase, sol7, doMajeur, piano);
verifier(echo.map((n) => n[0]).join() === '0,0.5,1,1.5,2', `écho : le rythme de ta phrase (${echo.map((n) => n[0]).join(' ')})`);
verifier(echo.filter((n, i) => n[2] !== phrase[i][1]).length >= 4, `écho : dans un autre registre, pas une copie (${echo.map((n) => n[2]).join(' ')})`);
verifier([2, 5, 7, 11].includes(echo[echo.length - 1][2] % 12), 'écho : il finit sur une note de Sol7');
const contour = composer('contour', phrase, sol7, doMajeur, piano, () => 0);
const sens = (n: number[]) => n.slice(1).map((m, i) => Math.sign(m - n[i])).join();
verifier(sens(contour.map((n) => n[2])) === sens(phrase.map((n) => n[1])), `contour : il monte et descend comme toi (${contour.map((n) => n[2]).join(' ')})`);
verifier(contour.every((n) => doMajeur.includes(n[2] % 12) && n[2] >= piano[0] && n[2] <= piano[1]), 'contour : dans la gamme et le registre');
const riff = composer('rythme', phrase, sol7, doMajeur, piano);
verifier(riff.every((n) => [2, 5, 7, 11].includes(n[2] % 12)), 'rythme : sur les notes de l’accord');
verifier(composer('accords', phrase, sol7, doMajeur, piano).length >= 4, 'accords : des accords sur ton rythme');
verifier(composer('espace', phrase, sol7, doMajeur, piano).length === 0, 'espace : le silence');
const idees: Idee[] = ['echo', 'contour', 'rythme', 'accords', 'espace'];
let avant: Idee | null = null, deux = false;
for (let k = 0; k < 200; k++) {
  const i = choisirIdee(idees, avant);
  deux ||= i === avant;
  avant = i;
}
verifier(!deux, 'jamais deux fois la même idée de suite');

if (erreurs) process.exit(1);
