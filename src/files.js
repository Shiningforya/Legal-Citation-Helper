/* ==========================================================
 * 文件读取：PDF / Word(.docx) / 网页 / 纯文本 / 题录（RIS、EndNote、BibTeX）
 * 除 PDF 需联网加载 pdf.js 外，全部在本机完成
 * ========================================================== */
(function (root) {
'use strict';
const X = root.CiteParse;

/* ---------- 极简 ZIP 读取（docx 是 zip 包），使用浏览器原生解压 ---------- */
async function unzip(buf, wanted) {
  const dv = new DataView(buf);
  let eocd = -1;
  for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('不是有效的 zip / docx 文件');
  const n = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const out = {};
  const dec = new TextDecoder();
  for (let k = 0; k < n; k++) {
    const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true);
    const nl = dv.getUint16(p + 28, true), el = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), lho = dv.getUint32(p + 42, true);
    const name = dec.decode(new Uint8Array(buf, p + 46, nl));
    p += 46 + nl + el + cl;
    if (!wanted.includes(name)) continue;
    const start = lho + 30 + dv.getUint16(lho + 26, true) + dv.getUint16(lho + 28, true);
    const data = new Uint8Array(buf, start, csize);
    let bytes;
    if (method === 0) bytes = data;
    else if (method === 8) {
      if (typeof DecompressionStream === 'undefined') throw new Error('浏览器版本过旧，无法解压 docx');
      bytes = new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
    } else continue;
    out[name] = dec.decode(bytes);
  }
  return out;
}
const xmlText = s => s.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
async function readDocx(buf) {
  const z = await unzip(buf, ['word/document.xml', 'docProps/core.xml']);
  const xml = z['word/document.xml'] || '';
  const paras = [];
  for (const m of xml.matchAll(/<w:p[ >][\s\S]*?<\/w:p>/g)) {
    const p = m[0];
    const txt = [...p.matchAll(/<w:t(?: [^>]*)?>([\s\S]*?)<\/w:t>/g)].map(x => xmlText(x[1])).join('');
    if (!txt.trim()) continue;
    const style = (p.match(/<w:pStyle w:val="([^"]+)"/) || [])[1] || '';
    const sz = +((p.match(/<w:sz w:val="(\d+)"/) || [])[1] || 0);
    paras.push({ str: txt.trim(), size: /^(Title|title|1|a3|Heading1|heading 1)$/.test(style) ? 99 : (sz || 21) / 2 });
    if (paras.length > 400) break;
  }
  const core = z['docProps/core.xml'] || '';
  const tag = t => xmlText((core.match(new RegExp('<' + t + '>([\\s\\S]*?)</' + t + '>')) || [])[1] || '');
  const info = { Title: tag('dc:title'), Author: tag('dc:creator'), Subject: tag('dc:subject') };
  return { text: paras.map(p => p.str).join('\n'), lines: paras.slice(0, 30), info };
}

/* ---------- PDF：按需从 cdnjs 加载 pdf.js ---------- */
// 桌面版随程序附带 pdf.js，可离线使用；网页版从 cdnjs 加载
const PDFJS = root.desktop ? new URL('vendor/pdfjs/', root.location.href).href : 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/';
let pdfReady = null;
function loadPdfJs() {
  if (pdfReady) return pdfReady;
  pdfReady = new Promise((resolve, reject) => {
    if (root.pdfjsLib) return resolve(root.pdfjsLib);
    const s = document.createElement('script');
    s.src = PDFJS + 'pdf.min.js';
    s.onload = async () => {
      const lib = root.pdfjsLib;
      try {   // 用 blob 方式创建 worker，兼容直接双击打开的本地文件
        const code = await (await fetch(PDFJS + 'pdf.worker.min.js')).text();
        lib.GlobalWorkerOptions.workerSrc = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
      } catch (e) { lib.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.js'; }
      resolve(lib);
    };
    s.onerror = () => { pdfReady = null; reject(new Error('无法加载 PDF 解析组件（需要联网一次）')); };
    document.head.append(s);
  });
  return pdfReady;
}
async function readPdf(buf, maxPages = 6) {
  const lib = await loadPdfJs();
  const pdf = await lib.getDocument({ data: new Uint8Array(buf.slice(0)), isEvalSupported: false }).promise;
  let info = {}, xmp = '';
  try {   // 文档属性（Title/Author/Subject…）与 XMP 元数据（出版社常写入期刊、卷期、DOI）
    const md = await pdf.getMetadata();
    info = md.info || {};
    if (md.metadata && md.metadata.getRaw) xmp = String(md.metadata.getRaw() || '').slice(0, 200000);
  } catch (e) { /* 无元数据 */ }
  let text = '';
  const pageLines = [];   // 每页的行：{ str, size, ry }（ry：距页顶的相对位置，0 为顶端）
  for (let i = 1; i <= Math.min(maxPages, pdf.numPages); i++) {
    const page = await pdf.getPage(i);
    const H = page.view[3] - page.view[1] || 842;
    const tc = await page.getTextContent();
    const rows = [];
    for (const it of tc.items) {
      if (!it.str || !it.str.trim()) continue;
      const y = it.transform[5];
      const size = Math.round(Math.hypot(it.transform[2], it.transform[3]) * 10) / 10 || it.height || 0;
      let r = rows.find(k => Math.abs(k.y - y) <= Math.max(2, size * 0.3));
      if (!r) { r = { y, parts: [], size: 0 }; rows.push(r); }
      r.parts.push({ x: it.transform[4], w: it.width || 0, s: it.str }); r.size = Math.max(r.size, size);
    }
    const ordered = rows.sort((a, b) => b.y - a.y).map(r => {
      const ps = r.parts.sort((a, b) => a.x - b.x);
      let str = '';
      ps.forEach((p, k) => {   // 拉丁文字之间按间距补空格
        if (k && /[A-Za-z0-9.,;:)]$/.test(str) && /^[A-Za-z0-9(]/.test(p.s) && p.x - (ps[k - 1].x + ps[k - 1].w) > r.size * 0.15) str += ' ';
        str += p.s;
      });
      return { str: str.replace(/\s+/g, ' ').trim(), size: r.size, ry: Math.max(0, Math.min(1, 1 - (r.y - page.view[1]) / H)) };
    }).filter(r => r.str);
    pageLines.push(ordered);
    text += ordered.map(r => r.str).join('\n') + '\n\f\n';
  }
  return { text, lines: (pageLines[0] || []).slice(0, 60), pageLines, info, xmp, pages: pdf.numPages };
}

/* ---------- 网页（另存的 .html / .htm / .mhtml 文本部分） ---------- */
function readHtml(str) {
  const doc = new DOMParser().parseFromString(str, 'text/html');
  const meta = {};
  doc.querySelectorAll('meta').forEach(m => {
    const k = (m.getAttribute('name') || m.getAttribute('property') || '').toLowerCase();
    const v = m.getAttribute('content');
    if (k && v) (meta[k] = meta[k] || []).push(v.trim());
  });
  if (!meta['og:title'] && doc.title) meta['og:title'] = [doc.title.trim()];
  const canon = doc.querySelector('link[rel=canonical]'); if (canon) meta.__url = canon.getAttribute('href');
  const wx = doc.querySelector('#js_name'); if (wx) meta.__wechat = wx.textContent.trim();
  const ct = str.match(/var\s+ct\s*=\s*"(\d{10})"/); if (ct) { const d = new Date(+ct[1] * 1000); meta.__date = d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); }
  const wxAuthor = doc.querySelector('meta[name=author]');
  if (wx && wxAuthor) meta.author = [wxAuthor.getAttribute('content')];
  const text = (doc.body ? doc.body.innerText || doc.body.textContent : '').replace(/\n{3,}/g, '\n\n').slice(0, 12000);
  return { text, htmlMeta: meta };
}

/** 读取一个文件，返回可交给 metaFromDoc 或 AI 的材料 */
async function readFile(file) {
  const name = file.name, ext = (name.match(/\.([a-z0-9]+)$/i) || [])[1] ? name.match(/\.([a-z0-9]+)$/i)[1].toLowerCase() : '';
  const base = { name, ext, size: file.size };
  if (['caj', 'kdh', 'nh', 'teb'].includes(ext)) throw new Error('CAJ/KDH 是知网专有格式，无法读取。请在知网下载 PDF 版，或导出题录（EndNote/RIS）后导入');
  if (['png', 'jpg', 'jpeg', 'webp', 'gif', 'heic'].includes(ext)) throw new Error('暂不支持图片，请使用 PDF 或文字版文件');
  if (ext === 'pdf') { const buf = await file.arrayBuffer(); return Object.assign(base, await readPdf(buf), { kind: 'pdf', buf }); }
  if (ext === 'docx') { const buf = await file.arrayBuffer(); return Object.assign(base, await readDocx(buf), { kind: 'docx' }); }
  if (ext === 'doc') throw new Error('旧版 .doc 无法直接读取，请另存为 .docx 或 PDF');
  const str = await file.text();
  if (['html', 'htm', 'xhtml', 'mhtml', 'mht'].includes(ext) || /^\s*<(!doctype|html)/i.test(str)) return Object.assign(base, readHtml(str), { kind: 'html' });
  const st = X.parseStructured(str);
  if (st && st.length) return Object.assign(base, { kind: 'records', structured: st, text: '' });
  return Object.assign(base, { kind: 'text', text: str.slice(0, 20000), lines: str.split(/\n/).slice(0, 30).map(s => ({ str: s.trim(), size: 10 })).filter(l => l.str) });
}

/** 书稿（.docx）：读取脚注（没有脚注时读尾注），保留原文件以便写回 */
async function readManuscript(file) {
  if (!/\.docx$/i.test(file.name)) throw new Error('请选择 Word 文档（.docx）。旧版 .doc 请先在 Word 中另存为 .docx');
  const buf = await file.arrayBuffer();
  const z = await unzip(buf, ['word/document.xml', 'word/footnotes.xml', 'word/endnotes.xml']);
  const C = root.CiteDoc;
  let kind = 'foot', notes = C.readNotes(z['word/footnotes.xml'] || '', z['word/document.xml'] || '', 'foot');
  if (!notes.length) { kind = 'end'; notes = C.readNotes(z['word/endnotes.xml'] || '', z['word/document.xml'] || '', 'end'); }
  if (!notes.length) throw new Error('这份文档中没有脚注或尾注');
  return { name: file.name, buf, kind, notes, xml: z[C.KIND[kind].part] };
}

root.CiteFiles = { readFile, unzip, readDocx, readHtml, loadPdfJs, readManuscript };
})(typeof globalThis !== 'undefined' ? globalThis : this);
