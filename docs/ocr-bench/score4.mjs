import { readFileSync } from 'node:fs';
import { extractNutrition } from '../../public/ocr.js';
const truth = Object.fromEntries(Object.entries(JSON.parse(readFileSync('truth_verified.json'))).filter(([, v]) => v.verified !== false));
const norm = (s) => (s || '').toLowerCase().replace(/ё/g, 'е').replace(/[^a-zа-я0-9\s]/g, ' ').split(/\s+/).filter((w) => w.length >= 3);
function lev(a, b) { const m = a.length, n = b.length; let p = Array.from({ length: n + 1 }, (_, j) => j); for (let i = 1; i <= m; i++) { const c = [i]; for (let j = 1; j <= n; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); p = c; } return p[n]; }
const cer = (t, h) => Math.min(1, lev(norm(t).join(' '), norm(h).join(' ')) / Math.max(1, norm(t).join(' ').length));
const recall = (t, full) => { const tw = norm(t), fw = new Set(norm(full)); const fl = [...fw]; let ok = 0; for (const w of tw) if (fw.has(w) || (w.length >= 5 && fl.some((x) => Math.abs(x.length - w.length) <= 1 && lev(x, w) <= 1))) ok++; return ok / tw.length; };
const close = (a, b, k) => a !== null && a !== undefined && Math.abs(a - b) <= (k === 'kcal' ? 1.5 : 0.06);
const K = ['kcal', 'protein', 'fat', 'carbs', 'sugars'];
const tess = JSON.parse(readFileSync('tess_site.json')), cloud = JSON.parse(readFileSync('cloud_real.json'));
const engines = {
  'Tesseract (сайт)': (f) => { const x = tess[f]; return { full: x.full || '', comp: x.text || '', nut: extractNutrition(x.full || '') }; },
  'Облако (функция)': (f) => { const x = cloud[f]; return x && !x.error ? { full: x.text, comp: x.text, nut: x.nutrition || {} } : { full: '', comp: '', nut: {}, err: true }; },
};
const rows = {};
for (const [name, get] of Object.entries(engines)) {
  const rec = [], cs = [], per = {}; let ok = 0, exp = 0, bad = 0, n = 0;
  for (const [f, t] of Object.entries(truth)) { if (!(f in cloud)) continue; const x = get(f); n++;
    if (t.comp) { const r = recall(t.comp, x.full); rec.push(r); cs.push(cer(t.comp, x.comp)); per[f] = r; }
    if (t.nut) for (const k of K) if (t.nut[k] != null) { exp++; if (close(x.nut[k], t.nut[k], k)) ok++; else if (x.nut[k] != null) bad++; } }
  const avg = (a) => a.reduce((p, q) => p + q, 0) / a.length;
  rows[name] = per;
  console.log(name.padEnd(18), `фото ${n} | слов найдено ${(avg(rec) * 100).toFixed(0)}% | CER ${(avg(cs) * 100).toFixed(0)}% | ≥80% слов: ${rec.filter((x) => x >= .8).length}/${rec.length} | КБЖУ верно ${ok}/${exp}, неверно ${bad}`);
}
const ms = Object.values(cloud).filter((x) => x.ms).map((x) => x.ms).sort((a, b) => a - b);
console.log('время облака: медиана', ms[Math.floor(ms.length / 2)], 'мс; макс', ms[ms.length - 1], 'мс; ошибок', Object.values(cloud).filter((x) => x.error).length);
console.log('\nфайл     Tesseract  Облако  readable');
for (const f of Object.keys(truth).filter((f) => truth[f].comp && f in cloud)) console.log(f.padEnd(9) + String(Math.round(rows['Tesseract (сайт)'][f] * 100)).padEnd(11) + String(Math.round(rows['Облако (функция)'][f] * 100)).padEnd(8) + (cloud[f].readable || ''));
console.log('\nфраза о следах у Heinz (16.jpg):', /следы/i.test(cloud['16.jpg']?.text || ''));
for (const f of Object.keys(truth)) if (truth[f].nut && cloud[f] && !cloud[f].error) for (const k of K) if (truth[f].nut[k] != null && !close(cloud[f].nutrition?.[k], truth[f].nut[k], k)) console.log('КБЖУ мимо:', f, k, 'эталон', truth[f].nut[k], 'облако', cloud[f].nutrition?.[k]);
