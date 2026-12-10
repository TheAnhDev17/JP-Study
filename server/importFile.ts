/** Import any Excel / CSV: preview the sheets, then map columns → fields. */
import ExcelJS from 'exceljs';
import crypto from 'node:crypto';
import type { ImportField, ImportPreview } from '../shared/types';
import type { DB } from './db';
import { cellText, saveEntries, type Entry } from './importExcel';
import { cleanReading, parseExamples, parseHeadword, text } from './parse';

type Grid = string[][];
const uploads = new Map<string, { file: string; sheets: { name: string; grid: Grid }[]; at: number }>();

/** RFC 4180-ish CSV / TSV parser. */
export function parseCsv(src: string): Grid {
  const sep = (src.split('\n')[0].match(/\t/g)?.length ?? 0) > (src.split('\n')[0].match(/,/g)?.length ?? 0) ? '\t' : ',';
  const rows: Grid = [];
  let row: string[] = [];
  let cell = '';
  let q = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (q) {
      if (c === '"' && src[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"' && cell === '') q = true;
    else if (c === sep) {
      row.push(cell);
      cell = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += c;
  }
  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim()));
}

/** UTF-8 (with / without BOM); falls back to Shift_JIS (CSV saved by Japanese Excel). */
export function decodeText(buf: Buffer): string {
  const utf8 = new TextDecoder('utf-8').decode(buf).replace(/^﻿/, '');
  if (!utf8.includes('�')) return utf8;
  try {
    return new TextDecoder('shift_jis').decode(buf);
  } catch {
    return utf8;
  }
}

export async function preview(buf: Buffer, file: string): Promise<ImportPreview> {
  const sheets: { name: string; grid: Grid }[] = [];
  if (/\.(csv|tsv|txt)$/i.test(file)) {
    sheets.push({ name: file, grid: parseCsv(decodeText(buf)) });
  } else if (/\.xlsx$/i.test(file)) {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf as unknown as ArrayBuffer);
    wb.eachSheet((ws) => {
      const grid: Grid = [];
      ws.eachRow({ includeEmpty: false }, (row) => {
        const cells: string[] = [];
        for (let c = 1; c <= Math.min(ws.columnCount, 26); c++) cells.push(cellText(row.getCell(c).value) ?? '');
        if (cells.some((c) => c.trim())) grid.push(cells);
      });
      if (grid.length) sheets.push({ name: ws.name, grid });
    });
  } else throw new Error('Chỉ nhận .xlsx, .csv, .tsv, .txt');
  if (!sheets.length) throw new Error('File không có dữ liệu.');
  const id = crypto.randomUUID();
  for (const [k, v] of uploads) if (Date.now() - v.at > 3600_000) uploads.delete(k);
  uploads.set(id, { file, sheets, at: Date.now() });
  return {
    id,
    file,
    sheets: sheets.map((s) => ({
      name: s.name,
      rows: s.grid.length,
      columns: Math.max(...s.grid.slice(0, 50).map((r) => r.length)),
      sample: s.grid.slice(0, 6).map((r) => r.map((c) => c.slice(0, 120))),
    })),
  };
}

export interface CommitInput {
  id: string;
  sheet: string;
  header: boolean;
  /** column index → field */
  mapping: Record<string, ImportField | ''>;
  tag: string;
}

export function commit(db: DB, inp: CommitInput) {
  const up = uploads.get(inp.id);
  if (!up) throw new Error('Phiên nhập file đã hết hạn, chọn lại file.');
  const sheet = up.sheets.find((s) => s.name === inp.sheet);
  if (!sheet) throw new Error('Không thấy sheet.');
  const col = (f: ImportField) => {
    const e = Object.entries(inp.mapping).find(([, v]) => v === f);
    return e ? Number(e[0]) : -1;
  };
  const wc = col('word');
  if (wc < 0) throw new Error('Cần chọn cột “Từ”.');
  const tag = (inp.tag || 'import').trim().toLowerCase().replace(/[^a-z0-9\-_]+/g, '-').slice(0, 30) || 'import';
  const maxRank = (db.prepare('SELECT MAX(rank) r FROM notes').get() as { r: number | null }).r ?? 0;
  const base = Math.ceil(maxRank / 100_000 + 1) * 100_000;
  const get = (r: string[], f: ImportField) => {
    const c = col(f);
    return c >= 0 ? r[c] ?? '' : '';
  };
  const entries: (Entry & { rank: number })[] = [];
  sheet.grid.slice(inp.header ? 1 : 0).forEach((r, i) => {
    const h = parseHeadword(r[wc] ?? '');
    if (!h || h.word.length > 80) return;
    const examples = parseExamples(get(r, 'examples'));
    const ej = text(get(r, 'example_jp'));
    if (ej) examples.unshift({ jp: ej, vi: text(get(r, 'example_vi')) });
    entries.push({
      word: h.word,
      reading: cleanReading(get(r, 'reading')) ?? h.reading,
      han_viet: text(get(r, 'han_viet'))?.toLowerCase() ?? null,
      meaning_vi: text(get(r, 'meaning_vi')) ?? h.meaning_vi,
      meaning_en: text(get(r, 'meaning_en')) ?? h.meaning_en,
      usage: text(get(r, 'usage')),
      note: text(get(r, 'note')),
      source: tag,
      examples,
      rank: base + i,
    });
  });
  const res = saveEntries(db, entries);
  uploads.delete(inp.id);
  return { ...res, rows: entries.length, tag };
}
