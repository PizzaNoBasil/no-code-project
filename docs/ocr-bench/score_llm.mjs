import { readFileSync, existsSync } from 'node:fs';
import { extractNutrition } from './ocr_site.mjs';
const truthAll = JSON.parse(readFileSync(process.env.TRUTH || 'truth.json'));
const truth = Object.fromEntries(Object.entries(truthAll).filter(([, v]) => v.verified !== false));
const llm = {}; for (const s of ['a', 'b', 'c', 'd']) { const f = `llm_haiku_${s}.json`; if (existsSync(f)) Object.assign(llm, JSON.parse(readFileSync(f))); }
const tess = JSON.parse(readFileSync('tess_site.json'));
const norm = (s) => (s || '').toLowerCase().replace(/ё/g, 'е').replace(/[^a-zа-я0-9\s]/g, ' ').split(/\s+/).filter((w) => w.length >= 3);
function lev(a, b) { const m = a.length, n = b.length; let p = Array.from({ length: n + 1 }, (_, j) => j); for (let i = 1; i <= m; i++) { const c = [i]; for (let j = 1; j <= n; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); p = c; } return p[n]; }
const cer = (t, h) => { const a = norm(t).join(' '), b = norm(h).join(' '); return Math.min(1, lev(a, b) / Math.max(1, a.length)); };
const recall = (t, full) => { const tw = norm(t), fw = new Set(norm(full)); const fl = [...fw]; let ok = 0; for (const w of tw) if (fw.has(w) || (w.length >= 5 && fl.some((x) => Math.abs(x.length - w.length) <= 1 && lev(x, w) <= 1))) ok++; return ok / tw.length; };
const close = (a, b, k) => a !== null && a !== undefined && Math.abs(a - b) <= (k === 'kcal' ? 1.5 : 0.06);
const K = ['kcal', 'protein', 'fat', 'carbs', 'sugars'];
const res = { 'Tesseract (сайт)': {}, 'Haiku (картинка → JSON)': {} };
for (const f of Object.keys(truth)) {
  const t = tess[f]; res['Tesseract (сайт)'][f] = { comp: t.text, full: t.full, nut: extractNutrition(t.full) };
  const l = llm[f]; if (l) res['Haiku (картинка → JSON)'][f] = { comp: l.composition || '', full: l.composition || '', nut: Object.fromEntries(K.map((k) => [k, l[k] ?? null])), readable: l.readable };
}
for (const [name, r] of Object.entries(res)) {
  const rec = [], cs = []; let ok = 0, exp = 0, bad = 0, n = 0;
  for (const [f, t] of Object.entries(truth)) { const x = r[f]; if (!x) continue; n++;
    if (t.comp) { rec.push(recall(t.comp, x.full)); cs.push(cer(t.comp, x.comp)); }
    if (t.nut) for (const k of K) if (t.nut[k] != null) { exp++; if (close(x.nut[k], t.nut[k], k)) ok++; else if (x.nut[k] != null) bad++; } }
  const avg = (a) => a.reduce((p, q) => p + q, 0) / a.length;
  console.log(name.padEnd(26), `фото ${n} | слов найдено ${(avg(rec) * 100).toFixed(0)}% | CER ${(avg(cs) * 100).toFixed(0)}% | ≥80% слов: ${rec.filter((x) => x >= 0.8).length}/${rec.length} | КБЖУ верно ${ok}/${exp}, неверно ${bad}`);
}
console.log('\nфайл     Tesseract  Haiku  (доля слов эталона, %)  readable');
for (const [f, t] of Object.entries(truth)) if (t.comp) { const a = res['Tesseract (сайт)'][f], b = res['Haiku (картинка → JSON)'][f]; console.log(f.padEnd(9), String(Math.round(recall(t.comp, a.full) * 100)).padEnd(10), b ? String(Math.round(recall(t.comp, b.full) * 100)).padEnd(6) : '-', b?.readable ?? ''); }
