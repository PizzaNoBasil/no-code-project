// Подсказки, которые не меняют вердикт, но помогают разобраться: срок годности по тексту этикетки, язык этикетки,
// соответствие названия и состава. Чистые функции (без браузера), покрыты тестами.
import { normalize, ingredientsOf } from './analyzer.js';

/* ───────────── Срок годности ───────────── */

const UNIT_DAYS = [[/^(?:час\S*)$/, 1 / 24], [/^(?:сут\S*|дн\S*|день)$/, 1], [/^(?:мес\S*)$/, 30], [/^(?:год\S*|лет)$/, 365]];
const D = '(\\d{1,2})\\s*[.\\-/ ]\\s*(\\d{1,2})\\s*[.\\-/ ]\\s*(\\d{2,4})';
const MY = '(\\d{1,2})\\s*[.\\-/]\\s*(\\d{4})';

function mkDate(d, m, y) {
  y = Number(y); if (y < 100) y += 2000;
  d = Number(d); m = Number(m);
  if (y < 2000 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCMonth() === m - 1 ? dt : null;
}
const fmt = (d) => d.toISOString().slice(8, 10) + '.' + d.toISOString().slice(5, 7) + '.' + d.toISOString().slice(0, 4);

/**
 * Ищет в тексте этикетки дату «годен до», дату изготовления и срок годности (суток/месяцев/лет).
 * @returns {{bestBefore:string|null, madeOn:string|null, shelfLife:string|null, expiresOn:string|null, expired:boolean}|null}
 */
export function extractDates(text, now = new Date()) {
  const t = String(text).toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ');
  let bestBefore = null, madeOn = null, shelf = null;

  let m = new RegExp('(?:годен\\s+до|употребить\\s+до|срок\\s+годности\\s+до|best\\s+before)\\s*[:\\-]?\\s*' + D, 'u').exec(t);
  if (m) bestBefore = mkDate(m[1], m[2], m[3]);
  if (!bestBefore) {
    m = new RegExp('(?:годен\\s+до|употребить\\s+до|срок\\s+годности\\s+до)\\s*[:\\-]?\\s*' + MY, 'u').exec(t);
    if (m) { const my = mkDate(1, m[1], m[2]); if (my) bestBefore = new Date(Date.UTC(my.getUTCFullYear(), my.getUTCMonth() + 1, 0)); } // конец месяца
  }
  m = new RegExp('(?:дата\\s+изготовления|изготовлено|произведено|дата\\s+производства|дата\\s+розлива)\\s*[:\\-]?\\s*' + D, 'u').exec(t);
  if (m) madeOn = mkDate(m[1], m[2], m[3]);

  m = /(?:срок\s+годности|годен\s+в\s+течение|хранить\s+не\s+более)\s*[:\-–—]?\s*(?:не\s+более\s+)?(\d{1,3})\s*(суток|сутки|дней|дня|день|месяц\S*|мес\S*|лет|года|год|часов|часа|час)(?![\p{L}])/u.exec(t);
  if (m) { const k = UNIT_DAYS.find(([re]) => re.test(m[2])); if (k) shelf = { n: Number(m[1]), unit: m[2], days: Number(m[1]) * k[1] }; }

  let expires = bestBefore;
  if (!expires && madeOn && shelf && shelf.days >= 1) expires = new Date(madeOn.getTime() + Math.round(shelf.days) * 86400000);
  if (!bestBefore && !madeOn && !shelf) return null;
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return {
    bestBefore: bestBefore ? fmt(bestBefore) : null,
    madeOn: madeOn ? fmt(madeOn) : null,
    shelfLife: shelf ? `${shelf.n} ${shelf.unit}` : null,
    expiresOn: expires ? fmt(expires) : null,
    expired: Boolean(expires && expires.getTime() < today),
  };
}

/* ───────────── Язык этикетки ───────────── */

const KZ_LETTERS = /[әғқңөұүһ]/giu;

/**
 * Предупреждение, если этикетка не на русском: словарь и распознавание русские, поэтому «ничего не найдено» на чужом языке ничего не гарантирует.
 * @returns {{kind:'latin'|'kazakh', message:string}|null}
 */
export function labelLanguageHint(text) {
  const t = String(text);
  const letters = t.match(/\p{L}/gu) || [];
  if (letters.length < 30) return null;
  const cyr = letters.filter((c) => /[а-яё]/i.test(c) || KZ_LETTERS.test(c)).length;
  KZ_LETTERS.lastIndex = 0;
  const kz = (t.match(KZ_LETTERS) || []).length + (/[кқ][ұу]рамы\s*:/iu.test(t) ? 3 : 0);
  const lat = letters.filter((c) => /[a-z]/i.test(c)).length;
  if (lat / letters.length > 0.6) return { kind: 'latin', message: 'Похоже, этикетка не на русском. Распознавание и словарь рассчитаны на русский язык, поэтому «совпадений нет» здесь ничего не гарантирует: проверьте состав сами.' };
  if (kz >= 3 && cyr > 0) return { kind: 'kazakh', message: 'На этикетке есть казахский текст. Мы читаем только русскую часть; совпадений в казахской части состава мы не ищем.' };
  return null;
}

/* ───────────── Название и состав ───────────── */

// Слово в названии → какие ингредиенты ожидаем среди первых трёх (первый ингредиент — тот, которого больше всего).
const NAME_RULES = [
  { name: /молочн|молоко|кефир|йогурт|сметан|творог|сливк|мороженое|сырок/u, label: 'молочный продукт', comp: /молок|сливк|творог|кефир|сметан|йогурт|казеин|сыворотк|сыр(?![\p{L}])/u },
  { name: /мясн|колбас|сосиск|ветчин|сардельк|паштет|фарш/u, label: 'мясной продукт', comp: /мяс|свинин|говядин|курин|индейк|баранин|цыпл|печень|телятин|кролик/u },
  { name: /рыб|шпрот|сельд|тунец|лосос|скумбри|килька|икра/u, label: 'рыбный продукт', comp: /рыб|сельд|шпрот|тунец|лосос|скумбри|килька|форел|икр|горбуш|сайра|минтай|треск/u },
  { name: /шоколад/u, label: 'шоколад', comp: /какао|шоколад/u },
  { name: /сыр(?![\p{L}])|сырн/u, label: 'сыр', comp: /молок|сыр|сливк|казеин/u },
];

/**
 * Сопоставляет название продукта с составом: что указано первым (его по массе больше всего) и совпадает ли с названием.
 * @returns {{first:string, mismatch:string|null}|null}
 */
export function nameVsComposition(name, composition) {
  const items = ingredientsOf(composition);
  if (!items.length) return null;
  const clean = (s) => s.replace(/\(.*$/u, '').replace(/[^\p{L}\p{N}\s-]/gu, ' ').replace(/\s+/g, ' ').trim();
  const first = clean(items[0]).slice(0, 60);
  if (!first) return null;
  const n = normalize(name);
  const top3 = items.slice(0, 3).join(' ');
  for (const r of NAME_RULES) {
    if (r.name.test(n) && !r.comp.test(top3)) {
      return { first, mismatch: `В названии указан ${r.label}, но среди первых трёх ингредиентов его основы нет. Больше всего в составе: «${first}».` };
    }
  }
  return { first, mismatch: null };
}
