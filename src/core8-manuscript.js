/* ==========================================================
 * 核心模块（八）：书稿检查——读取 .docx 的脚注（或尾注），改写后写回
 * 只替换用户确认修改的脚注，其余内容与格式原样保留
 * ========================================================== */
(function (root) {
'use strict';
const E = root.CiteExport;

const unesc = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d)).replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&amp;/g, '&');
const KIND = {
  foot: { part: 'word/footnotes.xml', tag: 'w:footnote', ref: 'w:footnoteReference', mark: 'w:footnoteRef' },
  end: { part: 'word/endnotes.xml', tag: 'w:endnote', ref: 'w:endnoteReference', mark: 'w:endnoteRef' },
};
/** 一个段落的文字（不含注号本身；保留修订中插入的文字，略去删除的文字） */
function paraText(p, mark) {
  let out = '';
  for (const r of p.matchAll(/<w:r[ >][\s\S]*?<\/w:r>/g)) {
    const run = r[0];
    if (run.includes('<' + mark)) continue;
    for (const m of run.matchAll(/<w:t(?: [^>]*)?>([\s\S]*?)<\/w:t>|<w:t\/>|<w:(tab|br|noBreakHyphen|softHyphen)\/>/g)) {
      if (m[1] != null) out += unesc(m[1]);
      else if (m[2] === 'tab' || m[2] === 'br') out += ' ';
      else if (m[2] === 'noBreakHyphen') out += '-';
    }
  }
  return out;
}
/**
 * 读取脚注：返回按正文引用顺序排列的 [{ id, text, field }]
 * field：脚注含 Zotero / EndNote 等域代码（改写后变为普通文字）
 */
function readNotes(notesXml, docXml, kind) {
  const K = KIND[kind || 'foot'];
  const notes = new Map();
  const re = new RegExp('<' + K.tag + '\\b([^>]*)>([\\s\\S]*?)</' + K.tag + '>', 'g');
  for (const m of String(notesXml || '').matchAll(re)) {
    const attrs = m[1];
    if (/w:type="(separator|continuationSeparator|continuationNotice)"/.test(attrs)) continue;
    const id = (attrs.match(/w:id="(-?\d+)"/) || [])[1];
    if (id == null) continue;
    const paras = [...m[2].matchAll(/<w:p[ >][\s\S]*?<\/w:p>|<w:p\/>/g)].map(p => paraText(p[0], K.mark));
    const text = paras.join(' ').replace(/[ \t\u00a0\u3000]+/g, ' ').trim();
    notes.set(id, { id, text, field: /<w:instrText|<w:fldSimple|ADDIN (ZOTERO|EN\.CITE|NE\.Ref|CSL)/.test(m[2]), paras: paras.filter(x => x.trim()).length });
  }
  const order = [];
  const refRe = new RegExp('<' + K.ref + '\\b[^>]*w:id="(-?\\d+)"', 'g');
  for (const m of String(docXml || '').matchAll(refRe)) if (notes.has(m[1]) && !order.includes(m[1])) order.push(m[1]);
  for (const id of notes.keys()) if (!order.includes(id)) order.push(id);
  return order.map(id => notes.get(id));
}
/** 从原 rPr 中去掉斜体、上标与注号样式，作为新文字的基础格式 */
function baseRPr(rpr) {
  return String(rpr || '').replace(/<w:(i|iCs|vertAlign|rStyle|highlight|u|strike|dstrike)\b[^>]*\/>/g, '').replace(/<w:(i|iCs)\b[^>]*>[\s\S]*?<\/w:\1>/g, '');
}
/**
 * 改写脚注：changes 为 Map(id → 带斜体标记的新文字)
 * 保留脚注首段的段落格式、注号及其后的空格，以及原文字的字体字号
 */
function rewriteNotes(notesXml, changes, kind) {
  const K = KIND[kind || 'foot'];
  const re = new RegExp('(<' + K.tag + '\\b([^>]*)>)([\\s\\S]*?)(</' + K.tag + '>)', 'g');
  return String(notesXml).replace(re, (all, open, attrs, inner, close) => {
    const id = (attrs.match(/w:id="(-?\d+)"/) || [])[1];
    if (id == null || !changes.has(id)) return all;
    const p1 = (inner.match(/<w:p[ >][\s\S]*?<\/w:p>/) || [''])[0];
    const pOpen = (p1.match(/^<w:p\b[^>]*>/) || ['<w:p>'])[0];
    const pPr = (p1.match(/<w:pPr>[\s\S]*?<\/w:pPr>/) || [''])[0];
    const runs = [...p1.matchAll(/<w:r[ >][\s\S]*?<\/w:r>/g)].map(x => x[0]);
    const refRun = runs.find(r => r.includes('<' + K.mark)) || '';
    const after = refRun ? runs.slice(runs.indexOf(refRun) + 1) : runs;
    const textRun = after.find(r => /<w:t[ >]/.test(r)) || '';
    const rpr = baseRPr((textRun.match(/<w:rPr>([\s\S]*?)<\/w:rPr>/) || [])[1] || '');
    // 注号后紧跟的空格或制表符
    let gap = '';
    const firstText = after.find(r => /<w:t[ >]|<w:tab\/>/.test(r)) || '';
    if (/<w:tab\/>/.test(firstText) && !/<w:t[ >]/.test(firstText)) gap = firstText;
    else { const t = (firstText.match(/<w:t(?: [^>]*)?>([\s\S]*?)<\/w:t>/) || [])[1] || ''; const sp = (t.match(/^[ \u00a0\u3000]+/) || [''])[0]; if (sp) gap = '<w:r>' + (rpr ? '<w:rPr>' + rpr + '</w:rPr>' : '') + '<w:t xml:space="preserve">' + sp + '</w:t></w:r>'; }
    return open + pOpen + pPr + refRun + gap + E.richRuns(String(changes.get(id)).replace(/^\s+/, ''), rpr) + '</w:p>' + close;
  });
}

/* ---------- 脚注问题检查：缺少要素、无法识别 ---------- */
const SHORT_RE = /^(?:参见|又见|另见|见)?\s*(同上|同前|前引|前注|上引|Ibid|Id\.|supra|op\. cit)/i;
const PAGE_KEYS = ['page', 'pin'];
/** 已识别的引注缺少的必要出版信息 */
const NEED = {
  cn_article: [['journal', '期刊'], ['year', '年份'], ['issue', '期号']], cn_book: [['publisher', '出版社'], ['year', '年份']], cn_thesis: [['school', '学校'], ['year', '年份']],
  en_article: [['journal', '期刊'], ['year', '年份']], en_book: [['publisher', '出版社'], ['year', '年份']], en_chapter: [['book', '文集名称'], ['publisher', '出版社'], ['year', '年份']],
  de_article: [['journal', '期刊'], ['year', '年份']], de_book: [['publisher', '出版社'], ['year', '年份']],
  jp_article: [['journal', '期刊'], ['year', '年份']], jp_book: [['publisher', '出版社'], ['year', '年份']],
};
function missing(p) {
  if (!p || p.via !== 'parse' || p.short) return [];
  const d = p.data || {}, has = k => !!String(d[k] == null ? '' : d[k]).trim();
  return (NEED[p.type] || []).filter(([k]) => !has(k)
    && !(k === 'issue' && (has('volume') || has('date'))) && !(k === 'journal' && has('book')) && !(k === 'year' && has('date'))).map(x => x[1]);
}
/** 看起来像文献引注（而非说明性文字） */
function looksCited(t) {
  if (root.CiteParse.isProse(t)) return false;
  return /《|〈|“[^”]{2,}”\s*[，,]\s*载|载于?《|\bv\.\s|https?:\/\/|出版社|\b(19|20)\d{2}\b.*\d+\s*\(|Law Review|L\.\s?Rev|Journal/i.test(t);
}
/** 从无法识别的引注中取出作者与标题，供联网查找 */
function guessTitle(raw) {
  const X = root.CiteParse;
  const body = X.stripLead(X.stripNumber(String(raw || '')).body).body;
  let m = body.match(/^(.{1,40}?)\s*[：:]\s*《([^》]{4,120})(?:》|$|。)/) || body.match(/^(.{0,40}?)《([^》]{4,120})(?:》|。|$)/);
  if (m) return { author: m[1].replace(/[,，]?\s*(主编|编著|著|编|译)$/, '').trim(), title: m[2].replace(/[。，,]+$/, '').trim() };
  m = body.match(/^(.{2,60}?),\s*(.{6,200}?),\s*\d+\s+[A-Z]/);
  if (m) return { author: m[1], title: m[2] };
  return null;
}
/**
 * 检查一条脚注（processBatch 的结果）：返回 [{ lv: 'error' | 'warn', m, r }]
 * error：缺少基本要素或无法识别；warn：可能需要补充（如未标页码）
 */
function noteIssues(item) {
  const T = root.CiteTypes, out = [];
  const add = (lv, m, r) => { if (!out.some(x => x.m === m)) out.push({ lv, m, r: r || '' }); };
  for (const p of item.parts || []) {
    const raw = String(p.raw || '').trim();
    if (p.via === 'text') continue;   // 说明文字
    if (p.via === 'parse') {
      if (p.short) continue;
      if (p.over && (p.over.added || []).length) add('warn', 'AI 补充，原文没有：' + p.over.added.map(x => x.label + '“' + x.v + '”').join('、') + '，请核对');
      (p.warns || []).filter(w => w.lv === 'error').forEach(w => add('error', w.m, w.r));
      const miss = missing(p); if (miss.length) add('error', '缺少' + miss.join('、'));
      const t = T.TYPES[p.type], d = p.data || {};
      if (t && /article|book|chapter|thesis/.test(p.type) && t.fields.some(f => PAGE_KEYS.includes(f.k)) && !PAGE_KEYS.some(k => String(d[k] || '').trim()))
        add('warn', d.lead ? '未标页码：概括引用可不标；引用具体内容时请补充' : '未标页码：引用特定内容须标明页码', '第48条');
      continue;
    }
    if (p.manual || !raw || SHORT_RE.test(raw) || !looksCited(raw)) continue;
    const open = (raw.match(/《/g) || []).length, close = (raw.match(/》/g) || []).length;
    const iopen = (raw.match(/〈/g) || []).length, iclose = (raw.match(/〉/g) || []).length;
    if (open !== close || iopen !== iclose) add('error', '书名号不完整，标题可能被截断');
    const afterTitle = raw.slice(raw.lastIndexOf('》') + 1);
    if (/《/.test(raw) && !/载|出版社|书局|印书馆|(19|20)\d{2}\s*年|\d{4}[,，]|网站|https?:/.test(afterTitle)) add('error', '缺少出处：期刊、出版社或出版年份等');
    if (!out.some(x => x.lv === 'error')) add('error', '未能识别为完整的引注，请核对是否缺少信息');
  }
  return out;
}

root.CiteDoc = { missing, readNotes, rewriteNotes, paraText, KIND, noteIssues, guessTitle, looksCited };
})(typeof globalThis !== 'undefined' ? globalThis : this);
