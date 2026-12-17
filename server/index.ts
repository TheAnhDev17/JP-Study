import path from 'node:path';
import { createApp } from './app';
import { openDb } from './db';
import { tokenize } from './nlp';
import { cleanSentences, fixGlossMeanings } from './features';
import { ensureWriteCards, pruneHistory } from './study';
import { createSync, RESTART_CODE, syncOnStart } from './sync';

/** Usage: node server.mjs [--port 47331] [--data <dir>] [--static <dir>] */
function arg(name: string, fallback: string) {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

const root = process.cwd();
const dataDir = path.resolve(arg('data', path.join(root, 'data')));
const staticDir = path.resolve(arg('static', path.join(root, 'dist')));
const port = Number(arg('port', '47331'));

let syncNote = '';
try {
  syncNote = await syncOnStart(dataDir);
} catch (e) {
  syncNote = `Đồng bộ lỗi: ${(e as Error).message}`;
}
if (syncNote) console.log(syncNote);
const db = openDb(path.join(dataDir, 'app.db'));
cleanSentences(db);
fixGlossMeanings(db);
ensureWriteCards(db);
pruneHistory(db);
setInterval(() => pruneHistory(db), 6 * 3600_000).unref(); // the app may stay open for days
const sync = createSync(db, dataDir, syncNote, { redirect: `http://127.0.0.1:${port}/` });
const app = createApp({
  db,
  dataDir,
  staticDir,
  sync,
  restart: process.send
    ? () => {
        db.close();
        process.exit(RESTART_CODE);
      }
    : undefined,
});
// Push changes every 5 minutes (Windows shutdown may kill the app without a clean quit).
setInterval(() => void sync.push().catch((e) => console.error('sync:', (e as Error).message)), 5 * 60_000).unref();
void tokenize('準備'); // warm up the dictionary (~1–2 s)

const server = app.listen(port, '127.0.0.1', () => {
  console.log(`JP Study API: http://127.0.0.1:${port}`);
  process.send?.({ ready: port });
});
server.on('error', (e) => {
  console.error(e.message);
  process.exit(1);
});
for (const sig of ['SIGINT', 'SIGTERM'] as const) process.on(sig, () => server.close(() => process.exit(0)));
