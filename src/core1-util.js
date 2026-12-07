/* ==========================================================
 * 法学引注助手 · 核心模块（一）：通用工具
 * 依据《法学引注手册》（第二版，北京大学出版社）
 * ========================================================== */
(function (root) {
'use strict';

/* ---------- 富文本标记：斜体 / 上标 / 小型大写 ---------- */
const I0 = '\u0001', I1 = '\u0002', S0 = '\u0003', S1 = '\u0004', K0 = '\u000e', K1 = '\u000f';
const sc = s => (s ? K0 + s + K1 : '');   // 小型大写（第96条）：纯文本中写作全部大写
const ital = s => (s ? I0 + s + I1 : '');
const sup = s => S0 + s + S1;
const toPlain = s => String(s || '').replace(/\u000e([^\u000f]*)\u000f/g, (m, t) => t.toUpperCase()).replace(/[\u0001-\u0004\u000e\u000f]/g, '');
const escHTML = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const toHTML = s => escHTML(s || '')
  .replace(/\u0001/g, '<i>').replace(/\u0002/g, '</i>')
  .replace(/\u0003/g, '<sup>').replace(/\u0004/g, '</sup>')
  .replace(/\u000e/g, '<span style="font-variant:small-caps">').replace(/\u000f/g, '</span>');

const CJK_RE = /[㐀-鿿豈-﫿]/;
const hasCJK = s => CJK_RE.test(s || '');

function clean(s) {
  return String(s == null ? '' : s)
    .replace(/[​-‍﻿]/g, '')
    .replace(/ /g, ' ')
    .replace(/[ \t\r\n]+/g, ' ')
    .replace(/^[\s　]+|[\s　]+$/g, '');
}

/* ---------- 中文数字 ---------- */
const CND = { '零': 0, '〇': 0, '○': 0, 'Ｏ': 0, '一': 1, '二': 2, '两': 2, '三': 3, '四': 4, '五': 5, '六': 6, '七': 7, '八': 8, '九': 9 };
const CNU = { '十': 10, '百': 100, '千': 1000 };
function cnToInt(str) {
  str = String(str == null ? '' : str).trim();
  if (/^\d+$/.test(str)) return parseInt(str, 10);
  if (!str) return NaN;
  const chars = [...str];
  if (!chars.some(c => c in CNU || c === '万')) {           // 一九九五 / 六九○
    let out = '';
    for (const c of chars) { if (!(c in CND)) return NaN; out += CND[c]; }
    return parseInt(out, 10);
  }
  let total = 0, sec = 0, num = 0;
  for (const c of chars) {
    if (c in CND) num = CND[c];
    else if (c in CNU) { sec += (num || 1) * CNU[c]; num = 0; }
    else if (c === '万') { total += (sec + num) * 10000; sec = 0; num = 0; }
    else return NaN;
  }
  return total + sec + num;
}
const CNNUM = '零〇○一二两三四五六七八九十百千万';
const ROMAN_U = ['', 'Ⅰ', 'Ⅱ', 'Ⅲ', 'Ⅳ', 'Ⅴ', 'Ⅵ', 'Ⅶ', 'Ⅷ', 'Ⅸ', 'Ⅹ', 'Ⅺ', 'Ⅻ'];
function toRoman(n) {
  n = +n; if (n > 0 && n <= 12) return ROMAN_U[n];
  const t = [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
  let r = ''; for (const [v, s] of t) while (n >= v) { r += s; n -= v; } return r;
}

/* ---------- 日期 ---------- */
const EN_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const FR_MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const IT_MONTHS = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
function monthFromName(n) {
  n = String(n || '').toLowerCase().replace(/\.$/, '');
  if (n.length < 3) return 0;
  for (let i = 0; i < 12; i++) {
    if (EN_MONTHS[i].toLowerCase().startsWith(n.slice(0, 3)) && EN_MONTHS[i].toLowerCase().startsWith(n.replace(/^sept$/, 'sep'))) return i + 1;
    if (FR_MONTHS[i] === n || IT_MONTHS[i] === n) return i + 1;
  }
  return 0;
}
function parseDate(s) {
  s = clean(s).replace(/[，,。.]$/, '');
  if (!s) return null;
  let m, r = null;
  if ((m = s.match(/^(\d{4})\s*年\s*(\d{1,2})\s*月\s*(?:(\d{1,2})\s*日)?$/))) r = { y: +m[1], m: +m[2], d: m[3] ? +m[3] : null };
  else if ((m = s.match(/^(\d{4})\s*[\-\/\.．]\s*(\d{1,2})(?:\s*[\-\/\.．]\s*(\d{1,2}))?$/))) r = { y: +m[1], m: +m[2], d: m[3] ? +m[3] : null };
  else if ((m = s.match(/^(\d{4})(\d{2})(\d{2})$/))) r = { y: +m[1], m: +m[2], d: +m[3] };
  else if ((m = s.match(/^(\d{4})\s*年?$/))) r = { y: +m[1], m: null, d: null };
  else if ((m = s.match(/^(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})$/))) r = { y: +m[3], m: +m[2], d: +m[1] };
  else if ((m = s.match(/^(\d{1,2})\s+([A-Za-zéû]+)\.?,?\s+(\d{4})$/)) && monthFromName(m[2])) r = { y: +m[3], m: monthFromName(m[2]), d: +m[1] };
  else if ((m = s.match(/^([A-Za-z]+)\.?\s*(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})$/)) && monthFromName(m[1])) r = { y: +m[3], m: monthFromName(m[1]), d: +m[2] };
  else if ((m = s.match(/^([A-Za-z]+)\.?,?\s+(\d{4})$/)) && monthFromName(m[1])) r = { y: +m[2], m: monthFromName(m[1]), d: null };
  else if ((m = s.match(/^([〇○零一二三四五六七八九]{4})\s*年\s*([一二三四五六七八九十]+)\s*月\s*(?:([一二三四五六七八九十]+)\s*日)?$/))) r = { y: cnToInt(m[1]), m: cnToInt(m[2]), d: m[3] ? cnToInt(m[3]) : null };
  if (!r) return null;
  if (r.m !== null && (r.m < 1 || r.m > 12)) return null;
  if (r.d !== null && (r.d < 1 || r.d > 31)) return null;
  return r;
}
function cnDate(s) {
  const d = parseDate(s); if (!d) return cnText(s);
  return d.y + '年' + (d.m ? d.m + '月' : '') + (d.d ? d.d + '日' : '');
}
function enDate(s) {
  const d = parseDate(s); if (!d) return clean(s);
  return [d.d, d.m ? EN_MONTHS[d.m - 1] : '', d.y].filter(Boolean).join(' ');
}
function frDate(s) {
  const d = parseDate(s); if (!d) return clean(s);
  return [d.d === 1 ? '1er' : d.d, d.m ? FR_MONTHS[d.m - 1] : '', d.y].filter(Boolean).join(' ');
}
function itDate(s) {
  const d = parseDate(s); if (!d) return clean(s);
  return [d.d, d.m ? IT_MONTHS[d.m - 1] : '', d.y].filter(Boolean).join(' ');
}
const pad2 = n => (n < 10 ? '0' : '') + n;
function dotDate(s) {           // 德、俄：06.02.2024
  const d = parseDate(s); if (!d) return clean(s);
  if (!d.m) return String(d.y);
  return (d.d ? pad2(d.d) + '.' : '') + pad2(d.m) + '.' + d.y;
}
function isoDate(s) {           // 俄文网络：2024-02-05
  const d = parseDate(s); if (!d) return clean(s);
  return d.y + (d.m ? '-' + pad2(d.m) : '') + (d.d ? '-' + pad2(d.d) : '');
}
function jpDate(s) {
  const d = parseDate(s); if (!d) return clean(s);
  return d.y + '年' + (d.m ? d.m + '月' : '') + (d.d ? d.d + '日' : '');
}
function yearOf(s) { const m = String(s || '').match(/(1[0-9]{3}|20[0-9]{2})/); return m ? m[1] : ''; }

/* ---------- 中文文本规范化（第24条：标点符号） ---------- */
const C_PREV = '[\\u3400-\\u9fff\\uf900-\\ufaff》」』”’）〉]';
const C_NEXT = '[\\u3400-\\u9fff\\uf900-\\ufaff《「『“‘（〈]';
const RE_HALF_PUNCT = new RegExp('(?<=' + C_PREV + ')\\s*([,:;?!])\\s*|\\s*([,:;?!])\\s*(?=' + C_NEXT + ')', 'g');
const RE_DASH = new RegExp('(?<=' + C_PREV + ')\\s*(?:——|—|--|－－|──|―|─|――)\\s*(?=' + C_NEXT + ')', 'g');
const RE_DOT = /(?<=[㐀-鿿])\s*[•・‧∙⋅·.．]\s*(?=[㐀-鿿])/g;
const HALF_MAP = { ',': '，', ':': '：', ';': '；', '?': '？', '!': '！' };
function cnText(s) {
  s = clean(s);
  if (!s || !hasCJK(s)) return s;
  if (s.includes('"')) { let open = true; s = s.replace(/"/g, () => { const r = open ? '“' : '”'; open = !open; return r; }); }
  s = s.replace(/\(([^()]*)\)/g, (m, inner, off, str) => {
    const prev = str[off - 1] || '', next = str[off + m.length] || '';
    if (/^[0-9A-Za-zⅠ-Ⅻ]{1,5}$/.test(inner) && /[0-9A-Za-z]/.test(prev)) return m;   // 42(3)、217A(Ⅲ)
    if (!hasCJK(inner) && !hasCJK(prev) && !hasCJK(next)) return m;
    return '（' + inner + '）';
  });
  s = s.replace(RE_HALF_PUNCT, (m, a, b) => HALF_MAP[a || b]);
  s = s.replace(/<([^<>《》]{2,60})>/g, (m, t) => (hasCJK(t) ? '〈' + t + '〉' : m));   // 用小于号、大于号代替的书名号
  s = s.replace(RE_DASH, '——');
  s = s.replace(RE_DOT, '·');
  s = s.replace(/(?<=[一-鿿])\s*[•・‧∙⋅.．]\s*(?=[A-Z][.·•・])/g, '·');   // 理查德.J.皮尔斯 → 理查德·J.皮尔斯
  s = s.replace(/([A-Z])\s*[·•・‧∙⋅]\s*(?=[㐀-鿿])/g, '$1.');   // 理查德·J·皮尔斯 → J.皮尔斯（第33条）
  s = s.replace(/([A-Z])\.\s+(?=[㐀-鿿])/g, '$1.');
  return s;
}
/** 去掉包住整个名称的书名号；“《甲》适用研究”“论《乙》”中的书名号不动，残缺的半边去掉 */
function stripBook(s) {
  s = clean(s);
  const open = '《〈<', close = '》〉>';
  const match = t => { let d = 0; for (let i = 0; i < t.length; i++) { if (open.includes(t[i])) d++; else if (close.includes(t[i]) && --d === 0) return i; } return -1; };
  if (s && open.includes(s[0])) {
    const k = match(s);
    if (k === s.length - 1) return s.slice(1, -1).trim();
    if (k < 0) s = s.slice(1).trim();
  }
  if (s && close.includes(s[s.length - 1])) { let d = 0; for (const ch of s) { if (open.includes(ch)) d++; else if (close.includes(ch)) d--; } if (d < 0) s = s.slice(0, -1).trim(); }
  return s;
}
/** 去掉包住整个文字的引号；只包住一部分的不动 */
function stripQuote(s) {
  const t = clean(s), pair = { '“': '”', '"': '"', '「': '」', '『': '』', "'": "'", '‘': '’' }, c = pair[t[0]];
  if (c && t.endsWith(c) && t.length > 2 && !t.slice(1, -1).includes(t[0]) && !t.slice(1, -1).includes(c)) return t.slice(1, -1).trim();
  if (c && !t.slice(1).includes(c)) return t.slice(1).trim();
  const o = Object.keys(pair).find(k => t.endsWith(pair[k]) && !t.slice(0, -1).includes(k));
  return o && !/[A-Za-z]'$|[A-Za-z]’$/.test(t) ? t.slice(0, -1).trim() : t;
}
/** 文献名称（第37条）：内层书名号改单书名号；主标题问号后不用冒号 */
function cnTitle(t) {
  t = cnText(stripBook(t));
  t = t.replace(/《/g, '〈').replace(/》/g, '〉');
  t = t.replace(/([？?])\s*[：:]\s*/, '？——');
  return t;
}
function stripEnd(s) { return String(s || '').replace(/[\s。．.，,；;]+$/, ''); }

/* ---------- 页码（第48、107条） ---------- */
function normRange(s) {
  return String(s).replace(/(\d[a-z]?)\s*(?:[–—―－~～\-]+|至|到)\s*(?=\d)/g, '$1-')
    .replace(/\b(\d+)-(\d+)\b/g, (m, a, b) => (b.length < a.length && +(a.slice(0, a.length - b.length) + b) > +a ? a + '-' + a.slice(0, a.length - b.length) + b : m));
}
/** “83-103+206”：分出转页部分，返回 { page, extra }；没有时 extra 为空 */
function splitPlusPages(s) {
  const m = String(s == null ? '' : s).match(/^(.*?\d\s*页?)\s*[+＋]\s*第?\s*(\d+(?:\s*[-–—~～]\s*\d+)?(?:\s*[+＋、,，]\s*\d+(?:\s*[-–—~～]\s*\d+)?)*)\s*页?\s*$/);
  if (!m) return { page: s, extra: '' };
  return { page: m[1].trim() + (/^第/.test(m[1]) && !/页$/.test(m[1]) ? '页' : ''), extra: m[2].replace(/\s+/g, '').replace(/[+＋,，]/g, '、') };
}
const plusNote = extra => `原文还有第${extra}页（“+${extra}”），可能是转页，或英文摘要、参考文献所在页，默认没有写入；需要时请自行补上`;
function pagesCN(s) {
  s = clean(s); if (!s) return '';
  let t = s.replace(/^[,，、]\s*/, '');
  let core = t.replace(/页\s*[、，,]\s*第/g, '、')
    .replace(/^第\s*/, '').replace(/\s*页$/, '')
    .replace(/^(?:pp?\.|P{1,2}\.?|页码?[:：]?)\s*/i, '');
  core = normRange(core).replace(/\s*页?\s*[,，、;；+＋]\s*第?\s*/g, '、').replace(/\s+/g, '');   // “83-103+206”按不连续的页码处理（第48条）
  if (/^\d+[ab]?(?:[\-、]\d+[ab]?)*$/.test(core)) {
    core = core.replace(/(^|、)(\d+)、(\d+)(?=$|、)/g, (m, pre, a, b) => (+b === +a + 1 ? pre + a + '-' + b : m));
    return '第' + core + '页';
  }
  return cnText(t);
}
function pagesEN(s, bare) {
  s = clean(s); if (!s) return '';
  let core = s.replace(/^(?:pp?\.|at)\s*/i, '');
  core = normRange(core).replace(/\s*,\s*/g, ', ');
  if (/^\d+[a-zA-Z]?(?:-\d+[a-zA-Z]?)?(?:, \d+(?:-\d+)?)*(?: (?:ss?|ff?)\.?)?$/.test(core)) return bare ? core : 'p. ' + core;
  return s.replace(/^pp\./, 'p.');
}

/* ---------- 版次 ---------- */
function parseEdition(s) {
  s = clean(s).replace(/^[（(]|[）)]$/g, '');
  if (!s) return { n: null, text: '' };
  let m;
  if ((m = s.match(/(\d+)/)) && +m[1] < 100) return { n: +m[1], text: s };
  if ((m = s.match(/第?([一二三四五六七八九十]+)\s*版/)) || (m = s.match(/^([一二三四五六七八九十]+)$/))) return { n: cnToInt(m[1]), text: s };
  return { n: null, text: s };
}
const ordinal = n => { const v = n % 100; if (v >= 11 && v <= 13) return n + 'th'; return n + ({ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] || 'th'); };
function edCN(s) { const e = parseEdition(s); if (e.n === null) return cnText(e.text); return e.n === 1 ? '' : '第' + e.n + '版'; }
function edEN(s) { const e = parseEdition(s); if (e.n === null) return e.text; return e.n === 1 ? '' : ordinal(e.n) + ' ed.'; }
function edFR(s) { const e = parseEdition(s); if (e.n === null) return e.text; return e.n === 1 ? '1' + sup('re') + ' éd.' : e.n + sup('e') + ' éd.'; }
function edDE(s) { const e = parseEdition(s); if (e.n === null) return e.text; return e.n === 1 ? '' : e.n + '. Aufl.'; }
function edIT(s) { const e = parseEdition(s); if (e.n === null) return e.text; return e.n === 1 ? '' : e.n + ' ed.'; }
function edRU(s) { const e = parseEdition(s); if (e.n === null) return e.text ? '(' + e.text + ')' : ''; return e.n === 1 ? '' : '(' + e.n + '-е издание)'; }
/** 卷、辑的写法：照原文，不把“辑”改成“卷”，只作提示（第39、44条） */
function volHint(d, ctx) {
  const v = clean(d.volume);
  if (/^\d+$/.test(v)) ctx.info('“卷/辑”只填了数字，按“卷”标注；如原书称“辑”“册”，请写全，如“第' + v + '辑”', '第39条');
  else if (/[辑輯]/.test(v) && !d.jikan) ctx.info('照原文保留“辑”；如属集刊等连续出版物，卷、辑不加括号，请勾选“集刊”', '第39、44条');
}
function volCN(s) {
  s = clean(s).replace(/^[（(]|[）)]$/g, ''); if (!s) return '';
  if (/^\d+$/.test(s)) return '第' + s + '卷';
  return cnText(s).replace(/第([一二三四五六七八九十百]+)(卷|辑|册|分册|编|集|輯|冊)/g, (m, n, u) => '第' + cnToInt(n) + u);
}

/* ---------- 英文标题实词首字母大写（第103条） ---------- */
const SMALL = new Set(('a an the and but or nor for so yet as at by in of off on per to up via vs v from into onto upon with over than ' +
  'about above across after against along among around before behind below beneath beside besides between beyond despite down during except ' +
  'inside near outside past since through throughout toward towards under underneath until unto within without amid').split(' '));
function titleCase(s) {
  s = clean(s); if (!s) return s;
  const letters = s.replace(/[^A-Za-z]/g, '');
  const allCaps = letters.length > 3 && letters === letters.toUpperCase();
  let first = true;
  return s.split(/(\s+)/).map(tok => {
    if (/^\s+$/.test(tok)) return tok;
    const m = tok.match(/^([“"‘'(\[]*)(.*?)([”"’'),.:;?!\]]*)$/);
    let [, pre, core, post] = m;
    if (allCaps) core = core.toLowerCase();
    const isFirst = first;
    first = /[:?!—]$/.test(post) || /[:—]$/.test(core);
    if (!core) return tok;
    const fixPart = (w, isLead) => {
      if (!w) return w;
      if (/[A-Z]/.test(w.slice(1)) || /\d/.test(w)) return w;   // iPhone, U.S., 19th
      const lw = w.toLowerCase();
      if (!isLead && SMALL.has(lw)) return lw;
      return w.charAt(0).toUpperCase() + w.slice(1);
    };
    core = core.split(/([\-\/])/).map((p, i) => (i % 2 ? p : fixPart(p, (isFirst && i === 0) || (i > 0 && !SMALL.has(p.toLowerCase()))))).join('');
    return pre + core + post;
  }).join('');
}
/** 期刊名缩写展开（第97条：报刊名称一般写全称） */
const JOURNAL_ABBR = {
  'Yale L.J.': 'Yale Law Journal', 'Harv. L. Rev.': 'Harvard Law Review', 'Colum. L. Rev.': 'Columbia Law Review',
  'Stan. L. Rev.': 'Stanford Law Review', 'U. Chi. L. Rev.': 'University of Chicago Law Review', 'Mich. L. Rev.': 'Michigan Law Review',
  'Cal. L. Rev.': 'California Law Review', 'N.Y.U. L. Rev.': 'New York University Law Review', 'Va. L. Rev.': 'Virginia Law Review',
  'Tex. L. Rev.': 'Texas Law Review', 'Geo. L.J.': 'Georgetown Law Journal', 'Duke L.J.': 'Duke Law Journal',
  'Cornell L. Rev.': 'Cornell Law Review', 'Nw. U. L. Rev.': 'Northwestern University Law Review', 'UCLA L. Rev.': 'UCLA Law Review',
  'U. Pa. L. Rev.': 'University of Pennsylvania Law Review', 'Am. J. Comp. L.': 'American Journal of Comparative Law',
  'Am. J. Int\'l L.': 'American Journal of International Law', 'Harv. Hum. Rts. J.': 'Harvard Human Rights Journal',
  'Harv. Int\'l L.J.': 'Harvard International Law Journal', 'Am. J. Pol. Sci.': 'American Journal of Political Science',
  'J. Legal Stud.': 'Journal of Legal Studies', 'J.L. & Econ.': 'Journal of Law and Economics', 'Sup. Ct. Rev.': 'Supreme Court Review',
  'Minn. L. Rev.': 'Minnesota Law Review', 'Wis. L. Rev.': 'Wisconsin Law Review', 'Iowa L. Rev.': 'Iowa Law Review',
  'Vand. L. Rev.': 'Vanderbilt Law Review', 'B.U. L. Rev.': 'Boston University Law Review', 'Notre Dame L. Rev.': 'Notre Dame Law Review',
  'Ohio St. L.J.': 'Ohio State Law Journal', 'Mod. L. Rev.': 'Modern Law Review', 'Oxford J. Legal Stud.': 'Oxford Journal of Legal Studies',
  'Cambridge L.J.': 'Cambridge Law Journal', 'L.Q. Rev.': 'Law Quarterly Review', 'Eur. J. Int\'l L.': 'European Journal of International Law',
  'Colum. J. Asian L.': 'Columbia Journal of Asian Law', 'Wash. U. L. Rev.': 'Washington University Law Review', 'U. Pa. Asian L. Rev.': 'University of Pennsylvania Asian Law Review',
  'U. Pa. J. Int\'l L.': 'University of Pennsylvania Journal of International Law', 'U. Pa. J. Bus. L.': 'University of Pennsylvania Journal of Business Law',
  'Bus. Law.': 'Business Lawyer', 'Del. J. Corp. L.': 'Delaware Journal of Corporate Law', 'J. Corp. L.': 'Journal of Corporation Law',
  'Transactions: Tenn. J. Bus. L.': 'Transactions: Tennessee Journal of Business Law', 'Colum. Bus. L. Rev.': 'Columbia Business Law Review',
  'Fordham L. Rev.': 'Fordham Law Review', 'Pace Int\'l L. Rev.': 'Pace International Law Review',
};
const ABBR_TOKENS = {
  'L.': 'Law', 'Rev.': 'Review', 'J.': 'Journal', "Int'l": 'International', 'Comp.': 'Comparative', 'U.': 'University', 'Am.': 'American',
  'Pol.': 'Political', 'Sci.': 'Science', 'Q.': 'Quarterly', 'Hum.': 'Human', 'Rts.': 'Rights', 'Const.': 'Constitutional', 'Admin.': 'Administrative',
  'Crim.': 'Criminal', 'Econ.': 'Economics', 'Stud.': 'Studies', 'Envtl.': 'Environmental', 'Pub.': 'Public', 'Bus.': 'Business', 'Tech.': 'Technology',
  'Prop.': 'Property', 'Fam.': 'Family', 'Hist.': 'History', 'Phil.': 'Philosophy', 'Soc.': 'Social', 'Eur.': 'European', 'Brit.': 'British',
  'Chi.': 'Chicago', 'Harv.': 'Harvard', 'Colum.': 'Columbia', 'Stan.': 'Stanford', 'Mich.': 'Michigan', 'Cal.': 'California', 'Geo.': 'Georgetown',
  'Penn.': 'Pennsylvania', 'Pa.': 'Pennsylvania', 'Va.': 'Virginia', 'Tex.': 'Texas', 'Asian': 'Asian', 'Chinese': 'Chinese', 'Legal': 'Legal',
  'Contemp.': 'Contemporary', 'Probs.': 'Problems', 'Ann.': 'Annual', 'Ass\'n': 'Association', 'Dev.': 'Development', 'Gov\'t': 'Government',
  'Reg.': 'Regulation', 'Trade': 'Trade', 'Tax\'n': 'Taxation', 'Lab.': 'Labor', 'Emp.': 'Employment', 'Health': 'Health', 'Med.': 'Medicine',
  'Intell.': 'Intellectual', 'Ethics': 'Ethics', 'Res.': 'Research', 'Juris.': 'Jurisprudence', 'Wash.': 'Washington', 'St.': 'State',
};
function expandJournal(j, ctx) {
  const s = clean(j); if (!s) return s;
  const key = s.replace(/[’‘]/g, "'").replace(/\s+/g, ' '), bare = x => x.replace(/[.\s]/g, '').toLowerCase();
  if (JOURNAL_ABBR[key]) { ctx && ctx.info(`期刊名缩写“${key}”已展开为全称`, '第97条'); return JOURNAL_ABBR[key]; }
  const compact = key.replace(/\s/g, '');
  for (const k in JOURNAL_ABBR) if (k.replace(/\s/g, '') === compact) { ctx && ctx.info(`期刊名缩写“${key}”已展开为全称`, '第97条'); return JOURNAL_ABBR[k]; }
  for (const k in JOURNAL_ABBR) if (bare(k) === bare(key)) { ctx && ctx.info(`期刊名缩写“${key}”已展开为全称`, '第97条'); return JOURNAL_ABBR[k]; }
  // 不加点的缩写：Pace Int'l L Rev
  { const tk = key.split(' '), ab = t => ABBR_TOKENS[t] || ABBR_TOKENS[t + '.']; if (/(?:^|\s)L (?:Rev|J|Q)\.?$/.test(key) && !/\./.test(key)) { const out = tk.map(t => (t.length <= 5 && ab(t)) || t).join(' '); ctx && ctx.warn(`期刊名“${key}”疑为缩写，已推测展开为“${out}”，请核对`, '第97条'); return out; } }
  const toks = key.replace(/([A-Za-z])\.([A-Z])/g, '$1. $2').split(' ');
  if (toks.filter(t => /\.$/.test(t) && t.length <= 6).length >= 2) {
    const out = toks.map(t => ABBR_TOKENS[t] || t).join(' ').replace(/^(\w+) & /, '$1 and ');
    if (out !== key && !/\b[A-Z][a-z]{0,4}\.(?=\s|$)/.test(out)) { ctx && ctx.warn(`期刊名“${key}”疑为缩写，已推测展开为“${out}”，请核对`, '第97条'); return out; }
    ctx && ctx.warn(`期刊名“${key}”疑为缩写，报刊名称一般应写全称`, '第97条');
  }
  return s;
}

/* ---------- 编号样式 ---------- */
function circled(n) {
  if (n >= 1 && n <= 20) return String.fromCharCode(0x2460 + n - 1);
  if (n >= 21 && n <= 35) return String.fromCharCode(0x3251 + n - 21);
  if (n >= 36 && n <= 50) return String.fromCharCode(0x32B1 + n - 36);
  return '(' + n + ')';
}
function noteMark(n, style) {
  switch (style) {
    case 'circle': return circled(n);
    case 'square': return '[' + n + ']';
    case 'dot': return n + '.';
    case 'none': return '';
    default: return '〔' + n + '〕';
  }
}
function refMark(n, style) {   // 用于“同前注〔n〕”
  return style === 'circle' ? circled(n) : style === 'square' ? '[' + n + ']' : '〔' + n + '〕';
}

/* ---------- 字符级差异（用于展示修改） ---------- */
function diffChars(a, b) {
  a = [...a]; b = [...b];
  const n = a.length, m = b.length;
  if (n * m > 400000) return [{ t: 'del', s: a.join('') }, { t: 'ins', s: b.join('') }];
  const dp = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--)
    dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const out = []; let i = 0, j = 0;
  const push = (t, s) => { const l = out[out.length - 1]; if (l && l.t === t) l.s += s; else out.push({ t, s }); };
  while (i < n && j < m) {
    if (a[i] === b[j]) { push('eq', a[i]); i++; j++; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) { push('del', a[i]); i++; }
    else { push('ins', b[j]); j++; }
  }
  while (i < n) push('del', a[i++]);
  while (j < m) push('ins', b[j++]);
  return out;
}

root.CiteUtil = {
  I0, I1, S0, S1, K0, K1, ital, sup, sc, toPlain, toHTML, escHTML, hasCJK, clean, cnToInt, CNNUM, toRoman,
  parseDate, cnDate, enDate, frDate, itDate, dotDate, isoDate, jpDate, yearOf, EN_MONTHS,
  volHint, splitPlusPages, plusNote, cnText, cnTitle, stripBook, stripQuote, stripEnd, normRange, pagesCN, pagesEN,
  parseEdition, ordinal, edCN, edEN, edFR, edDE, edIT, edRU, volCN,
  titleCase, expandJournal, JOURNAL_ABBR, circled, noteMark, refMark, diffChars,
};
})(typeof globalThis !== 'undefined' ? globalThis : this);
