import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseUserDict, collectHints, MAX_HINTS, MAX_LINES } from '../js/user-dict.js';
import { parseGlossaryCsv, mergeGlossary } from '../js/glossary.js';

// テストの名前はすべて架空のもの
test('置き換え・用語・ヒント・コメントを読み分ける', () => {
  const d = parseUserDict([
    '# コメント',
    '',
    'zorb study => ZORB study',
    'ZORB = ZORB（化合物テーマ名）',
    'Quilla',
  ].join('\n'));
  assert.deepEqual(d.rules, [{ from: 'zorb study', to: 'ZORB study' }]);
  assert.deepEqual(d.terms, [{ en: 'ZORB', ja: 'ZORB（化合物テーマ名）' }]);
  assert.deepEqual(d.hints, ['Quilla']);
  assert.deepEqual(d.errors, []);
});

test('全角の記号・矢印・全角空白も受け付ける', () => {
  const d = parseUserDict('ａ　b ＝＞ c\nfoo ⇒ bar\nbaz → qux\nterm ＝ 用語\n＃ コメント');
  assert.deepEqual(d.rules.map(r => r.to), ['c', 'bar', 'qux']);
  assert.deepEqual(d.terms, [{ en: 'term', ja: '用語' }]);
  assert.deepEqual(d.hints, []);
});

test('=> は = より先に判定する', () => {
  const d = parseUserDict('a => b');
  assert.equal(d.rules.length, 1);
  assert.equal(d.terms.length, 0);
});

test('不正な行はエラーにして使わない', () => {
  const d = parseUserDict('=> b\na =>\n= x\na => b => c');
  assert.equal(d.rules.length, 0);
  assert.equal(d.terms.length, 0);
  assert.deepEqual(d.errors.map(e => e.line), [1, 2, 3, 4]);
});

test('ヒントの重複を除き、上限を超えた分は使わない', () => {
  const many = Array.from({ length: MAX_HINTS + 5 }, (_, i) => `word${i}`);
  const d = parseUserDict(['Alpha', 'alpha', ...many].join('\n'));
  assert.equal(d.hints.length, MAX_HINTS);
  assert.equal(d.hints[0], 'Alpha');
  assert.ok(d.errors.some(e => /件まで/.test(e.msg)));
});

test('行数の上限を超えた分は使わない', () => {
  const d = parseUserDict(Array.from({ length: MAX_LINES + 3 }, (_, i) => `a${i} => b${i}`).join('\n'));
  assert.equal(d.rules.length, MAX_LINES);
  assert.ok(d.errors.length >= 1);
});

test('空・null でも落ちない', () => {
  assert.deepEqual(parseUserDict(''), { rules: [], terms: [], hints: [], errors: [] });
  assert.deepEqual(parseUserDict(null), { rules: [], terms: [], hints: [], errors: [] });
});

test('collectHints: ヒント → 置き換え先 → 用語 → 組み込みの順で、重複なし・上限まで', () => {
  const d = parseUserDict('Quilla\nzorb => ZORB\nZORB = ゾーブ\nTerm = 用語');
  assert.deepEqual(collectHints(d, ['TMF', 'quilla']), ['Quilla', 'ZORB', 'Term', 'TMF']);
  assert.deepEqual(collectHints(d, ['TMF'], 2), ['Quilla', 'ZORB']);
  assert.deepEqual(collectHints(null, ['TMF']), ['TMF']);
});

test('parseGlossaryCsv: 見出しを除き、引用符の中のカンマに対応する', () => {
  const csv = '﻿英語,日本語訳,分野,メモ\nclinical trial,臨床試験,一般,\n"foo, bar","フー、""バー""",分野,メモ\r\n,空,,\nonly-en,,,\n';
  assert.deepEqual(parseGlossaryCsv(csv), [
    { en: 'clinical trial', ja: '臨床試験', field: '一般', memo: '' },
    { en: 'foo, bar', ja: 'フー、"バー"', field: '分野', memo: 'メモ' },
  ]);
});

test('mergeGlossary: 利用者の用語を優先する', () => {
  const out = mergeGlossary([{ en: 'PI', ja: '責任医師' }], [{ en: 'pi', ja: '治験責任医師' }, { en: 'IP', ja: '治験薬' }]);
  assert.deepEqual(out, [{ en: 'PI', ja: '責任医師' }, { en: 'IP', ja: '治験薬' }]);
});
