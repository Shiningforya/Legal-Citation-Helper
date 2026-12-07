/* ==========================================================
 * 核心模块（五·补四）：说明文字与引注混在一条脚注里（第11条）
 * 说明文字原样保留，只处理其中的引注：
 *   “主流观点认为……。See ×××。转引自×××。”
 *   “对前述观点的批评，参见苏力：《……》。”
 *   “×××（1986）. 类似的研究还有×××。”
 * ========================================================== */
(function (root) {
'use strict';
const U = root.CiteUtil, X = root.CiteParse, T = root.CiteTypes;
const { hasCJK, clean } = U;
const OPEN = '《〈（(“「『［[【〔{', CLOSE = '》〉）)”」』］]】〕}';
const norm = s => String(s || '').normalize('NFKC').replace(/[\s\p{P}\p{S}\u0001-\u0006\u000e\u000f]/gu, '').toLowerCase();

/** 按句切分（括号、书名号、引号之内不切） */
function sentences(s) {
  const out = []; let depth = 0, cur = '';
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]; cur += ch;
    if (OPEN.includes(ch)) depth++; else if (CLOSE.includes(ch)) depth = Math.max(0, depth - 1);
    if (depth) continue;
    const rest = s.slice(i + 1);
    if (ch === '。' || (ch === '.' && /^\s*(?=[一-鿿])/.test(rest) && rest && !/\b(?:v|No|Vol|p|pp|ed|eds)\.$/.test(cur)) || (ch === '.' && /^\s+(?:See|Cf\.|Siehe|Vgl\.)[\s,]/.test(rest))) { out.push(cur.trim()); cur = ''; }
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}
/** 识别结果是否把说明文字当成了作者、标题 */
const PROSE_IN = /转引|关于|认为|参见|详见|讨论|问题|批评|观点|指出|研究还有|例如|可见|本文|笔者|因此|但是|[。；]/;
function saneCite(r, raw) {
  if (!r || !T.TYPES[r.type]) return false;
  if (raw) {   // 结果丢掉了原文中的不少内容，说明识别得不完整
    const s = X.stripLead(clean(X.bareText(raw))).body;
    let out = ''; try { out = U.toPlain(T.formatCitation(r.type, r.data, T.DEFAULT_OPTS).text); } catch (e) { return false; }
    if (hasCJK(s) && coverage(s, out) < 0.6) return false;
    if (T.TYPES[r.type].lang === 'zh' && hasCJK(s) && X.lostIn && !X.FREE_TEXT.test(raw)) { const l = X.lostIn(raw, r.type, r.data, r.notes); if (l.frags.length || l.nums.length) return false; }   // 漏掉数字或整段文字的不采用
  }
  if (X.fieldsSane && !X.fieldsSane(r.type, r.data)) return false;
  if (raw && X.lostLatin && !hasCJK(raw) && T.TYPES[r.type].lang !== 'zh') { const l = X.lostLatin(raw, r.type, r.data, r.notes); if (l.words.length >= 2 || l.nums.length) return false; }
  const a = String((r.data || {}).authors || '');
  return !(hasCJK(a) && (PROSE_IN.test(a) || a.split(/[、,，]/).some(x => x.replace(/[［\[〔(（].*?[］\]〕)）]/g, '').length > 24)));
}
function parseCite(src) {
  const s = String(src).trim().replace(/[。.]+$/, '');
  if (s.length < 6) return null;
  // 中文：没有书名号、引号、文献类型标识、网址或案号的，不当作引注（避免把说明文字认成引注）
  if (hasCJK(s) && !/[《〈「『]|https?:|[\[［](?:J|M|N|D|C|R|EB|Z|S)\b|\d\s*号/.test(s)) return null;
  let r = null; try { r = X.parseAny(s); } catch (e) { r = null; }
  if (r && r.type === 'cn_judgment' && r.conf === 'low' && r.data.caseNo && !r.data.court && !r.data.source) r = Object.assign({}, r, { conf: 'mid' });
  if (!r || r.conf === 'low' || !saneCite(r, s)) return null;
  const d = r.data || {};
  if (!(d.title || d.name || d.caseName || d.caseNo || d.work || d.url || d.abbr || d.article)) return null;
  // 只有书名、法律名的短语（“……包括《公约》”）不算引注
  if (/^(cn_law|cn_statute|en_statute)/.test(r.type) && !/第.+条|§|\d/.test(s)) return null;
  return r;
}
const TOKEN = /转引自|转引于|参见|详见|另见|又见|参阅|参看|见|类似的?(?:研究|观点|论述|分析|主张)(?:还有|另有|有|如|见)|相反的?(?:观点|意见|主张)(?:有|如|见)|See also|See, e\.g\.,|See,?|Cf\.|Siehe auch|Vgl\./g;
/** 一句话：整句是引注；或“引导语 + 引注” */
function splitSentence(s) {
  if (parseCite(s)) return [{ kind: 'cite', pre: '', src: s }];
  const cs = X.splitCases && X.splitCases(s); if (cs && cs.every(g => g.kind === 'text' || g.court || parseCite(g.src))) return cs;
  let m; TOKEN.lastIndex = 0;
  while ((m = TOKEN.exec(s))) {
    const i = m.index, tok = m[0], before = s.slice(0, i);
    let depth = 0; for (const ch of before) { if (OPEN.includes(ch)) depth++; else if (CLOSE.includes(ch)) depth--; }
    if (depth > 0) continue;
    if (/^(?:参见|详见|另见|又见|参阅|参看|见|See|Cf|Siehe|Vgl)/.test(tok) && before && !/[，,：:；;。.\s（(]$/.test(before)) continue;
    const isFrom = /^转引/.test(tok), keep = isFrom || (!!before.trim() && hasCJK(before) && hasCJK(tok)) || /还有|另有|有$|如$|^类似|^相反/.test(tok);   // 中文引导语中的“参见”照原文保留
    const tail = s.slice(i + (keep ? tok.length : 0)).replace(/^[\s：:，,]+/, '');
    const body = /^See,/.test(tail) ? tail.replace(/^See,\s*/, 'See ') : tail;
    if (/^https?:/.test(body) && before.replace(/[，,\s]/g, '')) continue;   // “……，参见网址”不拆成说明与裸网址
    if (!parseCite(body)) continue;
    const pre = before + (keep ? tok : '');
    if (isFrom && before.replace(/[，,\s]+$/, '') && parseCite(before.replace(/[，,\s]+$/, ''))) return [{ kind: 'cite', pre: '', src: before.replace(/[，,\s]+$/, ''), open: true }, { kind: 'cite', pre: '，' + tok, src: tail }];
    return [{ kind: 'cite', pre, src: body }];
  }
  return [{ kind: 'text', text: s }];
}
/** 切成说明文字与引注；没有混合时返回 null */
function segmentNote(raw) {
  const s = String(raw || '').trim();
  if (s.length < 16) return null;
  const segs = [];
  for (const x of sentences(s)) for (const g of splitSentence(x)) {
    const last = segs[segs.length - 1];
    if (g.kind === 'text' && last && last.kind === 'text') last.text += (/[A-Za-z.]$/.test(last.text) ? ' ' : '') + g.text; else segs.push(g);
  }
  // “原初文献。转引自二手文献”：合为一条（第8条）
  for (let i = segs.length - 1; i > 0; i--) {
    const a = segs[i - 1], b = segs[i];
    if (a.kind === 'cite' && b.kind === 'cite' && /^，?转引[自于]$/.test(b.pre)) { const src = a.src.replace(/[。.，,\s]+$/, '') + '，转引自' + b.src; if (parseCite(src)) { segs.splice(i - 1, 2, { kind: 'cite', pre: a.pre, src }); } }
  }
  const cites = segs.filter(g => g.kind === 'cite').length;
  if (!cites || (segs.length === 1 && !segs[0].pre && norm(segs[0].src) === norm(s) && X.parseAny(s))) return null;
  return segs;
}
/** 可能含说明文字：不止一句，或引注前有较长的文字 */
function looksMixed(raw) {
  const s = String(raw || '');
  if (sentences(s).length > 1) return true;
  const m = s.match(/[，,。]\s*(?:参见|详见|另见|又见|转引自|See\b)/);
  return !!(m && m.index >= 6) || /^.{30,}?《/.test(s) && /[，,].*[的是在了为而但].*《/.test(s.slice(0, s.indexOf('《') + 1));
}
/** 说明性文字（没有出版社、期刊、年份、页码等引注要素） */
function isProse(t) {
  const s = String(t || '');
  return hasCJK(s) && s.replace(/《[^》]*》/g, '').length >= 14 && (s.match(/[的是在了为而但否则如即其该此应可与或]/g) || []).length >= 3
    && !/出版社|书局|印书馆|[载載]于?[《〈]|第\s*[\d一二三四五六七八九十百]+\s*[页期卷版辑]|(?:19|20)\d{2}\s*年|https?:|[：:]\s*[《〈]|\bv\.|\bVol\b|\bpp?\.\s*\d|\(\d{4}\)/.test(s);
}
/** 文字中有多少种引注要素（不依赖具体的出版社、期刊、网站名称）；两种以上的看作引注 */
const P_NAME = "(?:\\p{Lu}[\\p{L}'’\\-]*\\.?)", P_FULL = P_NAME + '(?:[ ]+(?:van|von|de|der|den|di|la|du|el|bin|' + P_NAME + ')){1,4}';
function citeEvidence(text) {
  const t = String(text || '').trim(), has = re => re.test(t);
  if (!t) return 0;
  let n = 0;
  if (has(/https?:\/\/|\bdoi\s*[:：]\s*10\./i)) n += 2;                                                                       // 网址、DOI
  if (has(/[（(〔\[]\s*\d{4}\s*[）)〕\]]\s*[一-鿿][一-鿿\d]{0,20}?第?\s*\d+\s*号/)) n += 2;                                        // 案号、文号
  if (has(/[\[［](?:J|M|N|D|C|R|S|Z|P|EB)(?:\/OL)?[\]］]/)) n += 2;                                                            // 文献类型标识
  if (has(/《|〈|『|「/)) n += hasCJK(t) ? 2 : 1;                                                                               // 书名号
  if (has(/“[^”]{2,}”\s*[，,]?\s*载|载于?《/)) n += 2;
  if (has(/第\s*[\d一二三四五六七八九十]+\s*[期卷辑]|[Vv]ol\.?\s*\d|\b\d{1,4}\s*\(\d{1,3}(?:[-–\/]\d+)?\)|\d+巻|\d+号|\bBand\s+[IVXLC\d]+|\bBd\.\s*[IVXLC\d]/)) n++;          // 卷期
  if (has(/第\s*\d+(?:[\d\-、–—]*)\s*页|\bpp?\.\s*\d|\bS\.\s*\d|\bRn\.\s*\d|\d+\s*頁|\bat\s+\d+\b|,\s*\d+\s*[-–]\s*\d+\s*\.?$/)) n++;                                  // 页码
  if (has(/(?:15|16|17|18|19|20)\d{2}\s*年|[(,，]\s*(?:[^()]{0,40}\s)?(?:1[5-9]|20)\d{2}\s*\)?(?=[\s,，.。;；)]|$)/)) n++;                                       // 年份
  if (has(/出版社|书局|印书馆|出版公司/) || has(/\b(?:\d+(?:st|nd|rd|th|d)|rev\.)\s+ed(?:n|ition)?\b|\d\.\s*Aufl\.|\d\s*e\s+éd\./i)) n++;                                   // 出版、版次
  if (has(/,\s+in:?\s+(?=\p{Lu})/u) || has(/\s(?:v|c|vs)\.\s+\p{Lu}/u)) n++;                                                  // 载于、诉
  if (has(new RegExp('^(?:See\\s+|Vgl\\.\\s+)?' + P_FULL + '(?:\\s*(?:,|&|and|et|und|/)\\s*' + P_FULL + ')*\\s*(?:\\((?:eds?|Hrsg|dir)\\.?\\))?\\s*[,:]\\s', 'u')) || has(/^[^，。：:]{2,30}[：:]\s*《/)) n++;   // 开头是人名
  if (has(/Law Review|L\.\s?Rev|\bJournal\b|Law Quarterly/i)) n++;
  if (has(/^(?:§§?|Art\.|art\.)\s*\d|^(?:Loi|Décret|Arrêté|Ord\.|L\.|D\.P\.R\.|D\.Lgs\.)\s|\b(?:ICJ|ICSID|WTO|ECJ|CEDH|CJUE)\b|\bSI \d{4}\/|\bn°\s?\d|,\s*n\.\s*\d|\bNo\.\s?\d|\(E[UC]\)\s*\d|\[\d{4}\]\s*[A-Z]|\b(?:Act|Rules|Order|Regulations?) \d{4}\b|\bart\.\s*[\dA-Z]|№\s*\d|\bст\.\s*\d|裁判所|判決/)) n += 2;   // 各国法律、案例的写法
  return n;
}
/** 结果保留了原文多少内容（按相邻两字的覆盖率） */
function coverage(raw, out) {
  const a = norm(raw), b = norm(out);
  if (a.length < 4) return 1;
  const set = new Set(); for (let i = 0; i < b.length - 1; i++) set.add(b.slice(i, i + 2));
  let hit = 0; for (let i = 0; i < a.length - 1; i++) if (set.has(a.slice(i, i + 2))) hit++;
  return hit / (a.length - 1);
}
/** 检查 AI 的切分：各段连起来须与原文一致（标点空格除外）；返回规整后的各段，不一致时返回 null */
function checkSegments(raw, list) {
  if (!Array.isArray(list) || !list.length) return null;
  const segs = list.map(x => (x && x.kind === 'cite' ? { kind: 'cite', pre: String(x.pre || ''), src: String(x.text || x.src || '').trim() } : { kind: 'text', text: String((x && x.text) || '') })).filter(g => (g.kind === 'cite' ? g.src : g.text.trim()));
  if (!segs.some(g => g.kind === 'cite')) return null;
  if (norm(segs.map(g => (g.kind === 'cite' ? g.pre + g.src : g.text)).join('')) !== norm(raw)) return null;
  // 用原文中的文字（含标点）代替 AI 返回的文字
  const out = []; let pos = 0;
  const take = (n, all) => { let k = 0, i = pos; const want = norm(n).length; while (i < raw.length && k < want) { k += norm(raw[i]).length; i++; } while (i < raw.length && !norm(raw[i]).length && (all || /[。.，,；;：:”」』）)》〉\]］\s]/.test(raw[i]))) i++; const t = raw.slice(pos, i); pos = i; return t; };
  for (const g of segs) {
    if (g.kind === 'text') out.push({ kind: 'text', text: take(g.text).trim() });
    else { const pre = norm(g.pre) ? take(g.pre).trim() : ''; out.push({ kind: 'cite', pre, src: take(g.src).trim() }); }
  }
  return out;
}

/** 说明文字：文字不动，只把汉字之间的半角标点改为全角（第24条） */
function tidyText(s) {
  const L = '(?<=[\\u4e00-\\u9fff》”）])\\s*', R = '\\s*(?=[\\u4e00-\\u9fff《“（])', F = { ',': '，', ';': '；', ':': '：', '?': '？' };
  return String(s || '').replace(new RegExp(L + '([,;:?])' + R, 'g'), (m, c) => F[c]).replace(/\s+(?=[。，；：？！])/g, '');
}
/** 单个引注：只含一个文献的混合文字 → { src, intro, note }；不是混合的返回 null，含多个文献返回 { many } */
function singleMixed(raw) {
  const s = X.stripNumber(String(raw || '').replace(/\s*\n\s*/g, ' ')).body, segs = segmentNote(s);
  if (!segs) return null;
  const k = segs.findIndex(g => g.kind === 'cite');
  if (segs.filter(g => g.kind === 'cite').length > 1) return { many: true };
  return { src: segs[k].src, intro: tidyText(segs.slice(0, k).map(g => g.text).join('') + (segs[k].pre || '')), note: tidyText(segs.slice(k + 1).map(g => g.text).join('')) };
}
Object.assign(X, { tidyText, singleMixed, segmentNote, looksMixed, isProse, saneCite, citeEvidence, parseCite, coverage, checkSegments, sentences });
})(typeof globalThis !== 'undefined' ? globalThis : this);
