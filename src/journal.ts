// Journal de session : ce que tu joues et ce que fait le groupe, temps par temps. Il est enregistré sur
// ton ordi (%USERPROFILE%\jam-ia\sessions, par le serveur de lancer.bat) pour que les musiciens
// apprennent un jour à jouer avec toi. Aucun son n'est enregistré : seulement des notes et des chiffres.

export class Journal {
  private nom = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
  private contenu: { version: 1; reglages: object; temps: object[]; notes: [number, number][]; avis: [number, number, number][] };

  constructor(reglages: object) {
    this.contenu = { version: 1, reglages, temps: [], notes: [], avis: [] };
  }

  temps(t: object) {
    this.contenu.temps.push(t);
  }

  // Une note attaquée par le sax : heure (horloge audio) et hauteur réelle (MIDI).
  note(heure: number, midi: number) {
    this.contenu.notes.push([Math.round(heure * 1000) / 1000, midi]);
  }

  // Ton avis sur ce que joue le groupe, au temps n de la grille : de quoi apprendre un jour ton goût.
  avis(heure: number, n: number, aime: boolean) {
    this.contenu.avis.push([Math.round(heure * 1000) / 1000, n, aime ? 1 : -1]);
  }

  // Réécrit le fichier de la session ; sans le serveur de lancer.bat, rien n'est enregistré.
  async enregistrer() {
    try {
      await fetch('/api/session', { method: 'POST', body: JSON.stringify({ nom: this.nom, contenu: this.contenu }) });
    } catch {}
  }
}
