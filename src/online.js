/* ==========================================================
 * 联网核查：信息不完整时，用 DOI 或标题查询 Crossref / OpenAlex 公开书目数据补全
 * 只发送 DOI、标题和第一作者；结果须标题高度一致、语种一致才采用
 * ========================================================== */
(function (root) {
'use strict';
const U = root.CiteUtil, X = root.CiteParse;
const { clean, hasCJK } = U;

async function getJSON(url) {
  const D = root.desktop;
  if (D && D.request) {
    const r = await D.request({ url, method: 'GET', headers: { Accept: 'application/json' } });
    if (r.error || r.status !== 200) throw new Error(r.error || 'HTTP ' + r.status);
    return JSON.parse(r.text);
  }
  const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), 12000);
  try {
    const res = await fetch(url, { signal: ctl.signal, headers: { Accept: 'application/json' } });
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
  if (r.doi) return true;
  if (/article/.test(t)) return !d.authors || !d.journal || !d.year || (t === 'cn_article' && !d.issue && d.style !== 'vq');
  if (/book/.test(t)) return !d.authors || !d.publisher || !d.year;
  if (t === 'cn_thesis') return !d.authors || !d.school || !d.year;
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
  const set = (k, v, label) => { if (v && !clean(out.data[k])) { out.data[k] = String(v); filled.push(label); } };
  // 类型推测有误时，按书目数据纠正
  const guessed = (r.notes || []).some(n => /类型为推测/.test(n));
  if (hit.kind === 'journal-article' || hit.kind === 'article') { if (!/article/.test(out.type) || guessed) out.type = zh ? 'cn_article' : 'en_article'; }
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
  out.conf = dd.title && dd.authors && dd.year && (dd.journal || dd.publisher || dd.school) ? 'high' : out.conf;
  return out;
}

root.CiteOnline = { lookup, verify, needsCheck, sim };
})(typeof globalThis !== 'undefined' ? globalThis : this);
