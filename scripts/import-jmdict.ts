/**
 * Download JMdict (common words, English glosses; EDRDG, CC BY-SA 4.0) from scriptin/jmdict-simplified
 * and load it into the `dict` table for instant offline lookups.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { openDb } from '../server/db';

const tmp = path.resolve('data/tmp-jmdict');
fs.rmSync(tmp, { recursive: true, force: true });
fs.mkdirSync(tmp, { recursive: true });

const rel = (await (await fetch('https://api.github.com/repos/scriptin/jmdict-simplified/releases/latest', {
  headers: { 'user-agent': 'jp-study-app', accept: 'application/vnd.github+json' },
})).json()) as { tag_name: string; assets: { name: string; browser_download_url: string }[] };
const asset = rel.assets.find((a) => /^jmdict-eng-common-.*\.json\.tgz$/.test(a.name));
if (!asset) throw new Error('Không tìm thấy file jmdict-eng-common trong bản phát hành mới nhất.');
console.log(`Tải ${asset.name} (${rel.tag_name})…`);
const buf = Buffer.from(await (await fetch(asset.browser_download_url)).arrayBuffer());
const tgz = path.join(tmp, asset.name);
fs.writeFileSync(tgz, buf);
execFileSync('tar', ['-xzf', asset.name], { cwd: tmp });
const json = fs.readdirSync(tmp).find((f) => f.endsWith('.json'));
if (!json) throw new Error('Giải nén không ra file .json');

interface W {
  kanji: { text: string; common: boolean }[];
  kana: { text: string; common: boolean }[];
  sense: { gloss: { text: string }[] }[];
}
const data = JSON.parse(fs.readFileSync(path.join(tmp, json), 'utf8')) as { words: W[] };
const db = openDb(path.resolve('data/app.db'));
const ins = db.prepare('INSERT INTO dict (word, reading, gloss) VALUES (?, ?, ?)');
let n = 0;
db.transaction(() => {
  db.prepare('DELETE FROM dict').run();
  for (const w of data.words) {
    const reading = w.kana[0]?.text ?? '';
    const gloss = w.sense
      .slice(0, 3)
      .map((s) => s.gloss.map((g) => g.text).join('; '))
      .join(' | ');
    const forms = w.kanji.length ? w.kanji.map((k) => k.text) : [reading];
    for (const f of forms) {
      ins.run(f, reading, gloss);
      n++;
    }
  }
})();
fs.rmSync(tmp, { recursive: true, force: true });
console.log(`Đã nạp ${n} mục JMdict (${data.words.length} từ).`);
