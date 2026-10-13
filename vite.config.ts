// Serveur de l'appli (lancer.bat) : il enregistre aussi les journaux de session sur ton ordi,
// dans %LOCALAPPDATA%\jam-ia\sessions (voir src/journal.ts). Il n'écoute que ton ordi (localhost).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { defineConfig } from 'vite';

const SESSIONS = path.join(process.env.LOCALAPPDATA ?? os.homedir(), 'jam-ia', 'sessions');

export default defineConfig({
  // Le cerveau du groupe (entrainement/serveur.py, lancé par lancer.bat) répond sous /cerveau.
  server: { proxy: { '/cerveau': { target: 'http://127.0.0.1:8765', rewrite: (chemin) => chemin.replace(/^\/cerveau/, '') } } },
  plugins: [
    {
      name: 'journaux-de-session',
      configureServer(serveur) {
        serveur.middlewares.use('/api/session', (req, res) => {
          if (req.method !== 'POST') {
            res.statusCode = 405;
            res.end();
            return;
          }
          let corps = '';
          req.on('data', (morceau) => {
            corps += morceau;
            if (corps.length > 50e6) req.destroy(); // une session de plusieurs heures tient en quelques Mo
          });
          req.on('end', () => {
            try {
              const { nom, contenu } = JSON.parse(corps);
              if (!/^[0-9-]+$/.test(nom)) throw new Error('nom de session invalide');
              fs.mkdirSync(SESSIONS, { recursive: true });
              fs.writeFileSync(path.join(SESSIONS, `${nom}.json`), JSON.stringify(contenu));
              res.end('ok');
            } catch (e) {
              res.statusCode = 400;
              res.end(String(e));
            }
          });
        });
      },
    },
  ],
});
