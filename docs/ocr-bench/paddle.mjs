import { PaddleOcrService, V5_ESLAV_MOBILE_MODEL, V5_CYRILLIC_MOBILE_MODEL } from 'ppu-paddle-ocr';
import { readdirSync, writeFileSync } from 'node:fs';
const which = process.argv[2];
const model = { eslav: V5_ESLAV_MOBILE_MODEL, cyr: V5_CYRILLIC_MOBILE_MODEL }[which];
const files = readdirSync('img').sort((a, b) => parseInt(a) - parseInt(b));
const svc = new PaddleOcrService({ model });
let t0 = Date.now(); await svc.initialize(); console.log('init ms', Date.now() - t0);
const out = {};
for (const f of files) {
  const t = Date.now();
  try { const r = await svc.recognize(process.cwd() + '/img/' + f); out[f] = { text: r.text, ms: Date.now() - t }; console.log(f, Date.now() - t, 'ms', r.text.length, 'chars'); }
  catch (e) { out[f] = { error: String(e) }; console.log(f, 'ERR', String(e).slice(0, 120)); }
}
writeFileSync(`paddle_${which}.json`, JSON.stringify(out, null, 1));
await svc.destroy();
