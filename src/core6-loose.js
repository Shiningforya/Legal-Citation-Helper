/* ==========================================================
 * 核心模块（六）：自然语言拆解、文献元信息提取（规则版，离线）
 * ========================================================== */
(function (root) {
'use strict';
const U = root.CiteUtil, P = root.CitePeople, T = root.CiteTypes, X = root.CiteParse;
const { clean, hasCJK, yearOf } = U;

const CJK = '\\u4e00-\\u9fff';
const squeezeCJK = s => String(s || '').replace(/(?<=[一-鿿（）《》“”])[ \t　]+(?=[一-鿿（）《》“”])/g, '');
const JOURNAL_END = /(学报|法学|研究|评论|论坛|科学|杂志|法律|法治|学刊|论丛|学家|政法|法论|社会科学|月刊|丛刊|季刊|前沿|探索|理论|实践|视野|问题|世界|经济|文摘|学术|治理|行政|检察|审判|司法|人大|中国|天地|观察|报告|时代|大学学报|研究生)$/;
const PUBLISHER_RE = /([一-鿿]{2,24}?(?:出版社|书局|印书馆|书店|出版公司|出版有限公司|出版社有限公司|出版集团))/;
const CITY_RE = /(?:北京|上海|天津|重庆|广州|武汉|南京|杭州|长春|成都|西安|厦门|济南|长沙|郑州|沈阳|哈尔滨|台北|香港)\s*[:：]?\s*$/;
const FILLER = /写的|撰写的|所著的|著的|编的|主编的|出版的|发表的|发表在|发表于|刊登在|刊于|收录于|收入|一书|一文|这本书|这篇文章|这篇|那本书|文章|论文(?!集)|专著|著作|的书|的文章|出版|发表|翻译的|年版|版本/g;
const looksPerson = t => {
  t = clean(t).replace(/[：:]$/, '');
  if (!t) return false;
  if (/^[\[［【(（][^\]］】)）]{1,6}[\]］】)）]/.test(t)) return true;
  if (/·/.test(t) && t.length <= 20) return true;
  const parts = t.split(/[、,，和与及]/).filter(Boolean);
  return parts.length <= 6 && parts.every(p => /^[一-鿿]{2,4}$/.test(p) || /^[一-鿿]{1,3}某{1,2}$/.test(p));
};

/* ---------------- 自然语言拆解：中文 ---------------- */
function looseCN(raw) {
  let s = ' ' + clean(raw).replace(/[。]$/, '') + ' ';
  const d = {}; const notes = [];
  let kind = '';
  const take = (re, fn) => { const m = s.match(re); if (!m) return false; const r = fn(m); if (r === false) return false; s = s.slice(0, m.index) + ' ' + s.slice(m.index + m[0].length); return true; };

  take(/https?:\/\/[^\s，,；;。]+/, m => { d.url = m[0]; });
  take(/(\d{4}\s*[年\-\/.]\s*\d{1,2}\s*[月\-\/.]\s*\d{1,2}\s*日?)\s*(?:最后)?(?:访问|浏览|查阅)/, m => { d.access = m[1]; });
  take(/(?:微信)?公众号\s*[“"「]?([^”"」\s，,]{2,20}?)[”"」]?(?=[\s，,]|\d|发布|推送|$)/, m => { kind = 'wechat'; d.account = m[1]; });
  take(/(博士|硕士|学士)(?:学位)?论文/, m => { kind = 'thesis'; d.degree = m[1]; });
  if (kind === 'thesis') take(/([一-鿿]{2,16}?(?:大学|学院|研究院|研究所|党校))/, m => { d.school = m[1]; });
  // 报纸：日期 + 版面
  if (/报/.test(s) && /\d{4}\s*[年\-\/.]\s*\d{1,2}\s*[月\-\/.]\s*\d{1,2}/.test(s)) {
    take(/《?([一-鿿]{2,12}报)》?\s*(\d{4}\s*[年\-\/.]\s*\d{1,2}\s*[月\-\/.]\s*\d{1,2}\s*日?)/, m => { kind = 'news'; d.paper = m[1]; d.date = m[2]; });
    take(/第?\s*0*([A-Z]?\d{1,2})\s*版(?!本|次)/, m => { if (kind !== 'news') return false; d.edition = m[1]; });
  }
  // 期刊名录（CSSCI 法学、综合、高校学报）
  if (X.findJournal) {
    const jm = X.findJournal(s);
    if (jm && !(jm.raw.startsWith('《') === false && /《[^》]*$/.test(s.slice(0, jm.index)))) {
      d.journal = jm.name; kind = 'article'; s = s.slice(0, jm.index) + ' ' + s.slice(jm.end);
      if (jm.tw) d.style = 'vq';
    }
  }
  // 期刊：××年第×期 / 第×卷第×期
  take(/(?:《([^》]{2,30})》|([一-鿿（）()]{2,24}))?\s*(\d{4})\s*(?:年\s*)?(?:第\s*(\d{1,3})\s*卷\s*)?(?:第\s*|[(（]\s*)(\d{1,2})\s*(?:期|[)）])/, m => {
    kind = 'article'; d.year = m[3]; d.issue = m[5]; if (m[4]) d.volume = m[4];
    const j = m[1] || m[2];
    const sp = j && j.match(/^(.+?)(?:在|于|载于?|发表于|刊于)(.+)$/);
    if (d.journal) { if (j) { s = s.replace(m[0], ' ' + j.replace(/(?:在|于|载于?|发表于|刊于)$/, '') + ' '); return false; } }
    else if (sp && looksPerson(sp[1])) { d.authors = sp[1]; d.journal = sp[2]; }
    else if (j && (m[1] || JOURNAL_END.test(j) || /[《]/.test(j))) d.journal = j.replace(/^(?:在|载|于|发表于|刊于)/, '');
    else if (j) { s = s.replace(m[0], ' ' + j + ' '); return false; }   // 留给后续分词
  });
  take(/(\d{4})\s*年?\s*第\s*(\d{1,3})\s*卷\s*第\s*(\d{1,2})\s*期/, m => { kind = 'article'; d.year = m[1]; d.volume = m[2]; d.issue = m[3]; d.style = 'vq'; });
  // 出版社
  take(PUBLISHER_RE, m => { kind = kind || 'book'; d.publisher = m[1].replace(CITY_RE, ''); });
  s = s.replace(/(北京|上海|天津|重庆|广州|武汉|南京|杭州|长春|成都|西安)\s*[:：]\s*(?=\s)/g, ' ');
  take(/第\s*([\d一二三四五六七八九十]+)\s*版(?!面)|([\d一二三四五六七八九十]+)\s*版(?=\s|$)|(修订版|增订版|重排版)/, m => { if (kind === 'news') return false; d.edition = m[3] || '第' + (m[1] || m[2]) + '版'; });
  take(/译者\s*[:：]?\s*([^\s，,；;]{2,20})|([一-鿿·、]{2,15}?)\s*(?:翻译|译)(?=[\s，,；;]|$)/, m => { d.translators = m[1] || m[2]; });
  take(/第\s*(\d+(?:\s*[-—–~至]\s*\d+)?(?:\s*[、,，]\s*\d+(?:\s*[-—–~]\s*\d+)?)*)\s*页|(\d+(?:\s*[-—–~]\s*\d+)?)\s*页|[Pp]{1,2}\.?\s*(\d+(?:\s*[-—–~]\s*\d+)?)/, m => { d.page = m[1] || m[2] || m[3]; });
  if (kind !== 'article' && kind !== 'news') take(/(\d{4})\s*[年\-\/.]\s*(\d{1,2})\s*[月\-\/.]\s*(\d{1,2})\s*日?/, m => { d.date = m[1] + '-' + m[2] + '-' + m[3]; });
  if (kind !== 'article') take(/第\s*([\d一二三四五六七八九十]+)\s*(卷|辑)(?:\s*第\s*([\d一二三四五六七八九十]+)\s*辑)?/, m => { d.volume = m[0].replace(/\s+/g, ''); d.jikan = true; });
  if (!d.year && !d.date) take(/(1[5-9]\d{2}|20\d{2})\s*年?(?!\s*\d{1,2}\s*月)/, m => { d.year = m[1]; });
  if (!d.year && d.date && (kind === 'book' || kind === 'thesis')) { d.year = d.date.slice(0, 4); delete d.date; }
  // 书名号中的标题与来源
  const books = [];
  s = s.replace(/(载于?|在|发表于|刊于|收入|见)?\s*《([^《》]+(?:《[^《》]*》[^《》]*)?)》/g, (m, pre, inner) => { books.push({ pre: !!pre, t: inner }); return ' \u0007' + (books.length - 1) + ' '; });
  // 作者 + 著作方式（紧接在作者后的“主编”“著”等）
  s = s.replace(/([一-鿿·\[\]［］（）()、]{2,24}?)\s*(主编|编著|编译|编|著|口述|整理)(?=[\s，,：:]|\u0007|[一-鿿])/, (m, a, r) => {
    if (!looksPerson(a)) return m;
    d.authors = a; if (r !== '著') d.role = r; return ' ';
  });
  s = s.replace(FILLER, ' ').replace(/(?:^|\s)(?:在|载|于|由|是|的)(?=\s)/g, ' ');
  s = s.replace(/^\s*([\u4e00-\u9fff·、\[\]［］]{2,20}?)的(?=[\u4e00-\u9fff《\u0007])/, (m, a) => { if (!d.authors && looksPerson(a)) { d.authors = a; return ' '; } return m; });
  let toks = s.split(/[\s，,；;：:]+/).map(t => t.replace(/^[“"]|[”"]$/g, '').replace(/^(.{2,}?)(?:在|于|载于?)$/, '$1').trim()).filter(t => t && !/^[的了在于由]$/.test(t));
  // 把书名号片段放回
  const tokTitle = toks.map(t => (/^\u0007\d+$/.test(t) ? books[+t.slice(1)] : { t, plain: true }));
  const list = tokTitle.filter(x => x && x.t);
  // 作者
  if (!d.authors && list.length && list[0].plain && looksPerson(list[0].t) && list.length >= 2) d.authors = list.shift().t;
  // 标题与来源
  const take1 = () => (list.length ? list.shift().t : '');
  if (kind === 'article') {
    if (!d.title) d.title = take1();
    if (!d.journal) d.journal = take1();
  } else if (kind === 'news') { d.title = take1(); }
  else if (kind === 'wechat' || kind === 'thesis') { d.title = take1(); }
  else {
    d.title = take1();
    const nx = list[0];
    if (nx && nx.pre) { kind = 'chapter'; d.book = take1(); }
  }
  if (!d.authors && list.length && looksPerson(list[list.length - 1].t)) d.authors = list.pop().t;
  if (list.length) notes.push('以下内容未能归入字段：' + list.map(x => x.t).join('、'));
  if (!kind) kind = d.url ? 'web' : 'book';
  const type = { book: 'cn_book', article: 'cn_article', chapter: 'cn_chapter', news: 'cn_newspaper', wechat: 'cn_wechat', thesis: 'cn_thesis', web: 'cn_web' }[kind];
  if (!d.title) return null;
  if (type === 'cn_book' && !d.publisher) notes.push('没有找到出版社，请补充');
  if (type === 'cn_article' && !d.journal) notes.push('没有找到期刊名称，请补充');
  if (type === 'cn_book' && d.translators && !/[［\[]/.test(d.authors || '')) notes.push('译著的外籍作者请补充国籍，如“[美]富勒”');
  return { type, data: d, conf: 'mid', via: '自然语言识别', notes };
}

/* ---------------- 自然语言拆解：英文 ---------------- */
function looseEN(raw) {
  let s = ' ' + clean(raw) + ' ';
  const d = {}; let kind = '';
  const take = (re, fn) => { const m = s.match(re); if (!m) return false; fn(m); s = s.slice(0, m.index) + ' ' + s.slice(m.index + m[0].length); return true; };
  take(/https?:\/\/\S+/, m => { d.url = m[0].replace(/[.,;]$/, ''); kind = 'web'; });
  take(/\b(?:vol(?:ume)?\.?)\s*(\d+)/i, m => { d.volume = m[1]; kind = 'article'; });
  take(/\b(?:no\.?|issue)\s*(\d+)/i, m => { d.issue = m[1]; });
  take(/\b(?:pp?\.?|pages?|at)\s*(\d+(?:\s*[-–]\s*\d+)?)/i, m => { d.page = m[1].replace(/\s/g, ''); });
  take(/\b(\d+(?:st|nd|rd|th))\s+ed(?:ition|\.)?/i, m => { d.edition = m[1]; });
  take(/\b(1[5-9]\d{2}|20\d{2})\b/, m => { d.year = m[1]; });
  take(/\b([A-Z][\w&.' ]*?(?:University Press|Press|Publishing|Publishers|Books|Verlag|Macmillan|Routledge|Springer|Wiley|Kluwer|Brill|Hart|Elgar))\b/, m => { d.publisher = m[1].trim(); kind = kind || 'book'; });
  take(/\b((?:[A-Z][\w&.']*\s)*?(?:Law Review|Law Journal|L\.\s?J\.|L\.\s?Rev\.|Journal(?: of(?: [A-Z][\w&']*)+)?|Review|Quarterly))\b/, m => { d.journal = m[1].trim(); kind = 'article'; });
  let by = '';
  s = s.replace(/\bby\s+([A-Z][\w.'\- ]+?(?:\s*(?:&|and)\s*[A-Z][\w.'\- ]+?)*)(?=,|;|$|\s{2})/, (m, a) => { by = a; return ' '; });
  const toks = s.split(/\s*[,;]\s*|\s{2,}/).map(t => t.replace(/^[“"']|[”"']$/g, '').trim()).filter(t => t && !/^(in|published|by|the)$/i.test(t));
  const isName = t => /^([A-Z][a-zà-ÿ'\-]+\.?|[A-Z]\.)(\s+([A-Z][a-zà-ÿ'\-]+|[A-Z]\.|van|von|de)){1,3}(\s*(&|and)\s*.+)?$/.test(t) && t.split(/\s+/).length <= 8;
  if (by) d.authors = by;
  else if (toks.length >= 2 && isName(toks[0])) d.authors = toks.shift();
  d.title = toks.shift() || '';
  if (!d.authors && toks.length && isName(toks[toks.length - 1])) d.authors = toks.pop();
  if (!d.title) return null;
  if (kind === 'article') { d.first = d.page || ''; delete d.page; }
  const type = { article: 'en_article', web: 'en_web', book: 'en_book' }[kind || 'book'];
  return { type, data: d, conf: 'mid', via: '自然语言识别', notes: toks.length ? ['以下内容未能归入字段：' + toks.join('、')] : [] };
}

/** 自然语言 / 任意文本 → 字段。先尝试严格识别，再做宽松拆解 */
const SHORT_CITE = /^(?:参见|又见|另见|见)?\s*(?:同上|同前|前引|前注|上引|Ibid\b|Id\.|supra\b)|,\s*supra note\b|\bop\. cit\.|,\s*cit\.,|\(Fn\.\s*\d+\)|前掲注|^См\. прим/i;
function parseLoose(text) {
  const raw = String(text || '').trim();
  if (!raw) return null;
  if (SHORT_CITE.test(X.stripNumber(raw).body)) return null;   // 同上、同前注等：须与前面的脚注一起处理
  const strict = X.parseAny(raw);
  if (strict && strict.conf === 'high') return strict;
  let loose = null;
  try { const s = X.dropDoi(raw); loose = hasCJK(s) ? looseCN(s) : looseEN(s); } catch (e) { loose = null; }
  // 规则识别结果不比自然语言拆解差时（如 Bluebook 图书缺出版社而置信度为中），仍用规则识别结果
  const score = r => (r && r.data ? Object.values(r.data).filter(v => String(v || '').trim()).length + (r.data.title && (r.data.authors || r.data.editors) ? 2 : 0) : -1);
  if (strict && strict.conf !== 'low' && score(strict) >= score(loose)) return strict;
  if (loose) { loose.notes = ['按自然语言推测，请核对各字段'].concat(loose.notes || []); return loose; }
  return strict;
}

/* ---------------- 文献本身 → 元信息 ---------------- */
const JUNK_TITLE = /^(microsoft word|untitled|无标题|document|文档|title|pdf|未命名)/i;
function fromFileName(name) {
  const base = String(name || '').replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[（(]\d+[)）]$/, '').trim();
  const parts = base.split(/_+/);
  if (parts.length >= 2 && hasCJK(parts[0])) {
    const au = parts[parts.length - 1];
    if (looksPerson(au.replace(/[;；]/g, '、'))) return { title: parts.slice(0, -1).join('_'), authors: au.replace(/[;；,，]/g, '、') };
  }
  return { title: '' };
}
function htmlMetaToData(m) {
  if (!m) return null;
  const g = k => (m[k] || [])[0] || '';
  const all = k => m[k] || [];
  const title = g('citation_title') || g('dc.title') || g('og:title');
  if (!title) return null;
  const authors = all('citation_author').length ? all('citation_author') : all('dc.creator').length ? all('dc.creator') : [g('author')].filter(Boolean);
  const zh = hasCJK(title);
  const d = { title, authors: authors.join(zh ? '、' : '; ') };
  const journal = g('citation_journal_title');
  const date = g('citation_publication_date') || g('citation_date') || g('dc.date') || g('article:published_time');
  if (journal) {
    if (zh) return { type: 'cn_article', data: Object.assign(d, { journal, year: yearOf(date), issue: g('citation_issue') }) };
    return { type: 'en_article', data: Object.assign(d, { journal, year: yearOf(date), volume: g('citation_volume'), issue: g('citation_issue'), first: g('citation_firstpage') }) };
  }
  if (g('citation_dissertation_institution')) return { type: zh ? 'cn_thesis' : 'en_book', data: Object.assign(d, { school: g('citation_dissertation_institution'), publisher: g('citation_dissertation_institution'), year: yearOf(date) }) };
  if (g('citation_publisher') && !g('og:url')) return { type: zh ? 'cn_book' : 'en_book', data: Object.assign(d, { publisher: g('citation_publisher'), year: yearOf(date) }) };
  const url = g('og:url') || g('citation_public_url') || m.__url || '';
  const site = g('og:site_name') || (url ? X.guessSite(url) : '');
  if (/mp\.weixin\.qq\.com/.test(url) || m.__wechat) return { type: 'cn_wechat', data: Object.assign(d, { account: m.__wechat || site, date: m.__date || date, url: '' }) };
  return { type: zh ? 'cn_web' : 'en_web', data: Object.assign(d, { site, date: date ? date.slice(0, 10) : '', url }) };
}
/**
 * doc: { name, text, lines:[{str,size}] (首页), info:{Title,Author,Subject}, htmlMeta, structured }
 * 返回 { type, data, conf, via, notes }
 */
function metaFromDoc(doc) {
  const notes = [];
  if (doc.structured && doc.structured.length) return Object.assign({}, doc.structured[0], { via: doc.structured[0].via + ' 题录' });
  const hm = htmlMetaToData(doc.htmlMeta);
  if (hm) return Object.assign(hm, { conf: 'high', via: '网页元数据', notes: ['根据网页内嵌的元数据识别'] });
  const text = squeezeCJK(String(doc.text || '').slice(0, 12000)).replace(/[ \t]+/g, ' ');
  const head = text.slice(0, 5000);
  const fn = fromFileName(doc.name);
  const d = {};
  let type = '';
  // 标题：文件名 > 首页最大字号 > 元数据 > 首段
  let title = fn.title;
  if (!title && doc.lines && doc.lines.length) {
    const ls = doc.lines.filter(l => clean(l.str).length >= 4 && !/^(摘\s*要|abstract|关键词|keywords|目\s*录|contents|中图分类号|文献标识码|doi)/i.test(clean(l.str)) && !/(\d{4}\s*年\s*第\s*\d+\s*期|vol\.|no\.|issn|cn\s*\d)/i.test(l.str));
    const max = Math.max(...ls.map(l => l.size));
    const big = ls.filter(l => l.size >= max - 0.5);
    if (big.length && big.length <= 4) title = squeezeCJK(big.map(l => clean(l.str)).join(hasCJK(big[0].str) ? '' : ' '));
  }
  if (!title && doc.info && doc.info.Title && !JUNK_TITLE.test(doc.info.Title)) title = clean(doc.info.Title);
  if (!title) { const first = head.split(/\n+/).map(clean).find(l => l.length >= 4 && l.length <= 80); if (first) { title = first; notes.push('标题取自正文首行，可能不准确'); } }
  title = clean(title).replace(/[*＊]+$/, '').replace(/\s*\d+$/, '');
  d.title = title;
  // 作者
  let authors = '';
  if (doc.lines && title) {
    const idx = doc.lines.findIndex(l => title.includes(squeezeCJK(clean(l.str)).slice(0, 6)));
    for (const l of doc.lines.slice(idx + 1, idx + 5)) {
      const t = clean(l.str).replace(/[\d*＊①②③④⑤,，]+(?=\s|$)/g, ' ').replace(/[*＊]/g, '').trim();
      const cand = [];
      for (const tok of t.split(/\s+|、|，|,/).filter(Boolean)) {
        if (tok.length === 1 && cand.length && cand[cand.length - 1].length < 3 && /^[\u4e00-\u9fff]$/.test(tok) && cand.single) cand[cand.length - 1] += tok;
        else { cand.push(tok); cand.single = tok.length === 1; }
      }
      if (cand.length && cand.length <= 6 && cand.every(c => /^[一-鿿·]{2,10}$/.test(c))) { authors = cand.join('、'); break; }
      if (!hasCJK(t) && /^([A-Z][a-z\-]*\.?\s?){2,4}(,?\s*(and|&)?\s*([A-Z][a-z\-]*\.?\s?){2,4})*$/.test(t)) { authors = t; break; }
    }
  }
  if (!authors && doc.info && doc.info.Author && !/^(admin|user|lenovo|microsoft|dell|hp|asus|apple|cnki|作者)/i.test(doc.info.Author)) { authors = clean(doc.info.Author).replace(/[;；,，]\s*/g, hasCJK(doc.info.Author) ? '、' : '; '); notes.push('作者取自文件属性，请核对'); }
  if (fn.authors && !(authors && authors.split('、').includes(fn.authors.split('、')[0]))) authors = fn.authors;
  if (authors) d.authors = authors;
  // 期刊信息
  let m;
  const jRe = /(?:《([^》]{2,30})》|([一-鿿（）]{2,24}))[ \t]*(\d{4})\s*年\s*第\s*(\d{1,2})\s*期/;
  for (const line of head.split(/\n/)) {
    if ((m = line.match(jRe))) {
      const j = m[1] || m[2];
      const cj = X.canonJournal ? X.canonJournal(j) : { known: false, name: j };
      if (j && (m[1] || cj.known || JOURNAL_END.test(j))) { type = 'cn_article'; Object.assign(d, { journal: cj.name, year: m[3], issue: m[4] }); break; }
    }
  }
  if (!type && (m = head.match(/([一-鿿（）]{2,24}?(?:学报|法学|研究|评论|论坛|科学|法律|法治|学刊|论丛|学家|政法|法论))\s*第\s*(\d+)\s*卷\s*第\s*(\d+)\s*期/))) {
    type = 'cn_article'; Object.assign(d, { journal: m[1], volume: m[2], issue: m[3], style: 'vq' });
    const y = head.match(/(\d{4})\s*年\s*\d{1,2}\s*月/); if (y) d.year = y[1];
  }
  if (!type && hasCJK(title) && (m = head.match(/(\d{4})\s*年\s*第\s*(\d{1,2})\s*期/))) { type = 'cn_article'; Object.assign(d, { year: m[1], issue: m[2] }); notes.push('找到了年份和期号，但没有找到期刊名称'); }
  if (!type && (m = head.match(/(博士|硕士)学位论文/))) {
    type = 'cn_thesis'; d.degree = m[1];
    const sc = head.match(/([一-鿿]{2,16}?(?:大学|学院|研究院|研究所|党校))/); if (sc) d.school = sc[1];
    const y = head.match(/(\d{4})\s*年\s*\d{1,2}\s*月/); if (y) d.year = y[1];
  }
  if (!type && /ISBN/i.test(text) && (m = text.match(PUBLISHER_RE))) {
    type = hasCJK(title) ? 'cn_book' : 'en_book'; d.publisher = m[1].replace(CITY_RE, '');
    const y = text.slice(Math.max(0, m.index - 300), m.index + 300).match(/(\d{4})\s*年/); if (y) d.year = y[1];
  }
  if (!type && !hasCJK(title)) {
    if ((m = head.match(/(\d+)\s+([A-Z][\w.&' ]+?)\s+(\d+)\s*\((\d{4})\)/))) { type = 'en_article'; Object.assign(d, { volume: m[1], journal: m[2], first: m[3], year: m[4] }); }
    else if ((m = head.match(/([A-Z][\w&' ]+?(?:Review|Journal|Quarterly))[,.]?\s*Vol(?:ume)?\.?\s*(\d+)(?:[,.]?\s*(?:No|Issue)\.?\s*(\d+))?/i))) {
      type = 'en_article'; Object.assign(d, { journal: m[1], volume: m[2], issue: m[3] || '' });
      const y = head.match(/\b(19\d{2}|20\d{2})\b/); if (y) d.year = y[1];
    }
  }
  const doi = head.match(/\b(10\.\d{4,9}\/[^\s"<>，。]+)/);
  if (doi) notes.push('找到 DOI：' + doi[1].replace(/[.,;]$/, ''));
  if (!type) { type = hasCJK(title) ? 'cn_article' : 'en_article'; notes.push('没有找到出处信息（期刊、出版社等），类型为推测'); }
  if (!d.title) return null;
  if (type === 'cn_article' && (!d.journal || !d.year)) notes.push('期刊名称或年份不完整，请补充');
  return { type, data: d, conf: 'mid', via: fn.title ? '文件名 + 正文' : '文献正文', notes };
}

/* ---------------- AI 提示词与结果校验 ---------------- */
function typeCatalog() {
  return T.ORDER.map(id => {
    const t = T.TYPES[id];
    const fs = t.fields.filter(f => !['lead', 'note', 'transfer', 'transferSep', 'intro'].includes(f.k))
      .map(f => f.k + (f.kind === 'check' ? '[true/false]' : f.kind === 'select' ? '[' + f.opts.map(o => (Array.isArray(o) ? o[0] : o)).filter(Boolean).join('|') + ']' : '') + '=' + f.l.replace(/[（(].*?[)）]/g, ''));
    return `- ${id}｜${t.label}｜${fs.join('；')}`;
  }).join('\n');
}
const AI_SYSTEM = () => `你是法学文献著录助手。任务：从用户给出的文字（可能是自然语言描述、一条其他格式的引注，或一篇文献首页的文字）中识别文献类型，并把信息拆解到字段里。格式化由程序按《法学引注手册》完成，你只负责准确拆解字段。

规则：
1. 只填写材料中明确出现或能直接推定的信息，不要编造；拿不准的字段留空，并在 notes 里说明。
2. 字段值写原始信息，不要加书名号、引号，不要加“第”“页”“年”等格式字（期刊的期号、卷号以及页码只写数字；年份写四位数字；日期写成 YYYY-MM-DD）。例外：中文图书、文集、集刊的 volume 照原文连同单位写，如“第1辑”“第3卷第2辑”“上册”，不要把“辑”“册”“集”改成“卷”；集刊等连续出版物 jikan 填 true。页码中“+206”一类的转页不要填入，在 notes 里说明。
3. 作者多人时用顿号（中文）或分号（外文）分隔；外籍作者的中文译名如能确定国籍，写成“[美]富勒”的形式；外文人名按“名 姓”的自然顺序。
4. 原创作品的“著”不写入 role；“主编”“编”“编著”等写入 role。
5. 材料是一篇文献的首页时，page 字段留空（不要填文章起止页）；材料是一条引注或描述、写明了页码的，照填。
6. 法律文件填写 name；司法案例填写 caseName、court、caseNo、docType。
7. type 必须从下列类型 id 中选择一个；fields 只能使用该类型列出的字段名，另有两个各类型通用的字段：intro（引注之前的说明文字）、note（引注之后的说明文字）。材料是一条脚注、引注前后有说明或评论时，把这些文字逐字照抄进 intro、note，不得改写或省略；没有则不填，引注本身的信息不要写进去。
8. 材料是一条引注时，其中的作者、题名、出处、年份、卷期、页码等信息都要写入对应字段，不要遗漏。

可用类型与字段（格式：id｜名称｜字段名=含义）：
${typeCatalog()}

只输出一个 JSON 对象，结构为：{"type": "类型id", "fields": [{"key": "字段名", "value": "值"}], "notes": ["需要用户核对的事项"]}`;
const AI_SCHEMA = () => {
  const keys = [...new Set(T.ORDER.flatMap(id => T.TYPES[id].fields.map(f => f.k)))];
  return {
    type: 'object', additionalProperties: false, required: ['type', 'fields', 'notes'],
    properties: {
      type: { type: 'string', enum: T.ORDER.slice() },
      fields: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['key', 'value'], properties: { key: { type: 'string', enum: keys }, value: { type: 'string' } } } },
      notes: { type: 'array', items: { type: 'string' } },
    },
  };
};
function extractJSON(text) {
  const s = String(text || '').replace(/^```(?:json)?\s*|\s*```$/g, '');
  const a = s.indexOf('{'), b = s.lastIndexOf('}');
  if (a < 0 || b < a) throw new Error('AI 返回的内容不是 JSON');
  return JSON.parse(s.slice(a, b + 1));
}
/** AI 的结果与原文核对：卷、辑、期的单位照原文；说明文字必须逐字出自原文 */
function checkAI(r, raw) {
  const src = String(raw || '').normalize('NFKC'), d = r.data, norm = x => String(x || '').normalize('NFKC').replace(/[\s\p{P}\p{S}]/gu, '');
  const unitOf = (n, units) => { const re = new RegExp('第\\s*([\\d一二三四五六七八九十百]+)\\s*(' + units + ')', 'g'); let m; while ((m = re.exec(src))) if ((/^\d+$/.test(m[1]) ? +m[1] : U.cnToInt(m[1])) === +n) return m[2]; return ''; };
  if (/^cn_(book|chapter)$/.test(r.type) && d.volume) {
    const V = '卷|分册|辑|册|编|集|部|輯|冊', m = d.volume.match(/^(?:第\s*)?([\d一二三四五六七八九十百]+)\s*(卷)?$/);
    if (m) { const n = /^\d+$/.test(m[1]) ? +m[1] : U.cnToInt(m[1]), un = unitOf(n, V); const sub = new RegExp('第\\s*' + n + '\\s*卷\\s*第\\s*(\\d+)\\s*(辑|册|分册)').exec(src); if (sub) d.volume = '第' + n + '卷第' + sub[1] + sub[2]; else if (un && un !== '卷' && !(m[2] && unitOf(n, '卷'))) d.volume = '第' + n + un; }
  }
  if (r.type === 'cn_article' && /^\d+$/.test(d.issue || '') && !unitOf(d.issue, '期')) { const un = unitOf(d.issue, '辑|号'); if (un === '辑') d.issue = '第' + d.issue + '辑'; }
  for (const k of ['intro', 'note']) if (d[k]) { if (norm(src).includes(norm(d[k]))) d[k] = X.tidyText(d[k]); else delete d[k]; }
  return r;
}
const FREE_TEXT = /^(?:帮我|请|我想|我要|引用一下)/;
/** 原文中没有写入任何字段的内容：{ cover: 保留的比例, nums: 漏掉的数字 } */
/** 去掉序号、附注、DOI、网址、访问日期之后的文字 */
function bareText(raw) {
  let s = X.stripRemarks(X.stripNumber(String(raw || '')).body).s;
  s = s.replace(/[,，]?\s*\d{4}\s*[年\-\/.]\s*\d{1,2}\s*[月\-\/.]\s*\d{1,2}\s*日?\s*(?:最后)?(?:访问|浏览|查阅|检索)/g, ' ').replace(/(?:最后)?访问(?:日期|时间)?[:：]?\s*\d{4}\s*[年\-\/.]\s*\d{1,2}\s*[月\-\/.]\s*\d{1,2}\s*日?/g, ' ');
  s = X.dropDoi(s).replace(/https?:\/\/[^\s，。；、）)》”]+/g, ' ').replace(/[\[［]\s*(?:\d{4}-\d{1,2}-\d{1,2}|[A-Z]{1,2}(?:\/[A-Z]{2})?)\s*[\]］]/g, ' ').replace(/ISBN[\d\s:：-]+/gi, ' ').replace(/(\d)\s*[+＋]\s*\d+(?:\s*[-–]\s*\d+)?/g, '$1');
  return s;
}
function lostIn(raw, type, data, notes) {
  const s = bareText(raw);
  let out = ''; try { out = U.toPlain(T.formatCitation(type, data, T.DEFAULT_OPTS).text); } catch (e) { /* 只看字段 */ }
  const hay = (notes || []).join(' ') + ' ' + out + ' ' + Object.values(data || {}).filter(v => typeof v === 'string').join(' '), ns = t => (t.normalize('NFKC').match(/\d+/g) || []).map(Number), have = new Set(ns(hay));
  // 整段没有写进去的文字（连续 5 个以上汉字，多为说明文字）
  const nz = t => t.normalize('NFKC').replace(/[\s\p{P}\p{S}]/gu, ''), A = nz(s), B = nz(hay), frags = [];
  for (let i = 0; i + 1 < A.length;) { if (B.includes(A.slice(i, i + 2))) { i++; continue; } let j = i; while (j + 1 < A.length && !B.includes(A.slice(j, j + 2))) j++; const f = A.slice(i + (i ? 1 : 0), j + (j + 1 >= A.length ? 1 : 0)); if ((f.match(/[一-鿿]/g) || []).length >= 5 && !/访问|\d{4}年\d+月|^[\d年月日载于見见参阅详]+$|通讯作者|学位论文/.test(f)) frags.push(f); i = j + 1; }
  return { cover: X.coverage(s, hay), frags, nums: [...new Set(ns(s))].filter(n => !have.has(n) && !(n < 1000 && [...have].some(h => String(h).endsWith(String(n)) && h > 99))) };
}
function normalizeAI(obj) {
  if (!obj || !T.TYPES[obj.type]) throw new Error('AI 返回了未知的文献类型：' + (obj && obj.type));
  const t = T.TYPES[obj.type];
  const allowed = new Map(t.fields.map(f => [f.k, f]));
  const d = {};
  let pairs = obj.fields;
  if (pairs && !Array.isArray(pairs)) pairs = Object.entries(pairs).map(([key, value]) => ({ key, value }));
  for (const p of pairs || []) {
    const f = allowed.get(p.key); if (!f) continue;
    let v = p.value;
    if (f.kind === 'check') v = v === true || /^(true|是|yes|1)$/i.test(String(v));
    else v = clean(v == null ? '' : String(v));
    if (v === '' || v === false) continue;
    if (f.kind === 'select' && !f.opts.some(o => (Array.isArray(o) ? o[0] : o) === v)) continue;
    d[p.key] = v;
  }
  const pageNotes = [];
  for (const k of ['page', 'pin', 'first']) if (d[k]) { const pp = U.splitPlusPages(d[k]); if (pp.extra) { d[k] = pp.page; pageNotes.push(U.plusNote(pp.extra)); } }
  if (/^\s*(doi\b|10\.\d{4,9}\/)/i.test(d.title || '')) delete d.title;   // DOI 不是标题
  return { type: obj.type, data: d, conf: 'high', via: 'AI 处理', notes: pageNotes.concat((obj.notes || []).map(String).filter(Boolean)) };
}

Object.assign(X, { SHORT_CITE, parseLoose, looseCN, looseEN, metaFromDoc, fromFileName, htmlMetaToData, squeezeCJK, AI_SYSTEM, AI_SCHEMA, extractJSON, normalizeAI, checkAI, lostIn, bareText, FREE_TEXT, typeCatalog });
})(typeof globalThis !== 'undefined' ? globalThis : this);
