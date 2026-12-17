import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyCorrections, compileRules, BUILTIN_RULES } from '../js/corrections.js';

const builtin = compileRules(BUILTIN_RULES);
const fix = (s) => applyCorrections(s, builtin);

test('組み込み: 聞き違いの言い回しを直す', () => {
  assert.equal(fix('the monitoring visual report was late'), 'the monitoring visit report was late');
  assert.equal(fix('all the munching reports'), 'all the monitoring reports');
  assert.equal(fix('from the site to the munch and visit report review'), 'from the site to the monitoring visit report review');
  assert.equal(fix("safety issues and I'm blinded considerations"), 'safety issues and unblinded considerations');
  assert.equal(fix('I have a database sock coming up'), 'I have a database lock coming up');
});

test('組み込み: 略語を大文字にする（複数形も）', () => {
  assert.equal(fix('checked the tmf and the icf'), 'checked the TMF and the ICF');
  assert.equal(fix('some of our Sops are being updated'), 'some of our SOPs are being updated');
  assert.equal(fix('by gcp'), 'by GCP');
  assert.equal(fix('the imp that we are testing'), 'the IMP that we are testing');
});

test('組み込み: Pi は大文字小文字を区別して PI にする', () => {
  assert.equal(fix('the fact that Pi had changed'), 'the fact that PI had changed');
  assert.equal(fix('the value of pi is 3.14'), 'the value of pi is 3.14');
  assert.equal(fix('a pilot study'), 'a pilot study');
});

test('単語の途中では一致させない', () => {
  assert.equal(fix('important impact'), 'important impact');
  assert.equal(fix('the crane and sopranos'), 'the crane and sopranos');
  assert.equal(fix('tmf2 is a code'), 'tmf2 is a code');
});

test('2回掛けても結果は同じ', () => {
  const s = "Pi said the munching reports and I'm blinded considerations in the tmf";
  assert.equal(fix(fix(s)), fix(s));
});

test('長い言い回しを優先し、置き換えた結果にもう一度掛けない', () => {
  const rules = compileRules([
    { from: 'alpha', to: 'beta' },
    { from: 'beta', to: 'gamma' },
    { from: 'alpha report', to: 'ALPHA REPORT' },
  ]);
  assert.equal(applyCorrections('alpha report and alpha', rules), 'ALPHA REPORT and beta');
});

test('並びで先の規則が優先される（利用者の規則を先に置く）', () => {
  const rules = compileRules([{ from: 'tmf', to: 'tmf' }, ...BUILTIN_RULES]);
  assert.equal(applyCorrections('the tmf', rules), 'the tmf');
});

test('空白の数や曲がったアポストロフィの違いを吸収する', () => {
  assert.equal(fix('monitoring   visual report'), 'monitoring visit report');
  assert.equal(fix('so I’m blinded considerations'), 'so unblinded considerations');
  assert.equal(fix('I’m blinded considerations'), 'Unblinded considerations');
});

test('規則の配列をそのまま渡してもよい・空や不正な規則は無視', () => {
  assert.equal(applyCorrections('foo bar', [{ from: 'foo', to: 'baz' }, { from: '', to: 'x' }]), 'baz bar');
  assert.equal(applyCorrections('foo', []), 'foo');
  assert.equal(applyCorrections('', builtin), '');
  assert.equal(applyCorrections(null, builtin), '');
});

test('文頭で元が大文字なら、置き換えた語も大文字で始める', () => {
  assert.equal(fix('Munching reports are late'), 'Monitoring reports are late');
  assert.equal(fix('munching reports are late'), 'monitoring reports are late');
  assert.equal(fix('The munching reports'), 'The monitoring reports');
});

test('正規表現の記号を含む語もそのまま一致する', () => {
  const rules = compileRules([{ from: 'c++ (beta)', to: 'C++' }]);
  assert.equal(applyCorrections('we use c++ (beta) now', rules), 'we use C++ now');
});
