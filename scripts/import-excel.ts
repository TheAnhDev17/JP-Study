import ExcelJS from 'exceljs';
import path from 'node:path';
import { openDb } from '../server/db';
import { readWorkbook, saveEntries } from '../server/importExcel';
import { readLessons, saveLessons } from '../server/lessons';

const file = process.argv[2];
if (!file) {
  console.error('Cách dùng: npm run import -- "<đường dẫn .xlsx>"');
  process.exit(1);
}
const db = openDb(path.resolve('data/app.db'));
const { entries, perSheet } = await readWorkbook(file);
console.table(perSheet);
const r = saveEntries(db, entries);
const total = db.prepare('SELECT COUNT(*) n FROM notes').get() as { n: number };
const sent = db.prepare('SELECT COUNT(*) n FROM sentences').get() as { n: number };
console.log(`Thêm mới ${r.added} từ, gộp ${r.merged} dòng trùng, ${r.sentences} câu ví dụ mới.`);
console.log(`Ngân hàng: ${total.n} từ, ${sent.n} câu.`);

const wb = new ExcelJS.Workbook();
await wb.xlsx.readFile(file);
const lessons = readLessons(wb);
saveLessons(db, lessons);
const by = lessons.reduce<Record<string, number>>((a, l) => ((a[l.kind] = (a[l.kind] ?? 0) + 1), a), {});
console.log('Bài học (kính ngữ / mail):', by);
