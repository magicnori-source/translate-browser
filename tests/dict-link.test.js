import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encodeDictHash, decodeDictHash, DICT_HASH_PREFIX } from '../js/dict-link.js';

// テストの名前はすべて架空のもの
test('辞書のテキストをリンク用に変換し、元に戻せる（日本語・記号・改行を含む）', () => {
  const text = '# メモ\nzorba study => ZORBA study\nZORBA = ZORBA（化合物の名前）\nQuillan\n＝＞ ⇒ → +/=';
  const hash = encodeDictHash(text);
  assert.ok(hash.startsWith(DICT_HASH_PREFIX));
  assert.match(hash.slice(DICT_HASH_PREFIX.length), /^v1\.\d+\.[A-Za-z0-9_-]+$/); // URL でそのまま使える文字だけ
  assert.equal(decodeDictHash(hash), text);
});

test('辞書のリンクでない・壊れている・空のときは null', () => {
  assert.equal(decodeDictHash(''), null);
  assert.equal(decodeDictHash('#top'), null);
  assert.equal(decodeDictHash('#dict='), null);
  assert.equal(decodeDictHash('#dict=@@@'), null);
  assert.equal(decodeDictHash(encodeDictHash('   ')), null);
  assert.equal(decodeDictHash('#dict=v1.1._w'), null); // UTF-8 として正しくないバイト列
  assert.equal(decodeDictHash('#dict=em9yYmE'), null); // 古い形式・版なし
  assert.equal(decodeDictHash(null), null);
});

test('途中で切れたリンク・末尾に余計な文字が付いたリンクは null', () => {
  const hash = encodeDictHash('zorba study => ZORBA study\nZORBA = ZORBA（化合物の名前）\nQuillan');
  for (let cut = 1; cut <= 12; cut++) assert.equal(decodeDictHash(hash.slice(0, -cut)), null, `末尾を${cut}文字削った場合`);
  assert.equal(decodeDictHash(hash + '.'), null);
  assert.equal(decodeDictHash(hash + '%29'), null);
});

test('長すぎる辞書は受け付けない', () => {
  assert.equal(decodeDictHash(encodeDictHash('a'.repeat(50001))), null);
  assert.equal(decodeDictHash(encodeDictHash('a'.repeat(50000))).length, 50000);
});
