// Zip the source (no node_modules / data / build output) into release/ — for moving code without git.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const day = new Date().toISOString().slice(0, 10).replaceAll('-', '');
const out = path.join(root, 'release', `jp-study-app-src-${day}.zip`);
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.rmSync(out, { force: true });

// bsdtar --exclude matches at any depth ('data' would drop src/data), so top-level folders are skipped by listing the rest
const skipTop = new Set(['node_modules', 'data', 'release', 'dist', 'build-res', '.git']);
const entries = fs.readdirSync(root).filter((n) => !skipTop.has(n));
const exclude = ['electron/build', '*.db', '*.db-wal', '*.db-shm', '*.xlsx', '*.log', '*.tmp', '.env*', 'sync.json'];
// Windows 10+ ships bsdtar: `-a` picks the format from the .zip extension.
const tar = process.platform === 'win32' ? path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe') : 'tar'; // not Git Bash's GNU tar
const r = spawnSync(tar, ['-a', '-c', '-f', out, ...exclude.flatMap((e) => ['--exclude', e]), '-C', root, ...entries], { stdio: 'inherit' });
if (r.status !== 0) process.exit(r.status ?? 1);
console.log(`${path.relative(root, out)} (${(fs.statSync(out).size / 1024).toFixed(0)} KB)`);
