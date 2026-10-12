// Les instruments que l'app sait écouter : tous ceux qui jouent une note à la fois.
// transposition : demi-tons entre le son réel et la note écrite (le sax alto lit une sixte majeure
// au-dessus) ; grave / aigu : tessiture en son réel (Hz), un peu élargie, pour régler la détection.
export type Instrument = { nom: string; transposition: number; grave: number; aigu: number };

export const INSTRUMENTS: Record<string, Instrument> = {
  'sax-alto': { nom: 'Sax alto', transposition: 9, grave: 130, aigu: 900 },
  'sax-tenor': { nom: 'Sax ténor', transposition: 14, grave: 95, aigu: 700 },
  'sax-soprano': { nom: 'Sax soprano', transposition: 2, grave: 195, aigu: 1300 },
  'sax-baryton': { nom: 'Sax baryton', transposition: 21, grave: 65, aigu: 450 },
  trompette: { nom: 'Trompette', transposition: 2, grave: 155, aigu: 1250 },
  clarinette: { nom: 'Clarinette', transposition: 2, grave: 140, aigu: 1600 },
  flute: { nom: 'Flûte', transposition: 0, grave: 250, aigu: 2200 },
  trombone: { nom: 'Trombone', transposition: 0, grave: 75, aigu: 720 },
  violon: { nom: 'Violon', transposition: 0, grave: 190, aigu: 2700 },
  voix: { nom: 'Voix', transposition: 0, grave: 75, aigu: 1100 },
  guitare: { nom: 'Guitare (une note à la fois)', transposition: 12, grave: 78, aigu: 1350 },
};
