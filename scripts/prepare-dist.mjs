/** Before electron-builder: bundle this machine's node.exe (better-sqlite3 was built for it) and a snapshot of data/app.db. */
import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';

const out = path.resolve('build-res');
fs.rmSync(path.join(out, 'node'), { recursive: true, force: true });
fs.rmSync(path.join(out, 'seed'), { recursive: true, force: true });
fs.mkdirSync(path.join(out, 'node'), { recursive: true });
fs.mkdirSync(path.join(out, 'seed'), { recursive: true });

fs.copyFileSync(process.execPath, path.join(out, 'node', path.basename(process.execPath)));
console.log(`node ${process.version} → build-res/node`);

const src = path.resolve('data/app.db');
if (process.argv.includes('--no-data') || !fs.existsSync(src)) {
  console.log('Không kèm dữ liệu (app sẽ bắt đầu trống).');
} else {
  // online backup: consistent even while the app is running (WAL)
  const db = new Database(src, { readonly: true });
  await db.backup(path.join(out, 'seed', 'app.db'));
  db.close();
  const mb = (fs.statSync(path.join(out, 'seed', 'app.db')).size / 1e6).toFixed(1);
  console.log(`data/app.db → build-res/seed/app.db (${mb} MB)`);
}
