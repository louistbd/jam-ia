// Les standards : chaque grille se lit, a la bonne longueur, et se transpose.
import { STANDARDS, grilleDuStandard } from './standards.ts';

let erreurs = 0;
const verifier = (ok: boolean, message: string) => {
  console.log(`${ok ? '✓' : '✗'} ${message}`);
  if (!ok) erreurs++;
};

const LONGUEURS: Record<string, number> = { misty: 32, 'autumn-leaves': 32, 'blue-bossa': 16, 'all-the-things': 36, 'blues-fa': 12, 'so-what': 32 };
for (const cle of Object.keys(STANDARDS)) {
  const g = grilleDuStandard(cle);
  const attendu = LONGUEURS[cle];
  verifier(attendu === undefined || g.mesures.length === attendu, `${g.nom} : ${g.mesures.length} mesures, sections ${g.sections.join(', ')}`);
}
const misty = grilleDuStandard('misty');
verifier(misty.mesures[0][0].fondamentale === 3 && misty.mesures[0][0].type === 'maj7', 'Misty commence sur Mi♭maj7');
const enFa = grilleDuStandard('misty', 5);
verifier(enFa.mesures[0][0].fondamentale === 5 && enFa.mesures[1][1].fondamentale === 5 && enFa.gamme.tonique === 5, 'Misty transposé en Fa : Famaj7, puis Do-7 Fa7');
if (erreurs) throw new Error(`${erreurs} erreur(s)`);
