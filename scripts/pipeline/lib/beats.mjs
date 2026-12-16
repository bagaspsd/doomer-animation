// beats.md -> beats.json. One line per beat:  - <label> @ <anchor> [key=value ...] -- note
// anchors: 12.5 | "word" | "word"#2 | i:120      (resolved against words.json: the time is the START of that word)
import { die } from './common.mjs';

const norm = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

export function resolveAnchor(words, anchor, ctx = 'anchor') {
  const a = String(anchor).trim();
  if (/^\d+(\.\d+)?$/.test(a)) return { t: parseFloat(a), word: null };
  let m = /^i:(\d+)$/.exec(a);
  if (m) {
    const w = words[+m[1]];
    if (!w) die(`${ctx}: word index ${m[1]} is outside words.json (${words.length} words)`);
    return { t: w.s, word: +m[1] };
  }
  m = /^"(.+?)"(?:#(\d+))?$/.exec(a);
  if (m) {
    const n = +(m[2] ?? 0);
    const hits = words.map((w, i) => [w, i]).filter(([w]) => w.w === m[1] || norm(w.w) === norm(m[1]));
    // exact (case-sensitive) matches first, so "In"#1 and "in"#1 are different words
    const exact = hits.filter(([w]) => w.w === m[1]);
    const list = exact.length > n ? exact : hits;
    if (list.length <= n) die(`${ctx}: the word "${m[1]}" (occurrence #${n}) is not in words.json (said ${list.length}x)`);
    return { t: list[n][0].s, word: list[n][1] };
  }
  die(`${ctx}: cannot read anchor "${a}" (use seconds, "word", "word"#n or i:<index>)`);
}

export function parseBeats(md, words, duration) {
  const beats = [];
  const lines = md.split(/\r?\n/);
  for (const [n, raw] of lines.entries()) {
    const line = raw.trim();
    if (!line.startsWith('- ')) continue;
    const [body, note] = line.slice(2).split(/\s--\s/);
    const m = /^([\w-]+)\s*@\s*("[^"]+"(?:#\d+)?|i:\d+|\d+(?:\.\d+)?)\s*(.*)$/.exec(body.trim());
    if (!m) die(`beats.md line ${n + 1}: expected  - label @ anchor key=value ...   got: ${raw}`);
    const at = resolveAnchor(words, m[2], `beats.md line ${n + 1}`);
    const beat = { label: m[1], t0: +at.t.toFixed(3), word: at.word, note: note?.trim() };
    const kv = /([\w-]+)=("[^"]*"|[^\s]+)/g;
    let k;
    while ((k = kv.exec(m[3]))) {
      let v = k[2].replace(/^"|"$/g, '');
      if (k[1] === 'cast') v = v.split(',').map((x) => x.trim()).filter(Boolean);
      else if (/^-?\d+(\.\d+)?$/.test(v) && k[1] !== 'text') v = parseFloat(v);
      beat[k[1]] = v;
    }
    beats.push(beat);
  }
  beats.sort((a, b) => a.t0 - b.t0);
  beats.forEach((b, i) => {
    b.t1 = +(beats[i + 1]?.t0 ?? duration).toFixed(3);
    b.id = `${b.label}${i}`;
  });
  return beats;
}
