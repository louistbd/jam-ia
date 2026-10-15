// Le groupe te répond (jalon 5 du cahier des charges) : quand tu finis une phrase, le piano, puis la trompette
// une fois entrée, glisse une réponse dans ton silence. Elle rappelle la fin de ta phrase sans la copier, avec
// une idée différente à chaque fois (jamais deux fois la même de suite) :
// - écho : tes dernières notes dans un autre registre, la dernière posée sur une note de l'accord ;
// - contour : ton rythme et le dessin de ta phrase (ce qui monte, ce qui descend), sur d'autres notes ;
// - rythme : ton rythme sur les notes de l'accord, comme un riff ;
// - accords : ton rythme en accords appuyés (piano seulement) ;
// - espace : rien, le silence est aussi une réponse.
// Si tu reprends, la réponse s'arrête à la fin de la mesure. Chaque note est programmée temps par temps,
// sur l'horloge audio.
import { ratioSwing } from './batterie.ts';
import type { Echantillonneur } from './echantillons.ts';
import { ACCORDS, type Accord } from './harmonie.ts';
import { voicing } from './piano.ts';

export type Idee = 'echo' | 'contour' | 'rythme' | 'accords' | 'espace';
export type NoteDeReponse = [number, number, number]; // début (en temps depuis le départ de la réponse), durée (en temps), hauteur
export type Voix = { nom: 'piano' | 'trompette'; sons: Echantillonneur; sortie: AudioNode; registre: [number, number]; idees: Idee[] };

// La note de `classes` (classes de hauteur) la plus proche de `midi`.
const proche = (midi: number, classes: number[]) => {
  for (let d = 0; d < 7; d++) for (const m of [midi - d, midi + d]) if (classes.includes(((m % 12) + 12) % 12)) return m;
  return midi;
};
// La note de la gamme `pas` degrés plus haut (ou plus bas si négatif).
const degres = (midi: number, pas: number, gamme: number[]) => {
  let m = midi;
  for (let k = 0; k < Math.abs(pas); k++) do m += Math.sign(pas); while (!gamme.includes(((m % 12) + 12) % 12));
  return m;
};

// Une idée différente de la précédente.
export function choisirIdee(idees: Idee[], precedente: Idee | null, hasard = Math.random) {
  const possibles = idees.filter((i) => i !== precedente);
  return possibles[Math.floor(hasard() * possibles.length)];
}

// phrase : tes dernières notes, [temps (négatif : avant la fin de la phrase), midi] ; gamme : classes de hauteur.
export function composer(idee: Idee, phrase: [number, number][], accord: Accord, gamme: number[], registre: [number, number], hasard = Math.random) {
  // Le rythme des six dernières notes au plus, à la croche près, recalé pour commencer tout de suite.
  const fin: [number, number][] = [];
  for (const [t, midi] of phrase.slice(-6)) {
    const place = Math.round(t * 2) / 2;
    if (!fin.length || place > fin[fin.length - 1][0]) fin.push([place, midi]);
  }
  if (idee === 'espace' || !fin.length) return [];
  const rythme = fin.map(([t], i) => [t - fin[0][0], Math.min(1.5, (fin[i + 1]?.[0] ?? t + 1) - t)]);
  const tons = ACCORDS[accord.type].notes.map((n) => (accord.fondamentale + n) % 12);
  const centre = (registre[0] + registre[1]) / 2;
  const dansLeRegistre = (m: number) => {
    while (m < registre[0]) m += 12;
    while (m > registre[1]) m -= 12;
    return m;
  };
  let hauteurs: number[];
  if (idee === 'accords') {
    const notes = voicing(accord, gamme, null);
    return rythme.slice(0, 3).flatMap(([t, d]) => notes.map((m): NoteDeReponse => [t, Math.min(d, 0.8), m]));
  } else if (idee === 'echo') {
    // Une ou deux octaves plus haut ou plus bas : la première qui fait tenir toute ta phrase dans le registre.
    const tient = (o: number) => fin.filter(([, m]) => m + o >= registre[0] && m + o <= registre[1]).length;
    const octave = [12, -12, 24, -24].reduce((a, o) => (tient(o) > tient(a) ? o : a));
    hauteurs = fin.map(([, m]) => dansLeRegistre(proche(m + octave, gamme)));
    hauteurs[hauteurs.length - 1] = dansLeRegistre(proche(hauteurs[hauteurs.length - 1], tons));
  } else if (idee === 'contour') {
    hauteurs = [proche(Math.round(centre), tons)];
    for (let i = 1; i < fin.length; i++) {
      const sens = Math.sign(fin[i][1] - fin[i - 1][1]);
      hauteurs.push(dansLeRegistre(degres(hauteurs[i - 1], sens * (1 + Math.floor(hasard() * 2)), gamme)));
    }
  } else {
    // Rythme : les notes de l'accord autour du milieu du registre, dans un ordre de riff.
    const accordProche = tons.map((pc) => proche(Math.round(centre), [pc])).sort((a, b) => a - b);
    const ordre = [0, 2, 1, 3, 2, 0];
    hauteurs = fin.map((_, i) => accordProche[ordre[i % ordre.length] % accordProche.length]);
  }
  return rythme.map(([t, d], i): NoteDeReponse => [t, d, hauteurs[i]]);
}

export class Repondeur {
  entreeTrompette = 60; // secondes de jeu avant que la trompette entre (réglable)
  enJeu: Voix['nom'] | null = null; // qui répond en ce moment
  private voix: Voix[];
  private notes: { temps: number; duree: number; midi: number; voix: Voix }[] = []; // temps : de la session
  private idee: Idee | null = null;
  private derniere: Voix | null = null;
  private premiereNote: number | null = null; // heure de ta première note : la trompette entre après un moment

  constructor(voix: Voix[]) {
    this.voix = voix;
  }

  // Appelée à chaque temps n, avant le reste du groupe ; notes : tes notes [heure, midi].
  jouerTemps(n: number, heure: number, duree: number, j: {
    saxActif: boolean; finDePhrase: boolean; accord: Accord; gamme: number[]; intensite: number; notes: [number, number][];
  }) {
    if (j.saxActif) {
      this.premiereNote ??= heure;
      const finDeMesure = Math.ceil((n + 1) / 4) * 4; // tu reprends : la réponse finit sa mesure, pas plus
      this.notes = this.notes.filter((note) => note.temps < finDeMesure);
    }
    if (j.finDePhrase && !this.notes.length) this.repondre(n, heure, duree, j);
    const ratio = ratioSwing(60 / duree);
    for (const note of this.notes.filter((x) => x.temps < n + 1)) {
      const frac = note.temps - n;
      const t = heure + (frac === 0.5 ? ratio : frac) * duree;
      const v = (note.voix.nom === 'piano' ? 0.18 : 0.3) * (0.6 + 0.6 * j.intensite);
      note.voix.sons.jouer(note.midi, t, note.duree * duree, v * (0.9 + 0.2 * Math.random()), note.voix.sortie);
    }
    this.notes = this.notes.filter((x) => x.temps >= n + 1);
    this.enJeu = this.notes.length ? this.derniere!.nom : null;
  }

  private repondre(n: number, heure: number, duree: number, j: Parameters<Repondeur['jouerTemps']>[3]) {
    // Les quatre derniers temps de ta phrase, en temps avant maintenant.
    const phrase = j.notes.filter(([h]) => h > heure - 4 * duree && h <= heure).map(([h, m]): [number, number] => [(h - heure) / duree, m]);
    const trompette = this.voix.find((v) => v.nom === 'trompette');
    const entree = trompette && this.premiereNote !== null && heure - this.premiereNote > this.entreeTrompette;
    // Une fois entrée, la trompette prend la plupart des réponses ; le piano en garde quelques-unes.
    const voix = entree && (this.derniere !== trompette || Math.random() < 0.4) ? trompette! : this.voix[0];
    this.idee = choisirIdee(voix.idees, this.idee);
    this.derniere = voix;
    const depart = n + 1; // sur le temps qui suit la fin de ta phrase
    this.notes = composer(this.idee, phrase, j.accord, j.gamme, voix.registre).map(([t, d, midi]) => ({ temps: depart + t, duree: d, midi, voix }));
  }
}
