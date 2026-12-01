/* ==========================================================
 * 核心模块（六·补）：文献文件元信息提取（规则版，离线）
 * 按可靠程度依次尝试：
 *   1. 文中自带的引用格式（知网“引用格式/引用本文”、HeinOnline “Citation:” 等）
 *   2. 标注字段：网络首发封面、文章编号、作者简介、DOI
 *   3. 图书在版编目（CIP）数据；学位论文封面
 *   4. 版面分析：首页大字号标题块、标题下方的作者行、页眉页脚中的期刊名与年期
 * ========================================================== */
(function (root) {
'use strict';
const U = root.CiteUtil, P = root.CitePeople, X = root.CiteParse;
const { clean, hasCJK, yearOf, cnToInt } = U;
const squeeze = s => String(s || '').replace(/(?<=[一-鿿（）《》“”：])[ \t　]+(?=[一-鿿（）《》“”：])/g, '');
const PUBLISHER_RE = /([一-鿿]{2,24}?(?:出版社|书局|印书馆|书店|出版公司|出版有限公司|出版社有限公司|出版集团))/;
const HEADERISH = /(citation\s*:|cite as|provided by|第\s*\d+\s*卷|第\s*\d+\s*期|\d{4}\s*年\s*第|vol\.|no\.|issn|cn\s*\d{2}-|doi|网络首发|©|copyright|http|www\.|收稿日期|文章编号|中图分类号|文献标识码|^\s*\d{1,4}\s*$|^[-—\s]*\d+[-—\s]*$|学\s*报$|journal of|review$)/i;
const LABEL_STOP = /(摘\s*要|关键词|关\s*键\s*词|abstract|key\s*words|中图分类号|文献标识码|文章编号|收稿日期|基金项目|作者简介|网络首发|DOI|引言|一、|Ⅰ\.)/i;

function notJunkTitle(t) {
  t = clean(t);
  return t.length >= 4 && t.length <= 120 && !/^(microsoft word|untitled|无标题|document|文档|pdf|未命名|\d+$)/i.test(t) && !/\.(docx?|pdf|caj)$/i.test(t);
}
/** 作者行：去掉上标、星号等，拆成人名 */
function namesFromLine(str) {
  let t = clean(str).replace(/[*＊†‡§¶#]/g, ' ').replace(/[①-⑳⑴-⒇]/g, ' ')
    .replace(/(?<=[一-鿿])\s*[\d,，\-a-e]+(?=\s|$|[、，,])/g, ' ').replace(/\(\s*[\d,]+\s*\)|（\s*[\d,]+\s*）/g, ' ');
  if (/大学|学院|研究|摘要|。|：|:|法院|检察院|委员会|出版社|\d{4}/.test(t)) return null;
  if (hasCJK(t)) {
    const toks = [];
    const raw = t.split(/[\s、，,；;]+/).filter(Boolean);
    if (raw.length > 1 && raw.every(x => x.length === 1)) {   // 逐字间隔：“王 利 明”为一人，“张 三 李 四”为两人
      if (raw.length <= 3) toks.push(raw.join(''));
      else if (raw.length === 4) toks.push(raw.slice(0, 2).join(''), raw.slice(2).join(''));
      else return null;
    } else toks.push(...raw);
    if (toks.length && toks.length <= 8 && toks.every(x => /^[一-鿿]{2,4}$/.test(x) || /^[一-鿿]+·[一-鿿·]+$/.test(x))) return toks.join('、');
    return null;
  }
  t = t.replace(/\s+/g, ' ').trim();
  if (/^([A-Z][a-zà-ÿ'\-]*\.?\s?){2,4}((,|;|and|&)\s*([A-Z][a-zà-ÿ'\-]*\.?\s?){2,4})*$/.test(t) && t.split(/\s+/).length <= 16) return t.replace(/\s*;\s*/g, '; ');
  return null;
}

/* ---------- 1. 文中自带的引用格式 ---------- */
function embeddedCitation(text) {
  const m = text.match(/(?:本文引用格式|引用格式|引用本文|引文格式|Citation|Cite as|Recommended Citation)\s*[:：]\s*([\s\S]{8,500})/i);
  if (!m) return null;
  let body = m[1];
  const stop = body.search(/\n\s*(?:摘\s*要|关键词|网络首发|收稿|DOI|Abstract|Key ?words|Provided by|Source|Downloaded|Content downloaded|Your use|Copyright|\f)|\f/i);
  if (stop > 0) body = body.slice(0, stop);
  // 逐行累积，到引注结束（以 . ) ] 结尾）为止，最多 4 行
  const ls = body.split(/\n/); let acc = '';
  for (const l of ls.slice(0, 4)) { acc += (acc && !hasCJK(acc) ? ' ' : '') + l.trim(); if (/[.)\]。]$/.test(acc.trim())) break; }
  body = acc.replace(/\s{2,}/g, ' ').trim();
  const cut = body.search(/(?<=\]\.|\.\s|\)\.)(?=\s*(?:网络首发|发布|https?:|$))/);
  if (cut > 0) body = body.slice(0, cut).trim();
  const r = X.parseAny(body);
  if (r && r.conf !== 'low' && (r.data.title || r.data.caseName)) return Object.assign(r, { via: '文中引用格式', notes: ['根据文件中自带的引用格式识别'].concat(r.notes || []) });
  return null;
}

/* ---------- 2. 标注字段 ---------- */
function labelledFields(text) {
  const f = {};
  let m;
  // 文章编号：ISSN(年)期-起始页-页数，如 1002-896X(2022)02-0003-20
  if ((m = text.match(/文章编号\s*[:：]?\s*\d{4}-\d{3}[\dXx]\s*[（(]\s*(\d{4})\s*[)）]\s*0*(\d{1,2})\s*[-－]\s*0*(\d{1,4})\s*[-－]\s*\d{1,3}/))) { f.year = m[1]; f.issue = m[2]; f.firstPage = m[3]; }
  if ((m = text.match(/\b(10\.\d{4,9}\/[^\s"<>，。；]+)/))) f.doi = m[1].replace(/[.,;)\]]+$/, '');
  // 知网网络首发封面
  if ((m = text.match(/题\s*目\s*[:：]\s*(.{4,120}?)\s*\n/))) f.title = m[1];
  if ((m = text.match(/(?:^|\n)\s*作\s*者\s*[:：]\s*(.{2,60}?)\s*\n/))) f.authors = m[1].replace(/\s*[,，;；]\s*/g, '、');
  if ((m = text.match(/网络首发时间\s*[:：]\s*(\d{4})/))) f.onlineYear = m[1];
  // 作者简介：张三（1980—），男，……；李四，……
  if (!f.authors && (m = text.match(/作者简介\s*[:：]\s*([\s\S]{2,300}?)(?:\n\n|\f|$)/))) {
    const names = m[1].split(/[；;]/).map(x => (x.match(/^\s*([一-鿿·]{2,10})\s*[（(，,]/) || [])[1]).filter(Boolean);
    if (names.length) f.authors = names.join('、');
  }
  return f;
}

/* ---------- 3. CIP 与学位论文封面 ---------- */
function fromCIP(text) {
  const i = text.search(/图书在版编目\s*[（(]\s*CIP\s*[)）]\s*数据/i);
  if (i < 0) return null;
  const seg = squeeze(text.slice(i, i + 800)).replace(/\n/g, ' ');
  const m = seg.match(/数据\s*(.+?)\s*[/／]\s*(.+?)\s*[.．。]\s*[—\-－]{1,2}\s*(?:(.{1,12}?版)\s*[.．。]\s*[—\-－]{1,2}\s*)?(?:([一-鿿]{2,8})\s*[:：]\s*)?([^,，]+?)\s*[,，]\s*((?:19|20)\d{2})/);
  if (!m) return null;
  let au = m[2], translators = '', role = '';
  const parts = au.split(/\s*[;；]\s*/);
  au = parts[0]; const tr = parts.find(x => /译$/.test(x)); if (tr) translators = tr.replace(/\s*译$/, '');
  au = au.replace(/\s*[(（][A-Za-z ,.\-']+[)）]/g, '');   // 去掉外文原名
  const rm = au.match(/(主编|编著|编|著|撰)$/); if (rm) { role = rm[1] === '著' || rm[1] === '撰' ? '' : rm[1]; au = au.slice(0, -rm[1].length); }
  const d = { title: m[1].replace(/\s*[:：]\s*/, '：'), authors: au.replace(/\s*[,，]\s*/g, '、'), role, translators, publisher: m[5].trim(), year: m[6] };
  if (m[3] && !/^1版|^第1版/.test(m[3])) d.edition = m[3];
  return { type: hasCJK(d.title) ? 'cn_book' : 'en_book', data: d, conf: 'high', via: '图书在版编目（CIP）数据', notes: [] };
}
function fromThesis(text) {
  const head = squeeze(text.slice(0, 4000));
  const deg = head.match(/(博士|硕士)\s*学位\s*论文|(Doctoral|Master'?s?)\s+(?:Dissertation|Thesis)/i);
  if (!deg) return null;
  const d = { degree: deg[1] || (/doctor/i.test(deg[2]) ? '博士' : '硕士') };
  let m;
  if ((m = head.match(/(?:论文题目|中文题目|题\s*目)\s*[:：]?\s*(.{4,80}?)\s*\n/))) d.title = m[1];
  if ((m = head.match(/(?:作者姓名|研究生姓名|研\s*究\s*生|申\s*请\s*人|作\s*者)\s*[:：]?\s*([一-鿿·]{2,10})\s*\n/))) d.authors = m[1];
  if ((m = head.match(/(?:培养单位|学位授予单位)\s*[:：]?\s*([一-鿿]{2,20}?(?:大学|学院|研究院|研究所|党校))/)) || (m = head.match(/([一-鿿]{2,16}(?:大学|学院|研究院|研究所))/))) d.school = m[1];
  if ((m = head.match(/(?:答辩日期|提交日期|论文提交日期|授予学位日期)\s*[:：]?\s*(\d{4})/))) d.year = m[1];
  else if ((m = head.match(/([〇○零一二三四五六七八九]{4})\s*年/))) d.year = String(cnToInt(m[1]));
  else if ((m = head.match(/((?:19|20)\d{2})\s*年\s*\d{1,2}\s*月/))) d.year = m[1];
  return { type: 'cn_thesis', data: d, conf: d.title && d.school && d.year ? 'high' : 'mid', via: '学位论文封面', notes: [] };
}

/* ---------- 4. 版面分析 ---------- */
function layoutTitle(lines) {
  const cand = lines.filter(l => (l.ry == null || l.ry < 0.6) && clean(l.str).length >= 2 && !HEADERISH.test(l.str) && !LABEL_STOP.test(l.str.slice(0, 6)));
  if (!cand.length) return null;
  const max = Math.max(...cand.map(l => l.size));
  const body = cand.map(l => l.size).sort((a, b) => a - b)[Math.floor(cand.length / 2)];
  if (max < body * 1.15 && cand.length > 3) return null;   // 没有明显的大字号标题
  const start = lines.indexOf(cand.find(l => l.size >= max - 0.6));
  let i = start, parts = [];
  while (i < lines.length && lines[i].size >= max - 1.2 && parts.length < 4) { parts.push(clean(lines[i].str)); i++; }
  if (i < lines.length && /^[—–-]{1,2}|^[：:]/.test(clean(lines[i].str)) && lines[i].size >= max * 0.7) { parts.push(clean(lines[i].str)); i++; }   // 副标题
  const zh = hasCJK(parts.join(''));
  const title = squeeze(parts.join(zh ? '' : ' ')).replace(/[*＊①-⑳]+$/, '').replace(/\s*\d+$/, '').replace(/^[—–-]+/, '').trim();
  return { title, after: i };
}
function journalInfo(pageLines, text) {
  const out = {};
  // 页眉页脚：前两页的顶部与底部各 5 行
  const edge = [];
  pageLines.slice(0, 2).forEach(ls => { edge.push(...ls.slice(0, 5), ...ls.slice(-5)); });
  const edgeText = edge.map(l => squeeze(l.str)).join('\n');
  const pool = edgeText + '\n' + squeeze(text.slice(0, 3000));
  for (const src of [edgeText, pool]) {
    if (out.journal) break;
    let off = 0, jm;
    while (!out.journal && (jm = X.findJournal && X.findJournal(src, off))) {
      out.journal = jm.name; out.tw = jm.tw; off = jm.end;
    }
  }
  let m;
  if ((m = pool.match(/(\d{4})\s*年\s*第\s*(\d{1,3})\s*期/))) { out.year = m[1]; out.issue = m[2]; }
  else if ((m = pool.match(/((?:19|20)\d{2})\s*[,，]\s*(?:Vol\.?\s*)?(\d{1,3})\s*[(（]\s*(\d{1,2})\s*[)）]/i))) { out.year = m[1]; out.volume = m[2]; out.issue = m[3]; }
  if ((m = pool.match(/第\s*(\d{1,3})\s*卷\s*第\s*(\d{1,3})\s*期/))) { out.volume = out.volume || m[1]; out.issue = out.issue || m[2]; }
  if ((m = pool.match(/Vol\.?\s*(\d{1,3})\s*[,，]?\s*No\.?\s*(\d{1,3})/i))) { out.volume = out.volume || m[1]; out.issue = out.issue || m[2]; }
  if (!out.year && (m = pool.match(/((?:19|20)\d{2})\s*年\s*\d{1,2}\s*月/))) out.year = m[1];
  if ((m = pool.match(/(\d+)\s+([A-Z][\w.&' ]+?)\s+(\d+)\s*\(((?:19|20)\d{2})\)/))) Object.assign(out, { enVol: m[1], enJournal: m[2], enFirst: m[3], enYear: m[4] });
  return out;
}

/* ---------- 0. PDF 元数据：XMP（出版社常写入 prism/dc 书目字段）与文档属性 ---------- */
const ent = s => String(s || '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]+>/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;|&#39;/g, "'")
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d)).replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
/** 取 XMP 属性值（元素或属性写法均可）；返回数组（rdf:Seq/Bag/Alt 的每一项） */
function xmpGet(raw, names) {
  for (const name of names) {
    const [pre, local] = name.includes(':') ? name.split(':') : ['[\\w-]+', name];
    const tag = `${pre}:${local}`;
    let m = raw.match(new RegExp(`<(${tag})(?=[\\s/>])[^>]*?(?:/>|>([\\s\\S]*?)</\\1>)`, 'i'));
    if (m && m[2] != null) {
      const lis = [...m[2].matchAll(/<rdf:li\b([^>]*)>([\s\S]*?)<\/rdf:li>/gi)];
      let vals = lis.length ? lis.sort((a, b) => /x-default/.test(b[1]) - /x-default/.test(a[1])).map(x => ent(x[2])) : [ent(m[2])];
      if (lis.length && /<rdf:Alt/i.test(m[2])) vals = vals.slice(0, 1);
      vals = vals.filter(Boolean);
      if (vals.length) return vals;
    }
    if ((m = raw.match(new RegExp(`\\s${tag}\\s*=\\s*("([^"]*)"|'([^']*)')`, 'i')))) { const v = ent(m[2] != null ? m[2] : m[3]); if (v) return [v]; }
  }
  return [];
}
const DOI_RE = /\b(10\.\d{4,9}\/[^\s"<>，。；]+)/;
const cleanDoi = s => { const m = String(s || '').match(DOI_RE); return m ? m[1].replace(/[.,;)\]]+$/, '') : ''; };
/** 文档属性“主题”中常见的出处写法 */
function subjectInfo(s) {
  s = clean(s); const o = {};
  if (!s || s.length > 260) return o;
  o.doi = cleanDoi(s);
  let m;
  // Computer Law & Security Review, 34 (2018) 1-10. doi:… ／ Harvard Law Review, Vol. 120, No. 3 (Jan., 2007), pp. 703-777
  if ((m = s.match(/^([A-Za-z][A-Za-z&.,:' \-]{2,100}?)\s*[,，]\s*(?:Vol(?:ume)?\.?\s*)?(\d{1,4})\s*(?:[,，]\s*(?:No|Issue)\.?\s*(\d{1,3}))?\s*\(([^)]*?((?:19|20)\d{2}))\)\s*[,，]?\s*(?:pp?\.\s*)?(\d{1,5})?/))) Object.assign(o, { journal: m[1], volume: m[2], issue: m[3] || '', year: m[5], first: m[6] || '' });
  else if ((m = s.match(/^([A-Za-z][A-Za-z&.,:' \-]{2,100}?)\s*[,，]\s*(?:doi|https?:)/i))) o.journal = m[1];
  else if (hasCJK(s)) {
    const jm = X.findJournal && X.findJournal(squeeze(s));
    if (jm) o.journal = jm.name;
    if ((m = s.match(/((?:19|20)\d{2})\s*年\s*第\s*(\d{1,3})\s*期/)) || (m = s.match(/((?:19|20)\d{2})\s*[,，]\s*(?:\d{1,3}\s*)?[(（]\s*(\d{1,2})\s*[)）]/))) { o.year = m[1]; o.issue = m[2]; }
  }
  return o;
}
const normT = s => String(s || '').toLowerCase().replace(/[\s\p{P}\p{S}]/gu, '');
/** 标题是否出现在正文前两页（排除乱填的文件属性） */
function titleInText(t, hay) {
  const n = normT(t);
  if (n.length < 4) return false;
  return hay.includes(n.slice(0, 16)) && hay.includes(n.slice(-8));
}
function authorsInText(list, hay) {
  if (!list.length) return false;
  const hit = list.filter(a => { const n = normT(hasCJK(a) ? a : a.split(/\s+/).pop()); return n.length >= 2 && hay.includes(n); });
  return hit.length >= Math.ceil(list.length / 2);
}
const JUNK_AUTHOR = /^(admin|user|lenovo|microsoft|dell|hp|asus|apple|cnki|作者|administrator|owner|unknown|pc|abc|作者姓名)/i;
/** 汇总 PDF 元数据；ok 标记表示已与正文核对一致 */
function pdfMeta(doc, text) {
  const info = doc.info || {}, raw = String(doc.xmp || ''), custom = info.Custom || {};
  if (!raw && !Object.keys(info).length) return null;
  const hay = normT(text.split('\f').slice(0, 2).join(' '));
  const g = names => (raw ? xmpGet(raw, names) : []);
  const one = names => g(names)[0] || '';
  const pm = { notes: [] };
  // 标题
  const titles = [one(['dc:title']), clean(info.Title)].filter(notJunkTitle);
  for (const t of titles) { if (titleInText(t, hay)) { pm.title = clean(t); pm.titleOk = true; break; } }
  if (!pm.title && titles.length) pm.title = clean(titles[0]);
  // 作者
  let alist = g(['dc:creator']);
  if (!alist.length && info.Author) alist = String(info.Author).split(/\s*(?:[;；、]|,(?=\s*[A-Z][a-z]+\s+[A-Z])|，|\band\b|&)\s*/);
  alist = alist.map(clean).filter(a => a && !JUNK_AUTHOR.test(a) && a.length <= 40);
  if (alist.length) { pm.authorList = alist; pm.authorsOk = authorsInText(alist, hay); }
  // 出版社写入的书目字段（PRISM 等），本身可靠
  const subj = subjectInfo(info.Subject || one(['dc:description']));
  pm.journal = one(['prism:publicationName', 'prism:publicationname']) || subj.journal || '';
  pm.volume = one(['prism:volume']) || subj.volume || '';
  pm.issue = one(['prism:number', 'prism:issueIdentifier']) || subj.issue || '';
  pm.first = one(['prism:startingPage']) || (one(['prism:pageRange']).match(/^\d+/) || [''])[0] || subj.first || '';
  const date = one(['prism:coverDate', 'prism:publicationDate', 'prism:coverDisplayDate']);
  pm.year = (date.match(/(?:19|20)\d{2}/) || [''])[0] || subj.year || '';
  pm.doi = cleanDoi(one(['prism:doi', 'pdfx:doi', 'crossmark:DOI', 'dc:identifier', 'prism:url'])) || cleanDoi(custom.doi || custom.DOI || '') || subj.doi || '';
  pm.isbn = one(['prism:isbn']);
  pm.publisher = one(['dc:publisher']);
  pm.book = /book/i.test(one(['prism:aggregationType'])) || !!pm.isbn;
  if (pm.journal) {
    if (hasCJK(pm.journal) && X.canonJournal) { const c = X.canonJournal(squeeze(pm.journal)); pm.journal = c.name; pm.tw = c.tw; }
    else pm.journal = clean(pm.journal).replace(/^The\s+/, '');
  }
  const any = pm.title || pm.authorList || pm.journal || pm.doi;
  return any ? pm : null;
}

function metaFromDoc(doc) {
  if (doc.structured && doc.structured.length) return Object.assign({}, doc.structured[0], { via: doc.structured[0].via + ' 题录' });
  const hm = X.htmlMetaToData && X.htmlMetaToData(doc.htmlMeta);
  if (hm) return Object.assign(hm, { conf: 'high', via: '网页元数据', notes: ['根据网页内嵌的元数据识别'] });
  const text = String(doc.text || '').slice(0, 20000);
  const pageLines = doc.pageLines || (doc.lines ? [doc.lines] : []);
  const lines1 = pageLines[0] || [];
  const notes = [];

  // 0. 文件元数据（先读；标题、作者须与正文核对一致才视为可靠）
  const pm = pdfMeta(doc, text);
  const pmStrong = !!(pm && pm.titleOk && (pm.journal || pm.book || pm.doi));
  const lab = labelledFields(text);
  if (pm && pm.doi && !lab.doi) lab.doi = pm.doi;

  // 1. 自带引用格式（元数据已足够完整时不再依赖）
  const emb = pmStrong && pm.journal && pm.year ? null : embeddedCitation(text);
  if (emb) {
    if (lab.doi) emb.doi = lab.doi;
    if (emb.type === 'cn_article' && emb.data.page && /-/.test(emb.data.page)) emb.notes = (emb.notes || []).concat(`页码“${emb.data.page}”可能是文章起止页，引用特定内容时请改为所引的具体页码（第48条）`);
    if (pm && /article/.test(emb.type)) {   // 用元数据补齐引用格式中缺少的项
      const e = emb.data;
      if (!e.journal && pm.journal) e.journal = pm.journal;
      if (!e.year && pm.year) e.year = pm.year;
      if (!e.issue && pm.issue) e.issue = pm.issue;
      if (emb.type === 'en_article') { if (!e.volume && pm.volume) e.volume = pm.volume; if (!e.first && pm.first) e.first = pm.first; }
    }
    return emb;
  }
  // 3. CIP / 学位论文
  const cip = pmStrong ? null : fromCIP(text);
  if (cip) return cip;
  const th = pmStrong ? null : fromThesis(text);

  // 4. 版面（与元数据合并）
  const fn = X.fromFileName ? X.fromFileName(doc.name) : { title: '' };
  const lay = layoutTitle(lines1);
  let title = lab.title || '';
  let via = [];
  if (!title && pm && pm.titleOk) {
    title = pm.title; via.push('文件元数据');
    // 版面标题以元数据标题开头且更长（多出副标题）时，用版面标题
    if (lay && normT(lay.title).startsWith(normT(title)) && normT(lay.title).length > normT(title).length + 2) title = lay.title;
  }
  if (!title && lay && lay.title.length >= 4) { title = lay.title; via.push('首页版面'); }
  if (fn.title && (!title || title.replace(/\W/g, '').includes(fn.title.replace(/\W/g, '').slice(0, 8)) === false && fn.title.length >= 4 && !lay && !(pm && pm.titleOk))) { title = fn.title; via.push('文件名'); }
  if (!title && pm && pm.title) { title = pm.title; via.push('文件属性'); notes.push('标题取自文件属性，正文中未找到，请核对'); }
  if (!title) {
    const first = text.split(/\n+/).map(clean).find(l => l.length >= 6 && l.length <= 80 && !HEADERISH.test(l));
    if (first) { title = first; notes.push('标题取自正文首行，可能不准确'); }
  }
  if (th && !th.data.title && title) th.data.title = title;
  if (th && th.data.title) { if (!th.data.authors && fn.authors) th.data.authors = fn.authors; return th; }

  const zh = hasCJK(title);
  const joinA = list => list.join(zh ? '、' : '; ');
  let authors = lab.authors || '';
  if (!authors && pm && pm.authorsOk) { authors = joinA(pm.authorList); if (!via.includes('文件元数据')) via.push('文件元数据'); }
  if (!authors && lay) {
    for (const l of lines1.slice(lay.after, lay.after + 5)) { const n = namesFromLine(l.str); if (n) { authors = n; break; } }
  }
  if (!authors && fn.authors) authors = fn.authors;
  if (!authors && pm && pm.authorList) { authors = joinA(pm.authorList); notes.push('作者取自文件属性，请核对'); }

  const ji = journalInfo(pageLines, text);
  // 出版社写入的元数据优先于页眉推测
  if (pm && pm.journal) { ji.journal = pm.journal; ji.tw = pm.tw; ji.enJournal = ''; }
  const P0 = pm || {};
  const d = { title: title.replace(/[*＊]+$/, ''), authors };
  let type;
  const hasJ = ji.journal || ji.issue || lab.issue || P0.journal;
  if (P0.book && !P0.journal) {
    type = zh ? 'cn_book' : 'en_book';
    if (P0.publisher) d.publisher = P0.publisher;
    if (P0.year) d.year = P0.year;
    const pmm = !d.publisher && text.match(PUBLISHER_RE); if (pmm) d.publisher = pmm[1];
  } else if (zh && hasJ) {
    type = 'cn_article';
    Object.assign(d, { journal: ji.journal || '', year: P0.year || lab.year || ji.year || lab.onlineYear || '', issue: P0.issue || lab.issue || ji.issue || '' });
    if (ji.tw) { d.style = 'vq'; const v = P0.volume || ji.volume; if (v) d.volume = v; }
  } else if (!zh && (ji.enJournal || ji.volume || P0.journal)) {
    type = 'en_article';
    if (P0.journal) Object.assign(d, { journal: P0.journal, volume: P0.volume || ji.volume || '', issue: P0.issue || '', first: P0.first || '', year: P0.year || ji.year || '' });
    else Object.assign(d, ji.enJournal ? { journal: ji.enJournal, volume: ji.enVol, first: ji.enFirst, year: ji.enYear } : { journal: ji.journal || '', volume: ji.volume, issue: ji.issue, year: ji.year || '' });
  } else if (/ISBN/i.test(text) && PUBLISHER_RE.test(text)) {
    type = zh ? 'cn_book' : 'en_book';
    const pmm = text.match(PUBLISHER_RE); d.publisher = pmm[1];
    const y = text.slice(Math.max(0, pmm.index - 300), pmm.index + 300).match(/((?:19|20)\d{2})\s*年/); if (y) d.year = y[1];
  } else {
    type = zh ? 'cn_article' : 'en_article';
    notes.push('没有找到出处信息（期刊、出版社等），类型为推测');
    if (lab.year) d.year = lab.year; else if (P0.year) d.year = P0.year;
  }
  if (!d.title) return null;
  const complete = d.title && d.authors && (type.endsWith('book') ? d.publisher && d.year : d.journal && d.year);
  if (type === 'cn_article' && (!d.journal || !d.year || !d.issue)) notes.push('期刊名称、年份或期号不完整');
  if (!d.authors) notes.push('没有找到作者');
  if (pm && (pm.titleOk || pm.journal || pm.doi)) notes.unshift('已读取文件元数据' + (pm.titleOk ? '，并与正文核对一致' : ''));
  const r = { type, data: d, conf: complete ? 'high' : 'mid', via: via.length ? via.join(' + ') : '文献正文', notes };
  if (lab.doi) { r.doi = lab.doi; notes.push('找到 DOI：' + lab.doi); }
  return r;
}

Object.assign(X, { metaFromDoc, pdfMeta, xmpGet, subjectInfo, embeddedCitation, labelledFields, fromCIP, fromThesis, layoutTitle, journalInfo, namesFromLine });
})(typeof globalThis !== 'undefined' ? globalThis : this);
