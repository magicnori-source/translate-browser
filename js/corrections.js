// 音声認識の聞き違いを、訳す前に置き換える（純粋モジュール）
// DOM・ブラウザAPI・時刻・タイマーは使わない。
//
// 規則は { from, to, caseSensitive, plural } の形。
// - from は単語の途中では一致させない（前後が英数字でないときだけ一致）。from の中の空白は、1つ以上の空白に一致する。
// - caseSensitive が false（省略時）なら大文字小文字を区別しない。
// - plural が true なら、from の後ろの「s」も一致させ、to にも「s」を付ける。
// - 置き換えは1回の走査で行い、置き換えた結果にもう一度は掛けない。
//   ただし、置き換え先に元の語が含まれる規則（zorb => ZORB study など）は、2回掛けると語が重複するので、1つの文には1回だけ掛けること。
// - 重なる一致は「先に始まるもの → 長いもの → 規則の並びで先のもの」を優先する。
//   利用者の規則を組み込みの規則より前に並べれば、利用者の規則が優先される。

// 組み込みの規則。社内の名前（人名・試験名・化合物名）は入れない（このファイルは公開される）。
// 普通の会話で使われうる言い回しは入れず、臨床試験の会議で聞き違いと分かるものだけにする。
export const BUILTIN_RULES = [
  { from: 'monitoring visual report', to: 'monitoring visit report', plural: true },
  { from: 'munch and visit report', to: 'monitoring visit report', plural: true },
  { from: 'munching visit report', to: 'monitoring visit report', plural: true },
  { from: 'munching report', to: 'monitoring report', plural: true },
  { from: "I'm blinded considerations", to: 'unblinded considerations' },
  { from: 'database sock', to: 'database lock' },
  // 略語の大文字化
  { from: 'gcp', to: 'GCP' },
  { from: 'icf', to: 'ICF', plural: true },
  { from: 'tmf', to: 'TMF' },
  { from: 'irb', to: 'IRB', plural: true },
  { from: 'siv', to: 'SIV', plural: true },
  { from: 'mvr', to: 'MVR', plural: true },
  { from: 'sop', to: 'SOP', plural: true },
  { from: 'cra', to: 'CRA', plural: true },
  { from: 'imp', to: 'IMP' },
  // 「Pi」とだけ書かれたもの（治験責任医師）。小文字の pi は円周率などもありうるので触らない
  { from: 'Pi', to: 'PI', caseSensitive: true, plural: true },
];

function escapeRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// 曲がったアポストロフィもまっすぐなものと同じに扱う
function fromToSource(from) {
  return String(from).trim().split(/\s+/).map(w => escapeRe(w).replace(/'/g, "['’]")).join('\\s+');
}

/**
 * 規則を、置き換えに使える形に組み立てる。辞書を保存したときなどに1回だけ呼ぶ
 * （話している途中の文字列は頻繁に届くので、そのたびに正規表現を作らない）。
 * 不正な規則（from が空など）は捨てる。
 */
export function compileRules(rules) {
  const out = [];
  for (const r of Array.isArray(rules) ? rules : []) {
    const from = String(r?.from ?? '').trim();
    const to = String(r?.to ?? '').trim();
    if (!from) continue;
    const src = `(?<![A-Za-z0-9])(?:${fromToSource(from)})${r.plural ? '(s?)' : '()'}(?![A-Za-z0-9])`;
    out.push({ re: new RegExp(src, r.caseSensitive ? 'gu' : 'giu'), to, plural: !!r.plural });
  }
  return out;
}

/**
 * 置き換えを行う。compiled は compileRules の戻り値（規則の配列を渡してもよい）。
 */
export function applyCorrections(text, compiled) {
  const s = String(text ?? '');
  if (!s) return s;
  const list = Array.isArray(compiled) && compiled.length && compiled[0]?.re ? compiled : compileRules(compiled);
  if (!list.length) return s;

  // すべての一致を集める
  const hits = [];
  list.forEach((c, order) => {
    c.re.lastIndex = 0;
    let m;
    while ((m = c.re.exec(s))) {
      if (m[0] === '') { c.re.lastIndex++; continue; }
      hits.push({ start: m.index, end: m.index + m[0].length, to: c.to + (c.plural && m[1] ? 's' : ''), order });
    }
  });
  if (!hits.length) return s;

  // 先に始まるもの → 長いもの → 規則の並びで先のもの、の順に、重ならないものだけ採る
  hits.sort((a, b) => a.start - b.start || (b.end - b.start) - (a.end - a.start) || a.order - b.order);
  let out = '';
  let pos = 0;
  for (const h of hits) {
    if (h.start < pos) continue;
    // 文頭で、元が大文字で始まっていたら、置き換えた語も大文字で始める（「Montreal Port is…」→「Monitoring report is…」）
    let to = h.to;
    if (/^\s*$/.test(s.slice(0, h.start)) && /^\p{Lu}/u.test(s[h.start]) && /^\p{Ll}/u.test(to)) to = to[0].toUpperCase() + to.slice(1);
    out += s.slice(pos, h.start) + to;
    pos = h.end;
  }
  return out + s.slice(pos);
}
