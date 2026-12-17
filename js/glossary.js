// 用語集（data/glossary.csv）の解析（純粋モジュール）
// 形式: 英語,日本語訳,分野,メモ（1行目は見出し）。"…" で囲んだ欄の中のカンマと "" に対応する。

function parseCsvRows(text) {
  const rows = [];
  let row = [], field = '', quoted = false;
  const s = String(text ?? '').replace(/^﻿/, '');
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (quoted) {
      if (ch === '"') {
        if (s[i + 1] === '"') { field += '"'; i++; }
        else quoted = false;
      } else field += ch;
      continue;
    }
    if (ch === '"' && field === '') quoted = true;
    else if (ch === ',') { row.push(field); field = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && s[i + 1] === '\n') i++;
      row.push(field); rows.push(row); row = []; field = '';
    } else field += ch;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  return rows;
}

/** @returns {{en:string, ja:string, field:string, memo:string}[]} */
export function parseGlossaryCsv(text) {
  const rows = parseCsvRows(text);
  const out = [];
  rows.forEach((r, i) => {
    const [en = '', ja = '', field = '', memo = ''] = r.map(x => x.trim());
    if (i === 0 && en === '英語') return; // 見出し
    if (!en || !ja) return;
    out.push({ en, ja, field, memo });
  });
  return out;
}

/** 利用者の用語を先にして、英語が同じものは利用者を優先して1つにまとめる */
export function mergeGlossary(userTerms = [], baseTerms = []) {
  const out = [];
  const seen = new Set();
  for (const t of [...userTerms, ...baseTerms]) {
    const en = String(t?.en ?? '').trim(), ja = String(t?.ja ?? '').trim();
    if (!en || !ja) continue;
    const k = en.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    out.push({ en, ja });
  }
  return out;
}
