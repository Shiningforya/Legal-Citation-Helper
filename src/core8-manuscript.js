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

root.CiteDoc = { readNotes, rewriteNotes, paraText, KIND };
})(typeof globalThis !== 'undefined' ? globalThis : this);
