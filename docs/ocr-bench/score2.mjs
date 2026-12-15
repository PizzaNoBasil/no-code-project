import { readFileSync } from 'node:fs';
import { extractComposition, extractNutrition } from './ocr_site.mjs';
const truthAll = JSON.parse(readFileSync(process.env.TRUTH || 'truth.json'));
const truth = Object.fromEntries(Object.entries(truthAll).filter(([, v]) => v.verified !== false));
const eng = {
  'Tesseract (как на сайте)': (() => { const d = JSON.parse(readFileSync('tess_site.json')); return Object.fromEntries(Object.entries(d).map(([k, v]) => [k, { full: v.full || '', comp: v.text || '', ms: v.ms }])); })(),
};
for (const w of ['eslav', 'cyr', 'eslav_big', 'eslav_up', 'v6s_auto', 'eslavsrv_big', 'eslavsrv_up']) {
  const d = JSON.parse(readFileSync(`paddle_${w}.json`));
  eng['Paddle ' + w] = Object.fromEntries(Object.entries(d).map(([k, v]) => { const t = (v.text || '').replace(/\n/g, ' '); return [k, { full: t, comp: extractComposition(t), ms: v.ms }]; }));
}
const norm = (s) => s.toLowerCase().replace(/ё/g, 'е').replace(/[^a-zа-я0-9\s]/g, ' ').split(/\s+/).filter((w) => w.length >= 3);
function lev(a, b) { const m = a.length, n = b.length; let p = Array.from({ length: n + 1 }, (_, j) => j); for (let i = 1; i <= m; i++) { const c = [i]; for (let j = 1; j <= n; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); p = c; } return p[n]; }
const cer = (t, h) => { const a = norm(t).join(' '), b = norm(h).join(' '); return lev(a, b) / Math.max(1, a.length); };
const recall = (t, full) => { const tw = norm(t), fw = new Set(norm(full)); const fl = [...fw]; let ok = 0; for (const w of tw) if (fw.has(w) || (w.length >= 5 && fl.some((x) => Math.abs(x.length - w.length) <= 1 && lev(x, w) <= 1))) ok++; return ok / tw.length; };
const close = (a, b, k) => a !== null && a !== undefined && Math.abs(a - b) <= (k === 'kcal' ? 1.5 : 0.06);
const rows = {};
for (const [name, res] of Object.entries(eng)) {
  const per = []; let nutOk = 0, nutExp = 0, nutBad = 0, ms = [];
  for (const [f, t] of Object.entries(truth)) {
    const r = res[f]; if (!r) continue; ms.push(r.ms);
    if (t.comp) per.push({ f, rec: recall(t.comp, r.full), cer: Math.min(1, cer(t.comp, r.comp)) });
    if (t.nut) { const n = extractNutrition(r.full); for (const k of ['kcal', 'protein', 'fat', 'carbs', 'sugars']) { if (t.nut[k] !== null && t.nut[k] !== undefined) { nutExp++; if (close(n[k], t.nut[k], k)) nutOk++; else if (n[k] !== null) nutBad++; } } }
  }
  const avg = (a) => a.reduce((x, y) => x + y, 0) / a.length;
  rows[name] = { n: per.length, recall: avg(per.map((p) => p.rec)), cer: avg(per.map((p) => p.cer)), good80: per.filter((p) => p.rec >= 0.8).length, nutOk, nutExp, nutBad, medMs: ms.sort((a, b) => a - b)[Math.floor(ms.length / 2)], per };
}
for (const [k, v] of Object.entries(rows)) console.log(k.padEnd(28), `слов найдено ${(v.recall * 100).toFixed(0)}%  | CER состава ${(v.cer * 100).toFixed(0)}% | фото ≥80% слов: ${v.good80}/${v.n} | КБЖУ верно ${v.nutOk}/${v.nutExp}, неверно ${v.nutBad} | медиана ${v.medMs} мс`);
console.log('\nпо фото (доля найденных слов состава, %):');
const files = Object.keys(truth).filter((f) => truth[f].comp);
console.log('файл'.padEnd(9) + Object.keys(rows).map((k) => k.slice(0, 14).padEnd(16)).join(''));
for (const f of files) console.log(f.padEnd(9) + Object.values(rows).map((v) => String(Math.round(v.per.find((p) => p.f === f).rec * 100)).padEnd(16)).join(''));
