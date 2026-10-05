// Notation pour l'alto (affichage seulement) : transposition une sixte majeure au-dessus
// du son réel, armure, et orthographe des notes selon la gamme (Si♭ en Fa majeur, La♯ en Si majeur).
import { GAMMES, type Accord, type Gamme } from './harmonie';

export const ALTO = 9; // demi-tons entre le son réel et la note écrite
const DIESES = ['Do', 'Do♯', 'Ré', 'Ré♯', 'Mi', 'Fa', 'Fa♯', 'Sol', 'Sol♯', 'La', 'La♯', 'Si'];
const BEMOLS = ['Do', 'Ré♭', 'Ré', 'Mi♭', 'Mi', 'Fa', 'Sol♭', 'Sol', 'La♭', 'La', 'Si♭', 'Si'];
const LETTRES = ['Do', 'Ré', 'Mi', 'Fa', 'Sol', 'La', 'Si'];
const NATURELS = [0, 2, 4, 5, 7, 9, 11];
const ALTERATIONS: Record<number, string> = { [-2]: '𝄫', [-1]: '♭', 0: '', 1: '♯', 2: '𝄪' };

const ecrit = (reel: number) => (reel + ALTO + 120) % 12;

// Armure écrite pour l'alto : nombre de dièses (> 0) ou de bémols (< 0).
export function armure(g: Gamme) {
  const quintes = (ecrit(g.tonique - GAMMES[g.type].ionien) * 7) % 12;
  return quintes <= 6 ? quintes : quintes - 12;
}

export const texteArmure = (a: number) => (a === 0 ? 'sans altération' : a > 0 ? `${a} ♯` : `${-a} ♭`);

// Nom d'une note réelle, écrite pour l'alto ; bémols si l'armure en contient.
export const nomNote = (reel: number, gamme: Gamme | null) =>
  (gamme && armure(gamme) < 0 ? BEMOLS : DIESES)[ecrit(reel)];

export const nomGamme = (g: Gamme) => nomNote(g.tonique, g);

export const nomAccord = (a: Accord, gamme: Gamme | null) => `${nomNote(a.fondamentale, gamme)} ${a.type}`;

// Notes de la gamme écrites pour l'alto, chaque degré sur sa lettre (Fa♯ majeur : … Mi♯, pas Fa).
export function notesGamme(g: Gamme) {
  // Lettre de chaque degré : la gamme blues a deux tierces (♭3 et 3) et deux quintes (♭5 et 5).
  const decalages = g.type === 'blues' ? [0, 2, 2, 3, 4, 4, 6] : [0, 1, 2, 3, 4, 5, 6];
  const lettre = LETTRES.indexOf(nomGamme(g).replace(/[♯♭]/g, ''));
  return GAMMES[g.type].notes.map((n, k) => {
    const l = (lettre + decalages[k]) % 7;
    const alteration = ((ecrit(g.tonique + n) - NATURELS[l] + 18) % 12) - 6;
    return LETTRES[l] + ALTERATIONS[alteration];
  });
}
