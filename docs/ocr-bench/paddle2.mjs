import { PaddleOcrService, V5_ESLAV_MOBILE_MODEL, V6_SMALL_MODEL } from 'ppu-paddle-ocr';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { readdirSync, writeFileSync } from 'node:fs';
const [modelName, variant] = process.argv.slice(2);
const BASE='https://huggingface.co/snowfluke/ppu-paddle-ocr-models/resolve/main';
const model = { eslav: V5_ESLAV_MOBILE_MODEL, v6s: V6_SMALL_MODEL, eslavsrv: { detection: BASE+'/detection/PP-OCRv5_server_det_infer.onnx', recognition: BASE+'/recognition/multi/eslav/v5/eslav_PP-OCRv5_mobile_rec_infer.onnx', charactersDictionary: BASE+'/recognition/multi/eslav/v5/ppocrv5_eslav_dict.txt' } }[modelName];
const det = { big: { maxSideLength: 1920, minimumAreaThreshold: 20 }, auto: { maxSideLength: 'auto', minimumAreaThreshold: 20 }, up: { maxSideLength: 1920, minimumAreaThreshold: 20 } }[variant];
const files = readdirSync('img').sort((a, b) => parseInt(a) - parseInt(b));
const svc = new PaddleOcrService({ model, detection: det });
await svc.initialize();
const out = {};
for (const f of files) {
  const t = Date.now(); let input = process.cwd() + '/img/' + f;
  try {
    if (variant === 'up') { const im = await loadImage(input); const s = Math.max(im.width, im.height) < 1100 ? 2.5 : 1; const c = createCanvas(Math.round(im.width * s), Math.round(im.height * s)); const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(im, 0, 0, c.width, c.height); input = c; }
    const r = await svc.recognize(input); out[f] = { text: r.text, ms: Date.now() - t };
  } catch (e) { out[f] = { text: '', error: String(e).slice(0, 100), ms: Date.now() - t }; }
}
writeFileSync(`paddle_${modelName}_${variant}.json`, JSON.stringify(out, null, 1));
console.log('done', modelName, variant, Object.values(out).filter((v) => v.error).length, 'errors');
await svc.destroy();
