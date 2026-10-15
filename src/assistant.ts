// L'assistant : il comprend une demande en quelques mots (« Misty en ballade », « un blues en Fa, lent »,
// « Autumn Leaves à 160 ») et en tire un réglage du groupe : morceau ou style, jeu, tempo, tonalité.
// Pour l'instant, des règles simples ; il apprendra plus tard à comprendre des demandes plus libres.
// Les tonalités demandées sont en son réel, comme on les annonce au groupe (« Misty en Mi bémol »).
import type { StyleGrille } from './grilles.ts';
import { STANDARDS, type Jeu } from './standards.ts';

export type Demande = {
  standard?: string; // clé dans STANDARDS
  style?: StyleGrille; // grille générée, quand aucun standard n'est nommé
  jeu?: Jeu;
  tempo?: number;
  tonique?: number; // son réel
  mineur?: boolean;
};

const sansAccents = (t: string) => t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

// Comment on appelle chaque standard (en plus de son titre).
const SURNOMS: Record<string, string[]> = {
  misty: ['misty'],
  'autumn-leaves': ['autumn leaves', 'autumn', 'feuilles mortes'],
  'blue-bossa': ['blue bossa'],
  'all-the-things': ['all the things', 'atty'],
  summertime: ['summertime'],
  'a-train': ['a train', 'take the a'],
  'satin-doll': ['satin doll'],
  'rhythm-changes': ['rhythm', 'anatole', 'i got rhythm'],
  'fly-me': ['fly me'],
  solar: ['solar'],
  'so-what': ['so what'],
  'cantaloupe-island': ['cantaloupe'],
  stella: ['stella'],
  'funny-valentine': ['valentine'],
  ipanema: ['ipanema'],
  'another-you': ['another you'],
  'green-dolphin': ['green dolphin'],
  'days-of-wine': ['wine and roses'],
  softly: ['softly'],
};
const NOTES: Record<string, number> = { do: 0, re: 2, mi: 4, fa: 5, sol: 7, la: 9, si: 11 };

export function comprendre(texte: string): Demande {
  const t = sansAccents(texte);
  const d: Demande = {};
  // Un standard se reconnaît à son titre (sans les accents ni la ponctuation), ou à un surnom.
  const simple = (x: string) => sansAccents(x).replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim();
  const demande = simple(texte);
  for (const [cle, s] of Object.entries(STANDARDS)) if (demande.includes(simple(s.nom))) d.standard = cle;
  for (const [cle, noms] of Object.entries(SURNOMS)) if (noms.some((n) => t.includes(n))) d.standard = cle;

  const ton = /\ben (do|re|mi|fa|sol|la|si)( ?(bemol|b|♭)| ?(diese|#|♯))?( mineur)?\b/.exec(t);
  if (ton) {
    d.tonique = (NOTES[ton[1]] + (ton[3] ? 11 : ton[4] ? 1 : 0)) % 12;
    if (ton[5]) d.mineur = true;
  }
  if (/\bblues\b/.test(t) && !d.standard) d.standard = d.tonique === 10 ? 'blues-sib' : 'blues-fa';

  if (/ballade|lent|doux|calme|tranquille/.test(t)) d.jeu = 'ballade';
  else if (/bossa|latin|samba/.test(t)) d.jeu = 'bossa';
  else if (/modal/.test(t)) d.jeu = 'modal';
  else if (/swing|bebop|be-bop|rapide|vite|medium|moyen/.test(t)) d.jeu = 'swing';

  const nombre = /\b(\d{2,3})\b/.exec(t);
  if (nombre && +nombre[1] >= 40 && +nombre[1] <= 320) d.tempo = +nombre[1];
  else if (/tres lent/.test(t)) d.tempo = 56;
  else if (/\blent|ballade/.test(t)) d.tempo = 66;
  else if (/medium|moyen/.test(t)) d.tempo = 120;
  else if (/tres rapide|tres vite/.test(t)) d.tempo = 260;
  else if (/rapide|vite|bebop/.test(t)) d.tempo = 200;

  if (!d.standard) {
    if (d.jeu === 'modal') d.style = 'modal';
    else if (d.mineur || /mineur/.test(t)) d.style = 'mineur';
    else if (/aaba|standard/.test(t)) d.style = 'aaba';
    else if (d.jeu || d.tempo !== undefined || d.tonique !== undefined) d.style = 'majeur';
  }
  return d;
}

// Le réglage complet : ce que la demande précise, et sinon les habitudes du morceau.
export function reglage(d: Demande) {
  const s = d.standard ? STANDARDS[d.standard] : null;
  const jeu: Jeu = d.jeu ?? s?.jeu ?? (d.style === 'modal' ? 'modal' : 'swing');
  return { jeu, tempo: d.tempo ?? s?.tempo ?? (jeu === 'ballade' ? 66 : 120), tonique: d.tonique ?? s?.gamme.tonique };
}

// Ce que l'assistant répond, en mots de musicien. nomTon : nom d'une tonalité (son réel) pour l'affichage.
export function repondre(d: Demande, nomTon: (tonique: number) => string): string {
  if (!d.standard && !d.style) {
    return "Je n'ai pas compris. Essayez par exemple « Misty en ballade », « un blues en Fa, lent » ou « Autumn Leaves à 160 ».";
  }
  const s = d.standard ? STANDARDS[d.standard] : null;
  const blues = s?.gamme.type === 'blues';
  const morceau = blues ? 'Un blues' : s ? s.nom : d.style === 'modal' ? 'Un climat modal' : d.style === 'mineur' ? 'Une grille mineure' : 'Une grille majeure';
  const { jeu, tempo, tonique } = reglage(d);
  const mineur = d.mineur || s?.gamme.type === 'mineur' || d.style === 'mineur';
  const ton = tonique === undefined ? '' : ` en ${nomTon(tonique)}${mineur ? ' mineur' : ''}`;
  const climat = jeu === 'ballade' ? 'Batterie très douce, contrebasse en deux temps.' : jeu === 'bossa' ? 'Pour la bossa, le groupe joue encore en swing : la bossa viendra.' : '';
  return `${morceau}${ton}, ${jeu}, ${tempo} à la noire. ${s ? 'Le groupe connaît la grille. ' : ''}${climat}`.trim();
}
