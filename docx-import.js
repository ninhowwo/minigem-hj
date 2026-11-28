'use strict';
/* ================= Word (.docx) / text question import ================= */

// --- minimal zip reader (no library needed) ---
async function unzipEntry(buf, name) {
  const v = new DataView(buf), u8 = new Uint8Array(buf);
  let e = -1;
  for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 66000); i--) if (v.getUint32(i, true) === 0x06054b50) { e = i; break; }
  if (e < 0) throw new Error('not a zip');
  let p = v.getUint32(e + 16, true); const n = v.getUint16(e + 10, true), dec = new TextDecoder();
  for (let k = 0; k < n; k++) {
    if (v.getUint32(p, true) !== 0x02014b50) break;
    const method = v.getUint16(p + 10, true), csize = v.getUint32(p + 20, true);
    const nl = v.getUint16(p + 28, true), el = v.getUint16(p + 30, true), cl = v.getUint16(p + 32, true), off = v.getUint32(p + 42, true);
    const fname = dec.decode(u8.subarray(p + 46, p + 46 + nl));
    if (fname === name) {
      const start = off + 30 + v.getUint16(off + 26, true) + v.getUint16(off + 28, true), data = u8.slice(start, start + csize);
      if (method === 0) return dec.decode(data);
      if (method !== 8 || typeof DecompressionStream === 'undefined') throw new Error('unsupported compression');
      const ds = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      return await new Response(ds).text();
    }
    p += 46 + nl + el + cl;
  }
  throw new Error('missing ' + name);
}

// --- docx -> lines; text in bold / underlined / highlighted / coloured runs is wrapped in \u0001…\u0002 ---
async function docxLines(buf) {
  const xml = await unzipEntry(buf, 'word/document.xml');
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  const lines = [];
  for (const para of doc.getElementsByTagNameNS(W, 'p')) {
    let line = '';
    for (const r of para.getElementsByTagNameNS(W, 'r')) {
      const pr = r.getElementsByTagNameNS(W, 'rPr')[0];
      let mark = false;
      if (pr) {
        const on = tag => { const el = pr.getElementsByTagNameNS(W, tag)[0]; if (!el) return false; const val = el.getAttributeNS(W, 'val') || el.getAttribute('w:val'); return val !== 'false' && val !== '0' && val !== 'none'; };
        const col = pr.getElementsByTagNameNS(W, 'color')[0], c = col && (col.getAttributeNS(W, 'val') || col.getAttribute('w:val'));
        mark = on('b') || on('u') || on('highlight') || !!pr.getElementsByTagNameNS(W, 'shd')[0] || (!!c && !/^(auto|000000)$/i.test(c));
      }
      let t = '';
      for (const ch of r.childNodes) {
        if (ch.localName === 't') t += ch.textContent;
        else if (ch.localName === 'tab') t += ' ';
        else if (ch.localName === 'br' || ch.localName === 'cr') t += '\n';
      }
      line += mark && t.trim() ? '\u0001' + t + '\u0002' : t;
    }
    line.split('\n').forEach(l => lines.push(l));
  }
  return lines;
}

// --- parse lines in the common "Câu 1 / A. B. C. D. / Đáp án" layout ---
const RE_Q = /^\s*(?:câu|cau|question|q|bài|bai)\s*(\d+)\s*[:.)\-–]?\s*(.*)$/i;
const RE_QNUM = /^\s*(\d{1,2})\s*[.)]\s+(.+)$/;
const RE_OPT_START = /^\s*\*?\s*\u0001?\s*\*?\s*[A-D]\s*[.):\/]/;
const RE_ANS = /^\s*(?:đáp\s*án(?:\s*đúng)?|dap\s*an|answer|correct|đa)\s*[:.\-–]?\s*\(?([A-D])\)?\b/i;
const RE_EXP = /^\s*(?:giải\s*thích|lời\s*giải|loi\s*giai|explanation|hướng\s*dẫn)\s*[:.\-–]?\s*(.*)$/i;
const clean = s => s.replace(/[\u0001\u0002]/g, '').replace(/\s+/g, ' ').trim();

function splitOptions(line) {
  // returns [{L, text, marked, star}] for lines like "A. x   B. y" (letters must appear in order)
  const out = [], re = /(^|[\s\u0001\u0002])(\*?)(\u0001?)(\*?)\s*([A-D])\s*[.):\/]\s*/g;
  let m, idx = [], want = 0;
  while ((m = re.exec(line))) {
    const L = m[5]; if ('ABCD'.indexOf(L) < want) continue; want = 'ABCD'.indexOf(L) + 1;
    idx.push({ L, start: m.index + m[1].length, body: m.index + m[0].length, star: !!(m[2] || m[4]), lead: m[3] });
  }
  idx.forEach((o, i) => {
    const raw = line.slice(o.body, i + 1 < idx.length ? idx[i + 1].start : line.length);
    const seg = o.lead + raw, plain = clean(seg);
    const markedChars = (seg.match(/\u0001([^\u0002]*)\u0002?/g) || []).join('').replace(/[\u0001\u0002\s]/g, '').length;
    out.push({ L: o.L, text: plain.replace(/^\*+\s*/, ''), star: o.star || /^\s*\*/.test(plain), marked: !!o.lead || (plain.replace(/\s/g, '').length > 0 && markedChars >= plain.replace(/\s/g, '').length * .6) });
  });
  return out;
}

function parseQuizLines(lines) {
  const qs = []; let cur = null, lastField = null;
  const push = () => { if (cur && (cur.text || cur.A)) qs.push(cur); cur = null; lastField = null; };
  const keyMap = {};
  for (const rawLine of lines) {
    const plain = clean(rawLine); if (!plain) continue;
    // answer-key lines such as "1.A 2.C 3-B …"
    const keys = [...plain.matchAll(/(?:^|[\s,;|])(\d{1,2})\s*[.\-:)]?\s*([A-D])(?=$|[\s,;|.])/g)];
    if (keys.length >= 3 && keys.map(k => k[0]).join('').replace(/\s/g, '').length >= plain.replace(/[\s,;|]/g, '').length * .8) {
      keys.forEach(k => { keyMap[+k[1]] = k[2]; }); continue;
    }
    let m;
    if ((m = plain.match(RE_Q)) || (!RE_OPT_START.test(rawLine) && (m = plain.match(RE_QNUM)))) {
      push(); cur = { num: +m[1], text: m[2] || '', A: '', B: '', C: '', D: '', answer: '', explain: '', marks: {}, stars: {} }; lastField = 'text';
      // options on the same line as the question
      const so = /\s[A]\s*[.):]\s/.test(' ' + plain) ? splitOptions(rawLine).filter(o => o.L) : [];
      if (so.length >= 2 && so[0].L === 'A') {
        cur.text = clean(rawLine.slice(0, rawLine.search(/(^|\s)\*?\u0001?\*?\s*A\s*[.):\/]/))).replace(RE_Q, '$2').replace(RE_QNUM, '$2');
        so.forEach(o => { cur[o.L] = o.text; cur.marks[o.L] = o.marked; cur.stars[o.L] = o.star; }); lastField = so[so.length - 1].L;
      }
      continue;
    }
    if (!cur) continue;
    if ((m = plain.match(/^\s*(?:đáp\s*án(?:\s*đúng)?|dap\s*an|answer|đa)\s*[:.\-–]?\s*(đúng|sai|true|false)\b/i))) { cur.answer = m[1]; lastField = null; continue; }
    if ((m = plain.match(RE_ANS))) { cur.answer = m[1].toUpperCase(); lastField = null; continue; }
    if (!cur.A && (m = plain.match(/^\s*(?:đáp\s*án(?:\s*đúng)?|dap\s*an|answer|đa)\s*[:.\-–]\s*(.+)$/i))) { cur.answer = m[1].trim(); lastField = null; continue; }
    if ((m = plain.match(RE_EXP))) { cur.explain = m[1]; lastField = 'explain'; continue; }
    if (RE_OPT_START.test(rawLine)) {
      const so = splitOptions(rawLine);
      if (so.length) { so.forEach(o => { cur[o.L] = o.text; cur.marks[o.L] = o.marked; cur.stars[o.L] = o.star; }); lastField = so[so.length - 1].L; continue; }
    }
    if (lastField) cur[lastField] = (cur[lastField] ? cur[lastField] + ' ' : '') + plain; // wrapped line
  }
  push();
  return qs.map(q => {
    let answer = q.answer;
    if (!answer) { const s = LETTERS.filter(l => q.stars[l]); if (s.length === 1) answer = s[0]; }
    if (!answer) { const mk = LETTERS.filter(l => q.marks[l]); if (mk.length === 1) answer = mk[0]; }
    if (!answer && keyMap[q.num]) answer = keyMap[q.num];
    return { question: q.text.trim(), A: q.A.trim(), B: q.B.trim(), C: q.C.trim(), D: q.D.trim(), answer, explanation: q.explain.trim() };
  });
}

async function readQuestionFile(file) {
  const name = file.name.toLowerCase();
  if (/\.doc$/.test(name)) throw new Error('doc');
  if (/\.docx$/.test(name)) return parseQuizLines(await docxLines(await file.arrayBuffer()));
  const text = await file.text();
  if (/\.json$/.test(name) || /^\s*[\[{]/.test(text)) { const d = JSON.parse(text); return Array.isArray(d) ? d : (d.questions || []); }
  if (/\.txt$/.test(name) || RE_Q.test(text.split('\n').find(l => l.trim()) || '')) return parseQuizLines(text.split(/\r?\n/));
  return parseCSV(text);
}
