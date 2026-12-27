/**
 * A small text squeezer (LZ77 with byte tokens), to about a quarter for a match.
 * Convex loads this file again for every single call, so it must cost nothing to load: the usual
 * libraries spend longer building their tables than the whole call takes.
 *
 * Token: high 4 bits = letters that follow as they are, low 4 bits = length of the repeat after them,
 * minus MIN; 15 = more length bytes follow. Then the letters, then how far back the repeat is (2 bytes).
 * Both sides pretend that WORDS came first, so even the first name of a field is a repeat.
 */
import { WORDS } from "./squeezeWords";

const MIN = 4;
const FAR = 65_535;
/** How many earlier places are tried for a longer repeat. */
const TRIES = 8;

export function squeeze(text: string, version: number): ArrayBuffer {
  const src = new TextEncoder().encode(WORDS + text);
  const n = src.length;
  const first = new TextEncoder().encode(WORDS).length;
  const out = new Uint8Array(n + (n >> 7) + 32);
  let o = 0;
  out[o++] = version;
  const more = (left: number) => {
    for (; left >= 255; left -= 255) out[o++] = 255;
    out[o++] = left;
  };
  const head = new Int32Array(1 << 12).fill(-1);
  const prev = new Int32Array(n);
  const slot = (i: number) =>
    Math.imul(src[i] | (src[i + 1] << 8) | (src[i + 2] << 16) | (src[i + 3] << 24), 0x9e3779b1) >>> 20;
  let from = first;
  let i = first;
  let known = 0;
  const learn = (to: number) => {
    for (; known < to && known + MIN <= n; known++) {
      const h = slot(known);
      prev[known] = head[h];
      head[h] = known;
    }
  };
  let at = 0;
  const longest = (p: number): number => {
    learn(p);
    if (p + MIN > n) return 0;
    let best = MIN - 1;
    for (let c = head[slot(p)], t = TRIES; c >= 0 && p - c <= FAR && t > 0; c = prev[c], t--) {
      if (src[c + best] !== src[p + best]) continue;
      let l = 0;
      while (p + l < n && src[c + l] === src[p + l]) l++;
      if (l > best) { best = l; at = c; }
    }
    return best >= MIN ? best : 0;
  };
  const put = (end: number, length: number, back: number) => {
    const plain = end - from;
    const rest = length ? length - MIN : 0;
    out[o++] = (Math.min(plain, 15) << 4) | Math.min(rest, 15);
    if (plain >= 15) more(plain - 15);
    out.set(src.subarray(from, end), o);
    o += plain;
    if (!length) return;
    out[o++] = back & 255;
    out[o++] = back >> 8;
    if (rest >= 15) more(rest - 15);
  };
  while (i < n) {
    let l = longest(i);
    if (!l) { i++; continue; }
    let start = at;
    // A repeat one letter later is often longer
    for (let next = longest(i + 1); next > l + 1; next = longest(i + 1)) { l = next; i++; start = at; }
    put(i, l, i - start);
    // Most letters are inside repeats; remembering only how each one begins is half the work
    learn(i + 3);
    i += l;
    known = Math.max(known, i - 1);
    from = i;
  }
  put(n, 0, 0);
  return out.slice(0, o).buffer as ArrayBuffer;
}

/** null = not squeezed by this version. */
export function unsqueeze(data: ArrayBuffer, version: number): string | null {
  const src = new Uint8Array(data);
  if (src[0] !== version) return null;
  const words = new TextEncoder().encode(WORDS);
  let out = new Uint8Array(words.length + src.length * 8 + 1024);
  out.set(words);
  let i = 1;
  let o = words.length;
  const more = (first: number) => {
    let len = first;
    if (first === 15) for (let b = 255; b === 255; ) len += b = src[i++];
    return len;
  };
  const room = (len: number) => {
    if (o + len <= out.length) return;
    const bigger = new Uint8Array((o + len) * 2);
    bigger.set(out);
    out = bigger;
  };
  while (i < src.length) {
    const token = src[i++];
    const plain = more(token >> 4);
    room(plain);
    out.set(src.subarray(i, i + plain), o);
    o += plain;
    i += plain;
    if (i >= src.length) break;
    const back = src[i] | (src[i + 1] << 8);
    i += 2;
    const len = more(token & 15) + MIN;
    room(len);
    for (const end = o + len; o < end; o++) out[o] = out[o - back];
  }
  return new TextDecoder().decode(out.subarray(words.length, o));
}
