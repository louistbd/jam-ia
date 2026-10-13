// Les tests tournent sous Node (npm test) ; voici les deux outils de Node qu'ils utilisent, pour la vérification des types.
declare module 'node:fs' {
  const fs: {
    readFileSync(chemin: URL): { buffer: ArrayBuffer; byteOffset: number; byteLength: number; toString(codage: string): string };
  };
  export default fs;
}
declare const process: { exit(code: number): never };
