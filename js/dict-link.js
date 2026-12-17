// 「自分用の辞書」を取り込むためのリンクを作る・読む（純粋モジュール）
// 辞書の中身は URL の # 以降に入れる。# 以降はブラウザからサーバーに送られないので、
// 辞書の中身が公開サイト（GitHub Pages）に届くことはない。

export const DICT_HASH_PREFIX = '#dict=';
export const MAX_DICT_CHARS = 50000;
// 形式: #dict=v1.<UTF-8のバイト数>.<base64url>。バイト数で、途中で切れたリンクを見分ける

function toBase64Url(bytes) {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(s) {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4);
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

/** 辞書のテキストから、URL の # 以降（#dict=…）を作る */
export function encodeDictHash(text) {
  const bytes = new TextEncoder().encode(String(text ?? ''));
  return `${DICT_HASH_PREFIX}v1.${bytes.length}.${toBase64Url(bytes)}`;
}

/**
 * URL の # 以降から辞書のテキストを取り出す。辞書のリンクでない・壊れているときは null。
 * @param {string} hash 例 location.hash
 */
export function decodeDictHash(hash) {
  const h = String(hash ?? '');
  if (!h.startsWith(DICT_HASH_PREFIX)) return null;
  const m = h.slice(DICT_HASH_PREFIX.length).match(/^v1\.(\d{1,7})\.([A-Za-z0-9_-]+)$/);
  if (!m) return null;
  try {
    const bytes = fromBase64Url(m[2]);
    if (bytes.length !== Number(m[1])) return null; // 途中で切れている
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    if (!text.trim() || text.length > MAX_DICT_CHARS) return null;
    return text;
  } catch {
    return null;
  }
}
