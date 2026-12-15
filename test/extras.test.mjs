import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractDates, labelLanguageHint, nameVsComposition } from '../public/extras.js';
import { findAdditives } from '../public/additives.js';
import { ingredientsOf } from '../public/analyzer.js';

const NOW = new Date(Date.UTC(2026, 11, 16));

test('extractDates: годен до, дата изготовления и срок годности', () => {
  const r = extractDates('Дата изготовления: 10.12.2026. Срок годности 30 суток. Годен до 09.01.2027', NOW);
  assert.deepEqual([r.madeOn, r.bestBefore, r.shelfLife, r.expiresOn, r.expired], ['10.12.2026', '09.01.2027', '30 суток', '09.01.2027', false]);
});

test('extractDates: срок считается от даты изготовления; истёкший срок помечается', () => {
  const r = extractDates('Изготовлено 01.01.2026. Срок годности: 6 месяцев', NOW);
  assert.equal(r.expiresOn, '30.06.2026');
  assert.equal(r.expired, true);
  assert.equal(extractDates('годен до 12.2027', NOW).bestBefore, '31.12.2027');
  assert.equal(extractDates('годен до 07/02/10', new Date(Date.UTC(2026, 0, 1))).expired, true);
});

test('extractDates: нет дат — null; невозможные даты не принимаются', () => {
  assert.equal(extractDates('Состав: молоко, сахар', NOW), null);
  assert.equal(extractDates('годен до 45.13.2026', NOW), null);
});

test('labelLanguageHint: латиница и казахский текст; русский — без предупреждения', () => {
  assert.equal(labelLanguageHint('Ingredients: water, sugar, salt, natural flavouring, citric acid, preservative potassium sorbate').kind, 'latin');
  assert.equal(labelLanguageHint('Состав: масло подсолнечное, вода, сахар, яичный желток. Құрамы: күнбағыс майы, су, қант, жұмыртқа сарысы').kind, 'kazakh');
  assert.equal(labelLanguageHint('Состав: масло подсолнечное, вода, сахар, яичный желток, соль, горчичный порошок, консервант E202'), null);
  assert.equal(labelLanguageHint('E621'), null);
});

test('nameVsComposition: первый ингредиент и несоответствие названию', () => {
  assert.equal(nameVsComposition('Йогурт клубничный', 'Молоко, клубника, сахар').mismatch, null);
  assert.equal(nameVsComposition('Молочный коктейль', 'Вода, сахар, сухое молоко, загуститель').mismatch, null); // молоко среди первых трёх
  const r = nameVsComposition('Молочный коктейль', 'Вода, сахар, пальмовое масло, ароматизатор, молочный белок');
  assert.match(r.mismatch, /молочный продукт/);
  assert.equal(r.first, 'вода');
  assert.equal(nameVsComposition('Печенье', 'Мука, сахар').mismatch, null);
  assert.equal(nameVsComposition('Печенье', ''), null);
});

test('findAdditives: коды, названия словами, суффиксы и неизвестные коды', () => {
  const r = findAdditives('Вода, сахар, усилитель вкуса Е621, краситель Е150d, консервант Е-211, E9999, аспартам, кармин');
  assert.deepEqual(r.known.map((x) => x.code), ['E621', 'E150D', 'E211', 'E951', 'E120']);
  assert.deepEqual(r.unknown.map((x) => x.code), ['E9999']);
  assert.equal(r.known[0].position, 3);
  assert.deepEqual(findAdditives('Молоко, сахар').known, []);
});

test('ingredientsOf: верхний уровень без разбиения скобок и десятичных запятых', () => {
  assert.deepEqual(ingredientsOf('Состав: маргарин (масла, вода), сахар 12,5%, соль'), ['маргарин (масла, вода)', 'сахар 12,5%', 'соль']);
});
