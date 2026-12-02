/* ==========================================================
 * 联网核查：信息不完整时，用 DOI 或标题查询 Crossref / OpenAlex 公开书目数据补全
 * 只发送 DOI、标题和第一作者；结果须标题高度一致、语种一致才采用
 * ========================================================== */
(function (root) {
'use strict';
const U = root.CiteUtil, X = root.CiteParse;
const { clean, hasCJK } = U;

async function getJSON(url, accept) {
  const D = root.desktop;
  accept = accept || 'application/json';
  if (D && D.request) {
    const r = await D.request({ url, method: 'GET', headers: { Accept: accept } });
    if (r.error || r.status !== 200) throw new Error(r.error || 'HTTP ' + r.status);
    return JSON.parse(r.text);
  }
  const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), 12000);
  try {
    const res = await fetch(url, { signal: ctl.signal, headers: { Accept: accept } });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return await res.json();
  } finally { clearTimeout(tm); }
}
const norm = s => String(s || '').toLowerCase().replace(/<[^>]+>/g, '').replace(/[\s\p{P}\p{S}]/gu, '');
/** 标题相似度（二元组 Dice 系数） */
function sim(a, b) {
  a = norm(a); b = norm(b);
  if (!a || !b) return 0;
  if (a === b) return 1;
  const bg = s => { const m = new Map(); for (let i = 0; i < s.length - 1; i++) { const k = s.slice(i, i + 2); m.set(k, (m.get(k) || 0) + 1); } return m; };
  const A = bg(a), B = bg(b); let inter = 0;
  for (const [k, v] of A) inter += Math.min(v, B.get(k) || 0);
  return (2 * inter) / Math.max(1, a.length - 1 + b.length - 1);
}
function fromCrossref(w) {
  const title = clean((w.title || [])[0] || '').replace(/<[^>]+>/g, ''), sub = clean((w.subtitle || [])[0] || '');
  const zh = hasCJK(title);
  const authors = (w.author || []).map(a => (a.family && a.given ? (hasCJK(a.family + a.given) ? a.family + a.given : a.given + ' ' + a.family) : a.name || a.family || '')).filter(Boolean);
  const dp = (w.issued || w['published-print'] || w['published-online'] || {})['date-parts'];
  return { source: 'Crossref', title: sub && !title.includes(sub) ? title + (zh ? '——' : ': ') + sub : title, authors, journal: clean((w['container-title'] || [])[0] || ''),
    year: dp && dp[0] && dp[0][0] ? String(dp[0][0]) : '', volume: w.volume || '', issue: w.issue || '', page: w.page || '', publisher: w.publisher || '', kind: w.type || '', doi: w.DOI || '' };
}
function fromOpenAlex(w) {
  const b = w.biblio || {}, src = ((w.primary_location || {}).source) || {};
  return { source: 'OpenAlex', title: clean(w.title || w.display_name || ''), authors: (w.authorships || []).map(a => a.author && a.author.display_name).filter(Boolean),
    journal: src.display_name || '', year: w.publication_year ? String(w.publication_year) : '', volume: b.volume || '', issue: b.issue || '',
    page: b.first_page ? b.first_page + (b.last_page ? '-' + b.last_page : '') : '', publisher: src.host_organization_name || '', kind: w.type || '', doi: String(w.doi || '').replace(/^https?:\/\/doi\.org\//, '') };
}
const CR_FIELDS = 'DOI,title,subtitle,author,container-title,issued,volume,issue,page,publisher,type';

/* ---------- 按 DOI / ISBN 添加 ---------- */
/** 识别输入是否为 DOI 或 ISBN；返回 { kind, id } 或 null */
function detectId(s) {
  const t = clean(s);
  let m;
  if ((m = t.match(/^(?:doi\s*[:：]?\s*|https?:\/\/(?:dx\.)?doi\.org\/)?(10\.\d{4,9}\/\S+)$/i))) return { kind: 'doi', id: m[1].replace(/[.,;。，；]+$/, '') };
  const digits = t.replace(/^isbn(?:-1[03])?\s*[:：]?\s*/i, '').replace(/[\s-]/g, '');
  if (/^(97[89]\d{10}|\d{9}[\dXx])$/.test(digits) && (/isbn/i.test(t) || isbnOK(digits))) return { kind: 'isbn', id: digits.toUpperCase() };
  return null;
}
function isbnOK(d) {
  if (d.length === 13) { let s = 0; for (let i = 0; i < 13; i++) s += +d[i] * (i % 2 ? 3 : 1); return s % 10 === 0; }
  let s = 0; for (let i = 0; i < 10; i++) s += (d[i] === 'X' || d[i] === 'x' ? 10 : +d[i]) * (10 - i); return s % 11 === 0;
}
const isbn13 = d => { if (d.length === 13) return d; const b = '978' + d.slice(0, 9); let s = 0; for (let i = 0; i < 12; i++) s += +b[i] * (i % 2 ? 3 : 1); return b + ((10 - s % 10) % 10); };
/** Crossref 记录 → 识别结果 */
function hitToResult(h, via) {
  const zh = hasCJK(h.title + h.journal);
  const au = h.authors.join(zh ? '、' : '; ');
  let type, data;
  if (/book-chapter|book-section|book-part/.test(h.kind)) { type = zh ? 'cn_chapter' : 'en_chapter'; data = { authors: au, title: h.title, book: h.journal, publisher: h.publisher, year: h.year }; }
  else if (/^(book|monograph|edited-book|reference-book)$/.test(h.kind)) { type = zh ? 'cn_book' : 'en_book'; data = { authors: au, title: h.title, publisher: h.publisher, year: h.year }; }
  else { type = zh ? 'cn_article' : 'en_article'; data = zh ? { authors: au, title: h.title, journal: h.journal, year: h.year, issue: h.issue } : { authors: au, title: h.title, journal: h.journal.replace(/^The\s+/, ''), volume: h.volume, issue: h.issue, first: String(h.page).split('-')[0], year: h.year }; }
  const d = data;
  const ok = d.title && d.authors && d.year && (d.journal || d.publisher || d.book);
  return { type, data, conf: ok ? 'high' : 'mid', via, notes: ok ? [] : ['书目数据不完整，请补充'], doi: h.doi, checked: h.source };
}
async function byDOI(doi) {
  let err;
  try {
    const j = await getJSON('https://api.crossref.org/works/' + encodeURIComponent(doi));
    if (j && j.message) return hitToResult(fromCrossref(j.message), 'DOI 查询（Crossref）');
  } catch (e) { err = e; }
  // 非 Crossref 注册的 DOI（DataCite 等）：通过 doi.org 内容协商取 CSL JSON
  try {
    const c = await getJSON('https://doi.org/' + encodeURI(doi), 'application/vnd.citationstyles.csl+json');
    if (c && c.title) {
      const dp = (c.issued || c['published-print'] || {})['date-parts'];
      const h = { source: 'doi.org', title: clean(Array.isArray(c.title) ? c.title[0] : c.title), authors: (c.author || []).map(a => (a.family && a.given ? (hasCJK(a.family + a.given) ? a.family + a.given : a.given + ' ' + a.family) : a.literal || a.family || '')).filter(Boolean),
        journal: clean(Array.isArray(c['container-title']) ? c['container-title'][0] || '' : c['container-title'] || ''), year: dp && dp[0] && dp[0][0] ? String(dp[0][0]) : '',
        volume: c.volume || '', issue: c.issue || '', page: c.page || '', publisher: c.publisher || '', kind: c.type === 'article-journal' ? 'journal-article' : c.type === 'chapter' ? 'book-chapter' : c.type || '', doi };
      return hitToResult(h, 'DOI 查询（doi.org）');
    }
  } catch (e) { err = err || e; }
  throw new Error(err && !/HTTP 404/.test(err.message || '') ? '无法查询 DOI（' + (err.message || '网络不可用') + '）' : '没有找到这个 DOI');
}
/** ISBN：依次查询 Open Library 与 Google Books；中文图书收录有限 */
async function byISBN(isbn) {
  const code = isbn13(isbn);
  const mk = (title, sub, authors, publisher, date, src) => {
    title = clean(title); if (!title) return null;
    const zh = hasCJK(title);
    const t = sub && !title.includes(sub) ? title + (zh ? '：' : ': ') + clean(sub) : title;
    const data = { authors: authors.map(clean).filter(Boolean).join(zh ? '、' : '; '), title: t, publisher: clean(publisher), year: (String(date || '').match(/(?:1[5-9]|20)\d{2}/) || [''])[0] };
    const ok = data.authors && data.publisher && data.year;
    return { type: zh ? 'cn_book' : 'en_book', data, conf: ok ? 'high' : 'mid', via: 'ISBN 查询（' + src + '）', notes: (ok ? [] : ['书目数据不完整，请补充']).concat(zh ? ['译者、版次等信息请以版权页为准（第26条）'] : []), checked: src };
  };
  let err = null;
  try {
    const j = await getJSON('https://openlibrary.org/api/books?bibkeys=ISBN:' + code + '&format=json&jscmd=data');
    const b = j && j['ISBN:' + code];
    if (b) { const r = mk(b.title, b.subtitle, (b.authors || []).map(a => a.name), ((b.publishers || [])[0] || {}).name, b.publish_date, 'Open Library'); if (r) return r; }
  } catch (e) { err = e; }
  try {
    const j = await getJSON('https://www.googleapis.com/books/v1/volumes?q=isbn:' + code);
    const v = j && j.items && j.items[0] && j.items[0].volumeInfo;
    if (v) { const r = mk(v.title, v.subtitle, v.authors || [], v.publisher, v.publishedDate, 'Google Books'); if (r) return r; }
  } catch (e) { err = err || e; }
  if (err && !(err.message || '').startsWith('HTTP 4')) throw new Error('无法连接书目数据库（' + (err.message || '网络不可用') + '）');
  throw new Error('没有找到这个 ISBN 的书目数据' + (code.startsWith('9787') ? '（国内图书收录较少，可改用自然语言描述）' : ''));
}

/** 查询：有 DOI 直接取；否则按标题检索并挑选最匹配的一条 */
async function lookup(title, author, doi) {
  if (doi) {
    try { const j = await getJSON('https://api.crossref.org/works/' + encodeURIComponent(doi)); if (j && j.message) return Object.assign(fromCrossref(j.message), { score: 1 }); } catch (e) { /* 改用标题检索 */ }
  }
  if (!title || title.length < 4) return null;
  const zh = hasCJK(title);
  const sur = clean(author).split(/\s+/).pop().toLowerCase();
  const pick = list => {
    // 标题须高度一致；同等条件下优先作者相符、期刊论文、年份最早（第12条：引用最初刊发的文献）
    const ok = list.filter(c => c.title && hasCJK(c.title) === zh).map(c => {
      const s = sim(title, c.title);
      const au = sur && c.authors.some(a => a.toLowerCase().includes(sur)) ? 0.2 : sur && c.authors.length ? -0.3 : 0;
      return Object.assign(c, { score: s, rank: s + au + (/journal-article|article/.test(c.kind) ? 0.1 : 0) });
    }).filter(c => c.score >= 0.9);
    ok.sort((a, b) => (b.rank - a.rank) || ((+a.year || 9999) - (+b.year || 9999)));
    return ok[0] || null;
  };
  const q = encodeURIComponent(clean(title + ' ' + (author || '')));
  try {
    const j = await getJSON(`https://api.crossref.org/works?query.bibliographic=${q}&rows=10&select=${CR_FIELDS}`);
    const best = pick(((j.message || {}).items || []).map(fromCrossref));
    if (best) return best;
  } catch (e) { /* 继续尝试 OpenAlex */ }
  const j = await getJSON(`https://api.openalex.org/works?search=${encodeURIComponent(title)}&per-page=10`);
  return pick((j.results || []).map(fromOpenAlex));
}

/** 判断识别结果是否“零散”，需要联网核查 */
function needsCheck(r) {
  if (!r || !r.data) return false;
  const d = r.data, t = r.type;
  if (t === 'cn_thesis') return false;   // 书目数据库不收中文学位论文，以免误配同名期刊论文
  if (r.doi) return true;
  if ((r.unsure || []).length) return true;   // 有待确认的字段时，先联网尝试印证
  if (/article/.test(t)) return !d.authors || !d.journal || !d.year || (t === 'cn_article' && !d.issue && d.style !== 'vq');
  if (/book/.test(t)) return !d.authors || !d.publisher || !d.year;
  return r.conf !== 'high';
}

/** 联网核查并补全，返回新的识别结果；查不到时原样返回并附说明 */
async function verify(r) {
  const d = r.data || {};
  const first = (String(d.authors || '').split(/[、,，;；&]| and /)[0] || '').trim();
  let hit;
  try { hit = await lookup(d.title || '', first, r.doi); }
  catch (e) { return Object.assign({}, r, { notes: (r.notes || []).concat(['未能联网核对（' + (e.message || '网络不可用') + '）']) }); }
  if (!hit) return Object.assign({}, r, { notes: (r.notes || []).concat(['已联网检索，没有找到可靠匹配的记录']) });
  const out = Object.assign({}, r, { data: Object.assign({}, d), notes: (r.notes || []).slice() });
  const zh = hasCJK(hit.title);
  const filled = [];
  out.unsure = (r.unsure || []).map(u => Object.assign({}, u));
  const set = (k, v, label) => {
    if (v && !clean(out.data[k])) {
      out.data[k] = String(v); filled.push(label);
      if (['journal', 'year', 'issue', 'volume', 'authors'].includes(k)) out.unsure.push({ k, why: `由联网记录（${hit.source}）补充，未能与文件内容核对` });
    }
  };
  // 已有但待确认的字段：联网记录相同则视为已印证，不同则写明差异
  const same = (k, a, b) => {
    if (!a || !b) return null;
    if (k === 'title') return sim(a, b) >= 0.95;
    if (k === 'authors') { const f = s => clean(String(s).split(/[、,，;；&]| and /)[0]).toLowerCase(); const A = f(a), B = f(b); return !!A && (A === B || A.endsWith(B.split(/\s+/).pop()) || B.endsWith(A.split(/\s+/).pop())); }
    if (k === 'journal') return norm(X.canonJournal ? X.canonJournal(a).name : a) === norm(X.canonJournal ? X.canonJournal(b).name : b) || norm(a).replace(/^the/, '') === norm(b).replace(/^the/, '');
    return String(a).replace(/^0+/, '') === String(b).replace(/^0+/, '');
  };
  const hitVal = { title: hit.title, authors: hit.authors.join('、'), journal: hit.journal, year: hit.year, issue: hit.issue };
  out.unsure = out.unsure.filter(u => {
    const ok = same(u.k, out.data[u.k], hitVal[u.k]);
    if (ok === true) { out.notes.push(`“${{ title: '标题', authors: '作者', journal: '期刊', year: '年份', issue: '期号' }[u.k] || u.k}”与联网记录一致，已印证`); return false; }
    if (ok === false) u.why += `；联网记录为“${hitVal[u.k]}”`;
    return true;
  });
  // 类型推测有误时，按书目数据纠正
  const guessed = (r.notes || []).some(n => /类型为推测/.test(n));
  if (hit.kind === 'journal-article' || hit.kind === 'article') { if ((!/article/.test(out.type) && out.type !== 'cn_thesis') || guessed) out.type = zh ? 'cn_article' : 'en_article'; }
  else if ((hit.kind === 'book' || hit.kind === 'monograph') && guessed) out.type = zh ? 'cn_book' : 'en_book';
  set('title', hit.title, '标题');
  set('authors', hit.authors.join(zh ? '、' : '; '), '作者');
  set('year', hit.year, '年份');
  const isJournal = /journal-article|^article$/.test(hit.kind);
  if (/article/.test(out.type) && isJournal) {
    if (!zh || hasCJK(hit.journal)) set('journal', zh ? hit.journal : hit.journal.replace(/^The\s+/, ''), '期刊');   // 中文文献不采用英文译名
    set('issue', hit.issue, '期号');
    if (out.type === 'en_article') { set('volume', hit.volume, '卷'); set('first', String(hit.page).split('-')[0], '首页'); }
    if (out.type === 'cn_article' && out.data.style === 'vq') set('volume', hit.volume, '卷');
  } else if (/book/.test(out.type)) set('publisher', hit.publisher, '出版社');
  out.notes = out.notes.filter(n => !/不完整|没有找到作者|类型为推测/.test(n));
  out.notes.push(filled.length ? `已联网核对（${hit.source}），补充了：${filled.join('、')}` : `已联网核对（${hit.source}），信息一致`);
  if (hit.doi) out.doi = hit.doi;
  out.checked = hit.source;
  const dd = out.data;
  out.conf = dd.title && dd.authors && dd.year && (dd.journal || dd.publisher || dd.school) && !out.unsure.length ? 'high' : out.conf === 'high' && out.unsure.length ? 'mid' : out.conf;
  return out;
}

root.CiteOnline = { lookup, verify, needsCheck, sim, detectId, byDOI, byISBN, isbnOK, hitToResult };
})(typeof globalThis !== 'undefined' ? globalThis : this);
