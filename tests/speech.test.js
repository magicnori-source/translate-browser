import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createSpeechSource, normalizePhrases } from '../js/speech.js';

// ---- モック ----
let instances = [];
let saved = null;
const KEYS = ['SpeechRecognition', 'webkitSpeechRecognition', 'SpeechRecognitionPhrase'];

class MockPhrase {
  constructor(phrase, boost = 1.0) { this.phrase = phrase; this.boost = boost; }
}

function makeSR({ withPhrases = true } = {}) {
  class MockSR {
    constructor() {
      this.started = false;
      this.aborted = false;
      instances.push(this);
    }
    start() { this.started = true; }
    stop() {}
    abort() { this.aborted = true; }
  }
  MockSR.prototype.processLocally = false;
  if (withPhrases) MockSR.prototype.phrases = [];
  return MockSR;
}

function install({ withPhrases = true, withPhraseCtor = true } = {}) {
  globalThis.SpeechRecognition = makeSR({ withPhrases });
  if (withPhraseCtor) globalThis.SpeechRecognitionPhrase = MockPhrase;
  else delete globalThis.SpeechRecognitionPhrase;
}

beforeEach(() => {
  instances = [];
  saved = {};
  for (const k of KEYS) saved[k] = Object.getOwnPropertyDescriptor(globalThis, k);
});

afterEach(() => {
  for (const k of KEYS) {
    if (saved[k]) Object.defineProperty(globalThis, k, saved[k]);
    else delete globalThis[k];
  }
  saved = null;
});

const sleep = ms => new Promise(ok => setTimeout(ok, ms));

// 再開のタイマーが動くまで待つ（新しいインスタンスができるまで）
async function waitForInstances(n, limitMs = 3000) {
  const t0 = Date.now();
  while (instances.length < n && Date.now() - t0 < limitMs) await sleep(20);
}

// ---- テスト ----

test('(a) 対応している環境では phrases が設定される', () => {
  install();
  const src = createSpeechSource({ lang: 'en-US', phrases: ['ZORBA', 'VEXa'] });
  src.start();
  try {
    assert.equal(instances.length, 1);
    const r = instances[0];
    assert.equal(r.processLocally, true);
    assert.equal(r.started, true);
    assert.ok(Array.isArray(r.phrases));
    assert.deepEqual(r.phrases.map(p => p.phrase), ['ZORBA', 'VEXa']);
    assert.ok(r.phrases.every(p => p instanceof MockPhrase && typeof p.boost === 'number' && p.boost > 0));
    assert.equal(src.hintsActive(), true);
  } finally { src.stop(); }
  assert.equal(src.hintsActive(), false);
});

test('(a) phrases が空なら設定しない', () => {
  install();
  const src = createSpeechSource({ lang: 'en-US' });
  src.start();
  try {
    assert.deepEqual(instances[0].phrases, []); // プロトタイプの既定値のまま
    assert.ok(!Object.prototype.hasOwnProperty.call(instances[0], 'phrases'));
    assert.equal(src.hintsActive(), false);
  } finally { src.stop(); }
});

test('(b) SpeechRecognitionPhrase がなければ設定しない', () => {
  install({ withPhraseCtor: false });
  const states = [];
  const src = createSpeechSource({ lang: 'en-US', phrases: ['ZORBA'] });
  src.on('state', s => states.push(s));
  src.start();
  try {
    assert.equal(instances.length, 1);
    assert.ok(!Object.prototype.hasOwnProperty.call(instances[0], 'phrases'));
    assert.equal(instances[0].started, true);
    assert.equal(src.hintsActive(), false);
    assert.ok(states.every(s => s.kind !== 'err'));
  } finally { src.stop(); }
});

test('(b) prototype に phrases がなければ設定しない', () => {
  install({ withPhrases: false });
  const src = createSpeechSource({ lang: 'en-US', phrases: ['ZORBA'] });
  src.start();
  try {
    assert.ok(!Object.prototype.hasOwnProperty.call(instances[0], 'phrases'));
    assert.equal(src.hintsActive(), false);
  } finally { src.stop(); }
});

test('(b) phrases の設定で例外が出てもヒントなしで続ける', () => {
  install();
  Object.defineProperty(globalThis.SpeechRecognition.prototype, 'phrases', {
    configurable: true,
    get() { return []; },
    set() { throw new Error('boom'); },
  });
  const origWarn = console.warn;
  console.warn = () => {};
  const src = createSpeechSource({ lang: 'en-US', phrases: ['ZORBA'] });
  try {
    src.start();
    assert.equal(instances[0].started, true);
    assert.equal(src.hintsActive(), false);
  } finally { src.stop(); console.warn = origWarn; }
});

test('(c) phrases-not-supported では止まらず、次のインスタンスではヒントなし', async () => {
  install();
  const states = [];
  let ended = false;
  const src = createSpeechSource({ lang: 'en-US', phrases: ['ZORBA', 'QUILL'] });
  src.on('state', s => states.push(s));
  src.on('end', () => { ended = true; });
  src.start();
  try {
    assert.equal(src.hintsActive(), true);
    const first = instances[0];
    first.onerror({ error: 'phrases-not-supported' });
    // もう一度来ても警告は1回だけ
    first.onerror({ error: 'phrases-not-supported' });
    assert.equal(ended, false);
    assert.equal(src.hintsActive(), false);
    const warns = states.filter(s => s.kind === 'warn');
    assert.equal(warns.length, 1);
    assert.match(warns[0].message, /聞き取りのヒント/);
    assert.ok(states.every(s => s.kind !== 'err'));

    // 終わったら自動で再開し、そのときはヒントなしで作り直す
    first.onend();
    await waitForInstances(2);
    assert.equal(instances.length, 2);
    const second = instances[1];
    assert.equal(second.started, true);
    assert.equal(second.processLocally, true);
    assert.ok(!Object.prototype.hasOwnProperty.call(second, 'phrases'));
    assert.equal(src.hintsActive(), false);
    assert.equal(ended, false);

    // エラー回数に数えていないこと：普通のエラーが2回までは止まらない
    second.onerror({ error: 'phrases-not-supported' });
    second.onerror({ error: 'some-error' });
    second.onerror({ error: 'some-error' });
    assert.equal(ended, false);
    assert.equal(states.filter(s => s.kind === 'warn').length, 1);
  } finally { src.stop(); }
});

test('(d) 空・空白だけ・重複を除き、前後の空白を取る', () => {
  install();
  const src = createSpeechSource({
    lang: 'en-US',
    phrases: ['  ZORBA ', '', '   ', 'ZORBA', 'QUILL', null, 42, 'QUILL ', 'VEXa'],
  });
  src.start();
  try {
    assert.deepEqual(instances[0].phrases.map(p => p.phrase), ['ZORBA', 'QUILL', 'VEXa']);
  } finally { src.stop(); }
});

test('(d) 最大100件、101文字以上は除く', () => {
  const many = Array.from({ length: 150 }, (_, i) => `term${i}`);
  const out = normalizePhrases(many);
  assert.equal(out.length, 100);
  assert.equal(out[0], 'term0');
  assert.equal(out[99], 'term99');

  const ok100 = 'a'.repeat(100);
  const ng101 = 'b'.repeat(101);
  assert.deepEqual(normalizePhrases([ok100, ng101, 'x']), [ok100, 'x']);
  assert.deepEqual(normalizePhrases(null), []);
});

test('start の時点の phrases で固定し、動作中の変更は次の start まで反映しない', async () => {
  install();
  const list = ['ZORBA'];
  const src = createSpeechSource({ lang: 'en-US', phrases: list });
  src.start();
  list.push('NIMBO');
  try {
    instances[0].onend();
    await waitForInstances(2);
    assert.deepEqual(instances[1].phrases.map(p => p.phrase), ['ZORBA']);
  } finally { src.stop(); }
  src.start();
  try {
    assert.deepEqual(instances[2].phrases.map(p => p.phrase), ['ZORBA', 'NIMBO']);
  } finally { src.stop(); }
});
