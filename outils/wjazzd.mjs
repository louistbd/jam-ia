// Lecture de la Weimar Jazz Database (Jazzomat Research Project, licence ODbL 1.0) :
// solos de jazz transcrits, avec l'accord et la note de contrebasse de chaque temps.
// Utilisé par apprendre.mjs ; le fichier wjazzd.db se télécharge sur
// https://jazzomat.hfm-weimar.de/download/download.html
import { DatabaseSync } from 'node:sqlite';

const RACINES = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

// Étiquette d'accord de la base (« Bb7 », « C-7 », « Ebj7 », « Am7b5 », « Fsus7 », « D79b », « NC »…)
// → { fondamentale (0 = Do), type } dans les types de l'app ; null si pas d'accord.
export function lireAccord(etiquette) {
  const m = /^([A-G])([b#]?)(.*?)(\/.*)?$/.exec(etiquette);
  if (!m) return null;
  const fondamentale = (RACINES[m[1]] + (m[2] === 'b' ? 11 : m[2] === '#' ? 1 : 0)) % 12;
  const q = m[3];
  let type;
  if (q.startsWith('m7b5')) type = 'm7♭5';
  else if (q.startsWith('o')) type = 'dim7';
  else if (q.startsWith('-j')) type = 'm(maj7)';
  else if (q.startsWith('-6')) type = 'm6';
  else if (q.startsWith('-')) type = 'm7';
  else if (q.startsWith('sus')) type = '7sus4';
  else if (q.startsWith('j')) type = 'maj7';
  else if (q.startsWith('6')) type = '6';
  else if (q.startsWith('7') || q.startsWith('+7') || q.startsWith('9') || q.startsWith('13')) type = '7';
  else if (q === '' || q.startsWith('+')) type = 'maj7'; // accord parfait majeur : famille majeure
  else return null;
  return { fondamentale, type };
}

// Tonalité du solo (« Bb-maj », « C-min ») → { tonique, mode: 'maj' | 'min' } ; null si absente ou ambiguë.
export function lireTonalite(cle) {
  const m = /^([A-G])([b#]?)-(maj|min)$/.exec(cle ?? '');
  if (!m) return null;
  return { tonique: (RACINES[m[1]] + (m[2] === 'b' ? 11 : m[2] === '#' ? 1 : 0)) % 12, mode: m[3] };
}

// Pour chaque solo en 4/4 : la suite de ses temps, avec l'accord (prolongé tant qu'il ne change pas),
// la note de basse et les notes du soliste qui commencent dans le temps.
export function lireSolos(chemin, { swingSeulement = true } = {}) {
  const db = new DatabaseSync(chemin);
  const infos = db.prepare('select melid, performer, title, instrument, rhythmfeel, signature, avgtempo, key from solo_info').all();
  const beatsDe = db.prepare('select onset, bar, beat, chord, bass_pitch from beats where melid = ? order by onset');
  const notesDe = db.prepare('select onset, pitch, duration, bar, beat from melody where melid = ? order by onset');
  const solos = [];
  for (const info of infos) {
    if (info.signature !== '4/4') continue;
    if (swingSeulement && !String(info.rhythmfeel).includes('SWING')) continue;
    let accord = null;
    const temps = beatsDe.all(info.melid).map((b) => {
      if (b.chord === 'NC') accord = null;
      else if (b.chord) accord = lireAccord(b.chord) ?? accord;
      return { onset: b.onset, mesure: b.bar, temps: b.beat - 1, accord, basse: b.bass_pitch > 0 ? Math.round(b.bass_pitch) : null, notes: [] };
    });
    temps.forEach((t, i) => (t.duree = (temps[i + 1]?.onset ?? t.onset + (temps[i - 1] ? t.onset - temps[i - 1].onset : 0.5)) - t.onset));
    // Range chaque note du soliste dans le temps où elle commence.
    let k = 0;
    for (const n of notesDe.all(info.melid)) {
      while (k + 1 < temps.length && temps[k + 1].onset <= n.onset + 1e-6) k++;
      if (temps[k] && n.onset >= temps[k].onset - 1e-6) temps[k].notes.push({ pitch: Math.round(n.pitch), duree: n.duration, onset: n.onset });
    }
    solos.push({ ...info, tonalite: lireTonalite(info.key), temps });
  }
  return solos;
}
