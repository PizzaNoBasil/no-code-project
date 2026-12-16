import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dailyLimit, validateRequestBody, buildAnthropicRequest, parseAnthropicResponse, TOOL, MAX_IMAGE_BYTES, DEFAULT_MODEL } from '../supabase/functions/cloud-ocr/core.js';

const b64 = (n) => Buffer.alloc(n, 7).toString('base64');

test('validateRequestBody: принимает корректное изображение', () => {
  const r = validateRequestBody({ image: b64(300), mime: 'image/jpeg' });
  assert.equal(r.ok, true);
});

test('validateRequestBody: отклоняет чужие типы, мусор и слишком большие файлы', () => {
  assert.equal(validateRequestBody(null).ok, false);
  assert.equal(validateRequestBody({ image: b64(300), mime: 'image/gif' }).ok, false);
  assert.equal(validateRequestBody({ image: b64(300), mime: 'text/html' }).ok, false);
  assert.equal(validateRequestBody({ image: 'не base64!!', mime: 'image/png' }).ok, false);
  assert.equal(validateRequestBody({ image: 'QUJD', mime: 'image/png' }).ok, false);  // слишком короткое
  assert.equal(validateRequestBody({ image: b64(MAX_IMAGE_BYTES + 10), mime: 'image/png' }).ok, false);
  assert.equal(validateRequestBody({ image: 123, mime: 'image/png' }).ok, false);
});

test('buildAnthropicRequest: промпт, инструмент и модель задаёт сервер; ответ принудительно через инструмент', () => {
  const req = buildAnthropicRequest({ image: b64(300), mime: 'image/webp' });
  assert.equal(req.model, DEFAULT_MODEL);
  assert.deepEqual(req.tool_choice, { type: 'tool', name: TOOL.name });
  assert.match(req.system, /traces/);          // требование не пропускать фразу о следах
  assert.match(req.system, /инструкции/);       // защита от инструкций на картинке
  assert.equal(req.messages[0].content[0].source.media_type, 'image/webp');
});

test('parseAnthropicResponse: достаёт и очищает результат', () => {
  const resp = { content: [{ type: 'text', text: 'ок' }, { type: 'tool_use', name: 'record_label', input: { composition: 'молоко, сахар', traces: 'Может содержать следы сои', kcal: 95, protein: '3', fat: null, carbs: 14.6, sugars: 12, readable: 'good' } }] };
  const r = parseAnthropicResponse(resp);
  assert.equal(r.ok, true);
  assert.deepEqual(r.result, { composition: 'молоко, сахар', traces: 'Может содержать следы сои', kcal: 95, protein: null, fat: null, carbs: 14.6, sugars: 12, readable: 'good' });
});

test('parseAnthropicResponse: без вызова инструмента или с мусором — отказ, неизвестный readable становится partial', () => {
  assert.equal(parseAnthropicResponse({ content: [{ type: 'text', text: 'извините' }] }).ok, false);
  assert.equal(parseAnthropicResponse(null).ok, false);
  const r = parseAnthropicResponse({ content: [{ type: 'tool_use', name: 'record_label', input: { composition: 5, readable: 'отлично' } }] });
  assert.equal(r.ok, true);
  assert.equal(r.result.composition, '');
  assert.equal(r.result.readable, 'partial');
});

test('dailyLimit: у администратора 100, у остальных 20, значения можно переопределить', () => {
  assert.equal(dailyLimit('admin'), 100);
  assert.equal(dailyLimit('user'), 20);
  assert.equal(dailyLimit(undefined), 20);
  assert.equal(dailyLimit('admin', { user: 5, admin: 50 }), 50);
  assert.equal(dailyLimit('user', { user: 5, admin: 50 }), 5);
});

test('dailyLimit: некорректное значение даёт минимум 1, а не бесконечность или ноль', () => {
  assert.equal(dailyLimit('user', { user: NaN }), 1);
  assert.equal(dailyLimit('admin', { admin: 0 }), 1);
  assert.equal(dailyLimit('admin', { admin: 99.9 }), 99);
});
