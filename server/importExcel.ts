import ExcelJS from 'exceljs';
import type { DB } from './db';
import { wordKey } from './db';
import { cleanReading, looksJapanese, parseExamples, parseHeadword, text, type Example } from './parse';

export interface Entry {
  word: string;
  reading: string | null;
  han_viet: string | null;
  meaning_vi: string | null;
  meaning_en: string | null;
  usage: string | null;
  note: string | null;
  source: string;
  examples: Example[];
}

type Row = (string | null)[];

/** Sheet → source id, learn priority and row mapper (columns 0-based). */
const SHEETS: { name: string; source: string; priority: number; map: (r: Row) => Entry | null }[] = [
  {
    name: '5 từ vựng IT (FlashCard)',
    source: 'it-core',
    priority: 1,
    map: (r) => {
      const h = parseHeadword(r[1] ?? '');
      if (!h) return null;
      return {
        word: h.word,
        reading: h.reading,
        han_viet: null,
        meaning_vi: text(r[2]) ?? h.meaning_vi,
        meaning_en: h.meaning_en,
        usage: text(r[3]),
        note: text(r[5]),
        source: 'it-core',
        examples: parseExamples(r[4]),
      };
    },
  },
  {
    name: 'từ vựng IT- on job',
    source: 'it-onjob',
    priority: 2,
    map: (r) => {
      const h = parseHeadword(r[0] ?? '');
      if (!h) return null;
      const ex = text(r[4]);
      return {
        word: h.word,
        reading: cleanReading(r[1]) ?? h.reading,
        han_viet: text(r[2])?.toLowerCase() ?? null,
        meaning_vi: text(r[3]),
        meaning_en: h.meaning_en,
        usage: null,
        note: null,
        source: 'it-onjob',
        examples: ex ? ex.split('\n').filter(looksJapanese).map((jp) => ({ jp, vi: null })) : [],
      };
    },
  },
  {
    name: 'Japanese for IT',
    source: 'it-terms',
    priority: 3,
    map: (r) => {
      const h = parseHeadword(r[1] ?? '');
      if (!h) return null;
      return {
        word: h.word,
        reading: h.reading,
        han_viet: null,
        meaning_vi: text(r[3]),
        meaning_en: text(r[2]) ?? h.meaning_en,
        usage: null,
        note: text(r[4]),
        source: 'it-terms',
        examples: [],
      };
    },
  },
  {
    name: 'BJT語彙',
    source: 'bjt',
    priority: 4,
    map: (r) => {
      const h = parseHeadword(r[1] ?? '');
      if (!h) return null;
      return {
        word: h.word,
        reading: h.reading,
        han_viet: null,
        meaning_vi: text(r[2]) ?? h.meaning_vi,
        meaning_en: h.meaning_en,
        usage: null,
        note: text(r[3]),
        source: 'bjt',
        examples: [],
      };
    },
  },
  {
    name: 'Short thread',
    source: 'short-thread',
    priority: 5,
    map: (r) => {
      const h = parseHeadword(r[1] ?? '');
      if (!h) return null;
      return {
        word: h.word,
        reading: h.reading,
        han_viet: null,
        meaning_vi: text(r[2]) ?? h.meaning_vi,
        meaning_en: h.meaning_en,
        usage: null,
        note: text(r[3]),
        source: 'short-thread',
        examples: [], // column 3 is free-form notes, not example sentences
      };
    },
  },
];

export function cellText(v: ExcelJS.CellValue): string | null {
  if (v === null || v === undefined) return null;
  if (typeof v === 'string') return v;
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  if (v instanceof Date) return v.toISOString();
  if (typeof v === 'object') {
    if ('richText' in v) return v.richText.map((t) => t.text).join('');
    if ('text' in v && typeof v.text === 'string') return v.text;
    if ('result' in v) return v.result === undefined || v.result === null ? null : String(v.result);
  }
  return null;
}

const HEADER = /^(no|語彙|日本語|hán tự|漢字)/i;

export async function readWorkbook(file: string): Promise<{ entries: (Entry & { rank: number })[]; perSheet: Record<string, number> }> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(file);
  const entries: (Entry & { rank: number })[] = [];
  const perSheet: Record<string, number> = {};
  for (const def of SHEETS) {
    const ws = wb.getWorksheet(def.name);
    if (!ws) continue;
    let n = 0;
    ws.eachRow({ includeEmpty: false }, (row, rowNo) => {
      const cells: Row = [];
      for (let c = 1; c <= 8; c++) cells.push(cellText(row.getCell(c).value));
      if (cells.some((c) => c && HEADER.test(c.trim())) && rowNo <= 3) return;
      const e = def.map(cells);
      if (!e || !e.word || e.word.length > 80) return;
      entries.push({ ...e, rank: def.priority * 100_000 + rowNo });
      n++;
    });
    perSheet[def.name] = n;
  }
  return { entries, perSheet };
}

const FIELDS = ['reading', 'han_viet', 'meaning_vi', 'meaning_en', 'usage', 'note'] as const;

/** Upsert entries: same headword → fill empty fields, merge tags, append examples. */
export function saveEntries(db: DB, entries: (Entry & { rank: number })[]) {
  const find = db.prepare('SELECT * FROM notes WHERE key = ?');
  const ins = db.prepare(
    `INSERT INTO notes (word, key, reading, han_viet, meaning_vi, meaning_en, usage, note, source, tags, rank)
     VALUES (@word, @key, @reading, @han_viet, @meaning_vi, @meaning_en, @usage, @note, @source, @tags, @rank)`,
  );
  const insSentence = db.prepare('INSERT OR IGNORE INTO sentences (note_id, jp, vi, source) VALUES (?, ?, ?, ?)');
  let added = 0;
  let merged = 0;
  let sentences = 0;
  db.transaction(() => {
    for (const e of entries) {
      const key = wordKey(e.word);
      const cur = find.get(key) as Record<string, unknown> | undefined;
      let id: number;
      if (!cur) {
        id = Number(ins.run({ ...e, key, tags: e.source }).lastInsertRowid);
        added++;
      } else {
        id = cur.id as number;
        const sets: string[] = [];
        const vals: Record<string, unknown> = { id };
        for (const f of FIELDS) {
          if (!cur[f] && e[f]) {
            sets.push(`${f} = @${f}`);
            vals[f] = e[f];
          }
        }
        const tags = new Set(String(cur.tags).split(',').filter(Boolean));
        if (!tags.has(e.source)) {
          tags.add(e.source);
          sets.push('tags = @tags');
          vals.tags = [...tags].join(',');
        }
        if (sets.length) db.prepare(`UPDATE notes SET ${sets.join(', ')} WHERE id = @id`).run(vals);
        merged++;
      }
      for (const x of e.examples) sentences += insSentence.run(id, x.jp, x.vi, e.source).changes;
    }
  })();
  return { added, merged, sentences };
}
