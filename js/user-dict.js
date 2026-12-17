// 「自分用の辞書」の解析（純粋モジュール）
// 書き方（1行に1つ）:
//   聞き違い => 正しい語     … 置き換え（=> のほか ⇒ → も使える）
//   英語 = 日本語            … 用語（訳と要約で使う訳語）
//   それ以外の行             … 聞き取りのヒント（認識させたい語）
//   # で始まる行・空行       … 無視
// 全角の ＝ ＞ ＃ や全角空白も受け付ける。
// 辞書の中身はこのPCのブラウザにだけ保存し、外には送らない（保存は app 側で行う）。

export const MAX_LINES = 500;
export const MAX_HINTS = 100;
export const MAX_TEXT_LEN = 100;

const ARROW_RE = /\s*(?:=>|=＞|＝>|＝＞|⇒|→)\s*/;
const EQUAL_RE = /\s*[=＝]\s*/;

function norm(s) {
  return String(s ?? '').replace(/　/g, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * @param {string} text
 * @returns {{rules: {from:string,to:string}[], terms: {en:string,ja:string}[], hints: string[], errors: {line:number,msg:string}[]}}
 */
export function parseUserDict(text) {
  const rules = [], terms = [], hints = [], errors = [];
  const seenHints = new Set();
  const lines = String(text ?? '').replace(/\r\n?/g, '\n').split('\n');
  if (lines.length > MAX_LINES) errors.push({ line: MAX_LINES + 1, msg: `${MAX_LINES}行を超えた分は使いません` });
  let hintOver = false;
  lines.slice(0, MAX_LINES).forEach((raw, i) => {
    const line = norm(raw);
    const no = i + 1;
    if (!line || /^[#＃]/.test(line)) return;
    if (line.length > MAX_TEXT_LEN * 2 + 4) { errors.push({ line: no, msg: '長すぎる行です' }); return; }
    // => を = より先に見る
    const arrow = line.split(ARROW_RE);
    if (arrow.length > 1) {
      const from = norm(arrow[0]), to = norm(arrow.slice(1).join(' '));
      if (arrow.length > 2 || !from || !to) { errors.push({ line: no, msg: '「聞き違い => 正しい語」の形で書いてください' }); return; }
      rules.push({ from, to });
      return;
    }
    const eq = line.split(EQUAL_RE);
    if (eq.length > 1) {
      const en = norm(eq[0]), ja = norm(eq.slice(1).join('='));
      if (!en || !ja) { errors.push({ line: no, msg: '「英語 = 日本語」の形で書いてください' }); return; }
      terms.push({ en, ja });
      return;
    }
    if (line.length > MAX_TEXT_LEN) { errors.push({ line: no, msg: `ヒントは${MAX_TEXT_LEN}文字までです` }); return; }
    const key = line.toLowerCase();
    if (seenHints.has(key)) return;
    if (hints.length >= MAX_HINTS) { hintOver = true; return; }
    seenHints.add(key);
    hints.push(line);
  });
  if (hintOver) errors.push({ line: 0, msg: `ヒントは${MAX_HINTS}件までです。超えた分は使いません` });
  return { rules, terms, hints, errors };
}

/**
 * 音声認識に渡すヒントの一覧を作る。
 * ヒントの行 → 置き換え先 → 用語の英語 → 組み込み、の順に並べ、重複を除いて max 件まで。
 */
export function collectHints(dict, builtin = [], max = MAX_HINTS) {
  const out = [];
  const seen = new Set();
  const add = (s) => {
    const t = norm(s);
    if (!t || t.length > MAX_TEXT_LEN || out.length >= max) return;
    const k = t.toLowerCase();
    if (seen.has(k)) return;
    seen.add(k);
    out.push(t);
  };
  (dict?.hints || []).forEach(add);
  (dict?.rules || []).forEach(r => add(r.to));
  (dict?.terms || []).forEach(t => add(t.en));
  (builtin || []).forEach(add);
  return out;
}
