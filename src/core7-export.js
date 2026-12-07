/* ==========================================================
 * 核心模块（七）：参考文献编排与导出
 *   编号样式与规则、TXT / Markdown / Word（.docx）/ RIS / BibTeX
 *   以及不依赖第三方库的 zip 写入（.docx 即 zip 包）
 * ========================================================== */
(function (root) {
'use strict';
const U = root.CiteUtil, P = root.CitePeople, T = root.CiteTypes;
const { clean, hasCJK, yearOf } = U;

/* ---------- 编号与分组标题 ---------- */
const NUM_STYLES = [['none', '不编号'], ['square', '[1]'], ['dot', '1.'], ['paren', '(1)'], ['cnparen', '（1）（全角）'], ['rparen', '1)'], ['fwsquare', '［1］（全角）'], ['custom', '自定义…']];
/* 自定义编号（类似 Word 的“定义新编号格式”）：格式中的 # 换成按“数字样式”书写的序号 */
const DIGIT_STYLES = [['arabic', '1, 2, 3'], ['arabic2', '01, 02, 03'], ['cn', '一, 二, 三'], ['circled', '①, ②, ③'], ['roman', 'I, II, III'], ['romanLower', 'i, ii, iii'], ['alpha', 'A, B, C'], ['alphaLower', 'a, b, c']];
const CN_D = '零一二三四五六七八九';
function cnNumber(n) {
  if (n <= 0) return String(n);
  if (n < 10) return CN_D[n];
  if (n < 100) return (n >= 20 ? CN_D[Math.floor(n / 10)] : '') + '十' + (n % 10 ? CN_D[n % 10] : '');
  if (n < 1000) return CN_D[Math.floor(n / 100)] + '百' + (n % 100 === 0 ? '' : n % 100 < 10 ? '零' + CN_D[n % 10] : (n % 100 < 20 ? '一' : '') + cnNumber(n % 100));
  return String(n);
}
function roman(n) { if (n <= 0 || n >= 4000) return String(n); const v = [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']]; let s = ''; for (const [k, r] of v) while (n >= k) { s += r; n -= k; } return s; }
function alpha(n) { let s = ''; while (n > 0) { n--; s = String.fromCharCode(65 + (n % 26)) + s; n = Math.floor(n / 26); } return s; }
function circledNum(n) { if (n >= 1 && n <= 20) return String.fromCharCode(0x2460 + n - 1); if (n >= 21 && n <= 35) return String.fromCharCode(0x3251 + n - 21); if (n >= 36 && n <= 50) return String.fromCharCode(0x32B1 + n - 36); return '(' + n + ')'; }
function digits(n, style) {
  switch (style) {
    case 'arabic2': return String(n).padStart(2, '0');
    case 'cn': return cnNumber(n);
    case 'circled': return circledNum(n);
    case 'roman': return roman(n);
    case 'romanLower': return roman(n).toLowerCase();
    case 'alpha': return alpha(n);
    case 'alphaLower': return alpha(n).toLowerCase();
    default: return String(n);
  }
}
function numMark(n, style, custom) {
  if (style === 'custom') { const c = custom || {}; const fmt = String(c.fmt == null ? '[#]' : c.fmt); const d = digits(n, c.digits); return fmt.includes('#') ? fmt.replace('#', d) : fmt + d; }
  switch (style) {
    case 'square': return '[' + n + ']';
    case 'dot': return n + '.';
    case 'paren': return '(' + n + ')';
    case 'cnparen': return '（' + n + '）';
    case 'rparen': return n + ')';
    case 'fwsquare': return '［' + n + '］';
    default: return '';
  }
}
const CN_NUM = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];
/**
 * 把 bibliography() 的分组结果排成可输出的结构
 * cfg: { num: 样式, restart: 每组重新编号, heading: 'plain' | 'cn' | 'none' }
 * 返回 [{ title, items: [{ mark, text }] }]（text 含斜体等标记）
 */
function layoutBib(groups, cfg) {
  cfg = cfg || {};
  const first = Math.max(0, (parseInt(cfg.start, 10) || 1) - 1);   // 起始编号
  let n = first, gi = 0, si = 0, prev = null;
  const show = cfg.heading !== 'none';
  // restart：'top' 每个一级分组重新编号；'inner'（或 true）每个最小分组重新编号；否则连续编号
  const mode = cfg.restart === true ? 'inner' : cfg.restart || '';
  return groups.map(g => {
    if (mode === 'inner') n = first;
    let title = '', sub = '';
    if (g.group !== prev) {   // 一级标题只在进入新的一级分组时出现
      if (mode === 'top') n = first;
      prev = g.group; si = 0;
      if (g.group) { if (show) title = cfg.heading === 'cn' ? (CN_NUM[gi] || gi + 1) + '、' + g.group : g.group; gi++; }
    }
    if (g.sub) { if (show) sub = cfg.heading === 'cn' ? '（' + (CN_NUM[si] || si + 1) + '）' + g.sub : g.sub; si++; }
    return { title, sub, items: g.items.map(it => ({ mark: numMark(++n, cfg.num, cfg.custom), text: it.text })) };
  });
}
const lineOf = it => (it.mark ? it.mark + (/[）］】〕」』、．：]$|[\u2460-\u2473\u3251-\u325F\u32B1-\u32BF]$/.test(it.mark) ? '' : ' ') : '');   // 全角括号自带间距
function bibText(secs) {
  const out = [];
  secs.forEach((s, i) => {
    if (s.title) { if (i && out.length) out.push(''); out.push(s.title); }
    if (s.sub) { if (out.length && out[out.length - 1] !== s.title) out.push(''); out.push(s.sub); }
    s.items.forEach(it => out.push(lineOf(it) + U.toPlain(it.text)));
  });
  return out.join('\n');
}
function bibHTML(secs) {
  return secs.map(s => (s.title ? '<h3>' + U.escHTML(s.title) + '</h3>' : '') + (s.sub ? '<h4>' + U.escHTML(s.sub) + '</h4>' : '') + s.items.map(it => '<p>' + U.escHTML(lineOf(it)) + U.toHTML(it.text) + '</p>').join('')).join('');
}
/** Markdown：斜体用 *…*，编号中的方括号转义，避免被当作链接 */
const mdEsc = s => String(s).replace(/([\\`*_[\]<>#|])/g, '\\$1');
function richToMd(t) {
  let out = '', it = false, caps = false;
  for (const ch of String(t || '')) {
    if (ch === '\u0001') { out += '*'; it = true; } else if (ch === '\u0002') { out += '*'; it = false; }
    else if (ch === '\u0003') out += '<sup>'; else if (ch === '\u0004') out += '</sup>';
    else if (ch === '\u000e') caps = true; else if (ch === '\u000f') caps = false;
    else out += mdEsc(caps ? ch.toUpperCase() : ch);
  }
  return out;
}
function bibMarkdown(secs, title) {
  const out = [];
  if (title) out.push('# ' + title, '');
  for (const s of secs) {
    if (s.title) out.push('## ' + mdEsc(s.title), '');
    if (s.sub) out.push('### ' + mdEsc(s.sub), '');
    s.items.forEach(it => out.push(mdEsc(lineOf(it)) + richToMd(it.text), ''));
  }
  return out.join('\n').replace(/\n+$/, '\n');
}

/* ---------- zip 写入（存储方式，不压缩） ---------- */
const CRC_T = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(u8) { let c = 0xFFFFFFFF; for (let i = 0; i < u8.length; i++) c = CRC_T[(c ^ u8[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
const enc = s => new TextEncoder().encode(s);
/** files: [{ name, data: Uint8Array }]，或 { name, raw, method, crc, usize }（直接拷贝已压缩数据） */
function zipWrite(files) {
  const now = new Date();
  const dosTime = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const dosDate = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  const parts = [], central = []; let off = 0;
  for (const f of files) {
    const name = enc(f.name);
    const data = f.raw || f.data;
    const method = f.raw ? f.method : 0, crc = f.raw ? f.crc : crc32(f.data), usize = f.raw ? f.usize : f.data.length;
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, method, true);
    lh.setUint16(10, dosTime, true); lh.setUint16(12, dosDate, true); lh.setUint32(14, crc, true);
    lh.setUint32(18, data.length, true); lh.setUint32(22, usize, true); lh.setUint16(26, name.length, true); lh.setUint16(28, 0, true);
    parts.push(new Uint8Array(lh.buffer), name, data);
    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true); ch.setUint16(10, method, true);
    ch.setUint16(12, dosTime, true); ch.setUint16(14, dosDate, true); ch.setUint32(16, crc, true); ch.setUint32(20, data.length, true); ch.setUint32(24, usize, true);
    ch.setUint16(28, name.length, true); ch.setUint32(42, off, true);
    central.push(new Uint8Array(ch.buffer), name);
    off += 30 + name.length + data.length;
  }
  const cdSize = central.reduce((a, b) => a + b.length, 0);
  const eocd = new DataView(new ArrayBuffer(22));
  eocd.setUint32(0, 0x06054b50, true); eocd.setUint16(8, files.length, true); eocd.setUint16(10, files.length, true);
  eocd.setUint32(12, cdSize, true); eocd.setUint32(16, off, true);
  const all = parts.concat(central, [new Uint8Array(eocd.buffer)]);
  const out = new Uint8Array(all.reduce((a, b) => a + b.length, 0)); let p = 0;
  for (const a of all) { out.set(a, p); p += a.length; }
  return out;
}
/** 读取 zip 的目录（不解压），用于改写 .docx 时原样保留其他部分 */
function zipList(buf) {
  const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  let eocd = -1;
  for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('不是有效的 .docx 文件');
  const n = dv.getUint16(eocd + 10, true); let p = dv.getUint32(eocd + 16, true);
  const dec = new TextDecoder(), out = [];
  for (let k = 0; k < n; k++) {
    const method = dv.getUint16(p + 10, true), crc = dv.getUint32(p + 16, true), csize = dv.getUint32(p + 20, true), usize = dv.getUint32(p + 24, true);
    const nl = dv.getUint16(p + 28, true), el = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), lho = dv.getUint32(p + 42, true);
    const name = dec.decode(u8.subarray(p + 46, p + 46 + nl));
    const start = lho + 30 + dv.getUint16(lho + 26, true) + dv.getUint16(lho + 28, true);
    out.push({ name, method, crc, csize, usize, raw: u8.subarray(start, start + csize) });
    p += 46 + nl + el + cl;
  }
  return out;
}
/** 替换 zip 中的若干文件，其余原样保留 */
function zipReplace(buf, repl) {
  return zipWrite(zipList(buf).map(e => (repl[e.name] != null ? { name: e.name, data: typeof repl[e.name] === 'string' ? enc(repl[e.name]) : repl[e.name] } : e)));
}

/* ---------- Word（.docx） ---------- */
const xesc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
/** 带斜体、上标标记的文字 → w:r 片段；base 为基础 rPr 内容 */
function richRuns(text, base) {
  const out = []; let buf = '', it = false, sp = false, kc = false;
  const flush = () => {
    if (!buf) return;
    const rpr = (base || '') + (it ? '<w:i/><w:iCs/>' : '') + (kc ? '<w:smallCaps/>' : '') + (sp ? '<w:vertAlign w:val="superscript"/>' : '');
    out.push('<w:r>' + (rpr ? '<w:rPr>' + rpr + '</w:rPr>' : '') + '<w:t xml:space="preserve">' + xesc(buf) + '</w:t></w:r>');
    buf = '';
  };
  for (const ch of String(text || '')) {
    if (ch === '\u0001' || ch === '\u0002') { flush(); it = ch === '\u0001'; }
    else if (ch === '\u0003' || ch === '\u0004') { flush(); sp = ch === '\u0003'; }
    else if (ch === '\u000e' || ch === '\u000f') { flush(); kc = ch === '\u000e'; }
    else buf += ch;
  }
  flush();
  return out.join('');
}
const DOCX_FONTS = '<w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:eastAsia="宋体" w:cs="Times New Roman"/>';
/**
 * 生成 .docx。paras: [{ kind: 'title' | 'h' | 'p', text, mark }]
 */
function docx(paras, docTitle) {
  const body = paras.map(p => {
    if (p.kind === 'title') return '<w:p><w:pPr><w:jc w:val="center"/><w:spacing w:after="240"/></w:pPr>' + richRuns(p.text, '<w:rFonts w:eastAsia="黑体"/><w:b/><w:sz w:val="28"/>') + '</w:p>';
    if (p.kind === 'h2') return '<w:p><w:pPr><w:keepNext/><w:spacing w:before="160" w:after="80"/></w:pPr>' + richRuns(p.text, '<w:b/>') + '</w:p>';
    if (p.kind === 'h') return '<w:p><w:pPr><w:keepNext/><w:spacing w:before="240" w:after="120"/></w:pPr>' + richRuns(p.text, '<w:rFonts w:eastAsia="黑体"/><w:b/>') + '</w:p>';
    const hang = p.mark ? Math.max(420, (p.mark.length + 1) * 105) : 420;
    return '<w:p><w:pPr><w:spacing w:after="80"/><w:ind w:left="' + hang + '" w:hanging="' + hang + '"/>' + (p.mark ? '<w:tabs><w:tab w:val="left" w:pos="' + hang + '"/></w:tabs>' : '') + '</w:pPr>' +
      (p.mark ? richRuns(p.mark) + '<w:r><w:tab/></w:r>' : '') + richRuns(p.text) + '</w:p>';
  }).join('');
  const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
  const files = {
    '[Content_Types].xml': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>',
    '_rels/.rels': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>',
    'word/_rels/document.xml.rels': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>',
    'word/styles.xml': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles ' + W + '><w:docDefaults><w:rPrDefault><w:rPr>' + DOCX_FONTS + '<w:sz w:val="21"/><w:szCs w:val="21"/><w:lang w:val="en-US" w:eastAsia="zh-CN"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:line="300" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style></w:styles>',
    'docProps/core.xml': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>' + xesc(docTitle || '') + '</dc:title><dc:creator>法学引注助手</dc:creator></cp:coreProperties>',
    'word/document.xml': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ' + W + '><w:body>' + body + '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1800" w:bottom="1440" w:left="1800" w:header="851" w:footer="992" w:gutter="0"/></w:sectPr></w:body></w:document>',
  };
  return zipWrite(Object.entries(files).map(([name, s]) => ({ name, data: enc(s) })));
}
/** 参考文献 → docx 段落 */
function bibParas(secs, title) {
  const ps = title ? [{ kind: 'title', text: title }] : [];
  for (const s of secs) { if (s.title) ps.push({ kind: 'h', text: s.title }); if (s.sub) ps.push({ kind: 'h2', text: s.sub }); s.items.forEach(it => ps.push({ kind: 'p', text: it.text, mark: it.mark })); }
  return ps;
}

/* ---------- RIS / BibTeX（供 Zotero、EndNote、NoteExpress 导入） ---------- */
function peopleList(raw, lang) {
  raw = clean(raw); if (!raw) return [];
  if (lang === 'zh' || lang === 'ja' || hasCJK(raw)) return P.parseCNPeople(raw).list.map(x => x.name).filter(Boolean);
  return P.parseWesternPeople(raw).list.map(x => clean(typeof x === 'string' ? x : x.name || '')).filter(Boolean);
}
/** 条目 → 通用记录 */
function toRecord(e) {
  const t = T.TYPES[e.type]; if (!t) return null;
  const d = e.data || {}, lang = t.lang;
  const r = { lang, authors: peopleList(d.authors || d.reporter || d.organ || '', lang), editors: peopleList(d.editors || '', lang), translators: peopleList(d.translators || '', lang),
    title: U.stripBook(d.title || d.name || d.caseName || ''), year: yearOf(d.year || d.date || ''), publisher: d.publisher || '', url: d.url || '', doi: e.doi || d.doi || '', note: e.memo || '' };
  const cat = t.cat;
  if (/article/.test(e.type) && !/news/.test(e.type)) Object.assign(r, { kind: 'article', journal: d.journal || '', volume: d.volume || d.vol || '', issue: d.issue || d.no || '', sp: d.first || '' });
  else if (/chapter/.test(e.type) || d.book) Object.assign(r, { kind: 'chapter', book: d.book || '', sp: '' });
  else if (e.type === 'cn_thesis') Object.assign(r, { kind: 'thesis', school: d.school || '', degree: d.degree || '' });
  else if (/news|paper/.test(e.type) || d.paper) Object.assign(r, { kind: 'news', journal: d.paper || '', date: d.date || '' });
  else if (/web|wechat|blog/.test(e.type) || (d.url && !d.publisher)) Object.assign(r, { kind: 'web', site: d.site || d.account || '', date: d.date || d.visited || '' });
  else if (cat === 'book' || /book/.test(e.type) || d.publisher) Object.assign(r, { kind: 'book', edition: d.edition || '' });
  else if (cat === 'law') Object.assign(r, { kind: 'law' });
  else if (cat === 'case') Object.assign(r, { kind: 'case', court: d.court || '' });
  else r.kind = 'generic';
  if (!r.title) r.title = U.toPlain(T.formatCitation(e.type, d, {}).text);
  return r;
}
const RIS_TY = { article: 'JOUR', chapter: 'CHAP', thesis: 'THES', news: 'NEWS', web: 'ELEC', book: 'BOOK', law: 'STAT', case: 'CASE', generic: 'GEN' };
function toRIS(entries) {
  return entries.map(toRecord).filter(Boolean).map(r => {
    const L = []; const add = (k, v) => { v = clean(v); if (v) L.push(k + '  - ' + v); };
    add('TY', RIS_TY[r.kind]);
    r.authors.forEach(a => add('AU', a)); r.editors.forEach(a => add('A2', a)); r.translators.forEach(a => add('A4', a));
    add('TI', r.title);
    if (r.kind === 'article' || r.kind === 'news') add('T2', r.journal);
    if (r.kind === 'chapter') add('T2', r.book);
    add('PY', r.year); add('DA', r.date); add('VL', r.volume); add('IS', r.issue); add('SP', r.sp);
    add('PB', r.kind === 'thesis' ? r.school : r.publisher); add('ET', r.edition); add('M3', r.degree ? r.degree + '学位论文' : '');
    add('DO', r.doi); add('UR', r.url); add('N1', r.note); add('LA', r.lang === 'zh' ? 'zh' : r.lang);
    L.push('ER  - ');
    return L.join('\r\n');
  }).join('\r\n\r\n') + '\r\n';
}
const BIB_KIND = { article: 'article', chapter: 'incollection', thesis: 'phdthesis', news: 'article', web: 'misc', book: 'book', law: 'misc', case: 'misc', generic: 'misc' };
const bibEsc = s => String(s).replace(/([&%$#_])/g, '\\$1').replace(/[{}]/g, '');
function toBibTeX(entries) {
  const used = new Set();
  return entries.map(toRecord).filter(Boolean).map(r => {
    let kind = BIB_KIND[r.kind]; if (r.kind === 'thesis' && /硕士|master/i.test(r.degree)) kind = 'mastersthesis';
    const first = r.authors[0] || 'anon';
    let base = (hasCJK(first) ? first : first.split(/\s+/).pop()).replace(/[^\p{L}\p{N}]/gu, '') + (r.year || '');
    let key = base, i = 1; while (used.has(key)) key = base + String.fromCharCode(96 + ++i); used.add(key);
    const F = []; const add = (k, v) => { v = clean(v); if (v) F.push('  ' + k + ' = {' + bibEsc(v) + '}'); };
    add('author', r.authors.join(' and ')); add('editor', r.editors.join(' and ')); add('translator', r.translators.join(' and '));
    add('title', r.title);
    if (r.kind === 'article' || r.kind === 'news') add('journal', r.journal);
    if (r.kind === 'chapter') add('booktitle', r.book);
    add('year', r.year); add('volume', r.volume); add('number', r.issue); add('pages', r.sp);
    if (r.kind === 'thesis') add('school', r.school); else add('publisher', r.publisher);
    add('edition', r.edition); add('doi', r.doi); add('url', r.url); add('note', r.note);
    if (r.lang === 'zh') add('language', 'chinese');
    return '@' + kind + '{' + key + ',\n' + F.join(',\n') + '\n}';
  }).join('\n\n') + '\n';
}

root.CiteExport = { NUM_STYLES, DIGIT_STYLES, digits, numMark, layoutBib, bibText, bibHTML, bibMarkdown, richToMd, richRuns, docx, bibParas, zipWrite, zipList, zipReplace, crc32, toRecord, toRIS, toBibTeX, xesc };
})(typeof globalThis !== 'undefined' ? globalThis : this);
