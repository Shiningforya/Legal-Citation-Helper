/* ==========================================================
 * 核心模块（五·补）：期刊名录匹配与中文引注通用识别
 * 期刊名录取自 CSSCI（2025—2026）法学、综合性社会科学、高校学报
 * ========================================================== */
(function (root) {
'use strict';
const U = root.CiteUtil, P = root.CitePeople, X = root.CiteParse;
const { clean, hasCJK } = U;
const J = root.CiteJournals || { JOURNALS: {}, JOURNAL_ALIAS: {} };

const normParen = s => clean(s).replace(/\s*[(（]\s*/g, '（').replace(/\s*[)）]\s*/g, '）').replace(/[。.．]/g, '·');
const ABBR = [['哲社版', '哲学社会科学版'], ['人文社科版', '人文社会科学版'], ['社科版', '社会科学版']];
/** 期刊名称规范化：返回 { name, known, aliasFrom, tw } */
function canonJournal(raw) {
  let s = normParen(String(raw || '').replace(/^《|》$/g, ''));
  if (!s) return { name: '', known: false };
  for (const [a, b] of ABBR) s = s.replace('（' + a + '）', '（' + b + '）');
  if (J.JOURNALS[s]) return { name: s, known: true, tw: J.JOURNALS[s].tw };
  const al = J.JOURNAL_ALIAS[s];
  if (al) return { name: al, known: true, aliasFrom: s, tw: J.JOURNALS[al] && J.JOURNALS[al].tw };
  return { name: s, known: false };
}
// 名录正则：按长度降序，括号可全角可半角，两侧须为边界
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const NAMES = Object.keys(J.JOURNALS).concat(Object.keys(J.JOURNAL_ALIAS)).sort((a, b) => b.length - a.length);
const NAME_RE = NAMES.length ? new RegExp('(?:^|(?<=[\\s,，.．。、:：;；《“"\'(（在于载]))《?(' + NAMES.map(n => esc(n).replace(/（/g, '\\s*[（(]\\s*').replace(/）/g, '\\s*[）)]').replace(/·/g, '[·.。．]')).join('|') + ')》?(?=$|[\\s,，.．。、:：;；》”"\'\\d第(（]|年|卷|期|Vol|vol|No|no)', 'g') : null;
/** 在文本中查找已知期刊名，from 之后；返回 { name, raw, index, end, tw } */
function findJournal(s, from) {
  if (!NAME_RE) return null;
  NAME_RE.lastIndex = from || 0;
  const m = NAME_RE.exec(s);
  if (!m) return null;
  const c = canonJournal(m[1]);
  return { name: c.name, raw: m[0], index: m.index, end: m.index + m[0].length, tw: c.tw, aliasFrom: c.aliasFrom };
}

/* ---------- 中文引注通用识别 ----------
 * 覆盖：作者. 《题名》. 期刊 39, 期 4 (2017): 46～59.（Zotero 中文 Chicago）
 *       作者. “题名.” 期刊 39.4 (2017): 46-59.（MLA）
 *       作者. (2017). 题名. 期刊, 39(4), 46–59.（APA）
 *       作者，《题名》，《期刊》2017年第4期，第46页（缺“载”）等 */
const PUBLISHER_RE = /([\u4e00-\u9fff]{2,24}?(?:出版社|书局|印书馆|书店|出版公司|出版有限公司|出版集团))/;
const personOK = str => {
  const p = P.parseCNPeople(str);
  return p.list.length > 0 && p.list.length <= 8 && p.list.every(x => /^[\u4e00-\u9fff]{2,4}$/.test(x.name) || /·/.test(x.name) && x.name.length <= 20 || x.nat || /^[\u4e00-\u9fff]{1,3}某{1,2}$/.test(x.name));
};
const SEP = /^[\s.．。,，、:：;；]+|[\s.．。,，、:：;；]+$/g;
function parseCNGeneric(s0) {
  let s = clean(s0).replace(/[。．.]\s*$/, '');
  if (!hasCJK(s)) return null;
  const notes = [];
  const d = {};
  // APA：作者. (2017). 题名. ……
  let apaYear = '';
  s = s.replace(/^([^()（）《》]{2,40}?)[.．。,，]?\s*[(（]\s*((?:19|20)\d{2})[a-z]?\s*[)）]\s*[.．。]\s*/, (m, a, y) => { apaYear = y; return a + '. '; });
  // 题名：第一个《》或“”，且不是期刊名
  let title = '', tStart = -1, tEnd = -1;
  const b = X.findBook(s);
  const q = s.match(/[“"]([^”"]{2,200}?)[.．。,，]?[”"]/);
  if (b && !canonJournal(b.inner).known && !/(载于?|见|刊于|收入)\s*$/.test(s.slice(0, b.start))) { title = b.inner; tStart = b.start; tEnd = b.end; }
  else if (q && (!b || q.index < b.start)) { title = q[1]; tStart = q.index; tEnd = q.index + q[0].length; }
  else {
    // 无书名号：作者. 题名. 期刊…… 用分隔符切段
    const segs = s.split(/[.．。]\s*|[,，]\s*(?=[\u4e00-\u9fff])/);
    if (segs.length >= 3 && personOK(segs[0].replace(/\s+/g, '、'))) {
      title = segs[1]; tStart = s.indexOf(segs[1]); tEnd = tStart + segs[1].length;
    }
  }
  if (!title) return null;
  d.title = title.replace(SEP, '');
  // 作者
  let au = s.slice(0, tStart).replace(SEP, '').replace(/\s*(著|撰)$/, '');
  let role = '';
  const rm = au.match(/(主编|编著|编)$/); if (rm) { role = rm[1]; au = au.slice(0, -role.length).replace(SEP, ''); }
  if (au) {
    const a2 = au.replace(/\s*[,，;；]\s*|\s+(?=[\u4e00-\u9fff])/g, '、');
    if (personOK(a2)) d.authors = a2; else return null;
  }
  if (role) d.role = role;
  let rest = s.slice(tEnd);
  // 期刊：名录优先，其次是题名后的《》
  let jm = findJournal(rest);
  let jname = '', tw = false;
  if (jm) { jname = jm.name; tw = !!jm.tw; if (jm.aliasFrom) notes.push(`期刊“${jm.aliasFrom}”已规范为“${jm.name}”`); rest = rest.slice(jm.end); }
  else {
    const b2 = X.findBook(rest);
    if (b2 && /^[\s.．。,，:：载于在]*$/.test(rest.slice(0, b2.start))) { jname = b2.inner; rest = rest.slice(b2.end); }
    else {
      const m = rest.match(/^[\s.．。,，:：]*(?:载于?|刊于|发表于|in\s+)?\s*([\u4e00-\u9fff（）()·]{2,30}?)\s*(?=[,，]?\s*(?:\d|第|[Vv]ol|期|卷))/);
      if (m && !PUBLISHER_RE.test(m[1])) { jname = m[1]; rest = rest.slice(m.index + m[0].length); }
    }
  }
  if (jname) {
    let m;
    const year = (rest.match(/(?:^|[^\d])((?:19|20)\d{2})(?!\d)/) || [])[1] || apaYear;
    let issue = '', vol = '';
    if ((m = rest.match(/第\s*(\d{1,3})\s*卷/)) || (m = rest.match(/卷\s*(\d{1,3})/)) || (m = rest.match(/[Vv]ol\.?\s*(\d{1,3})/))) vol = m[1];
    if ((m = rest.match(/第\s*(\d{1,3})\s*期/)) || (m = rest.match(/期\s*(\d{1,3})/)) || (m = rest.match(/[Nn]o\.?\s*(\d{1,2})/)) || (m = rest.match(/(?:19|20)\d{2}\s*年\s*0*(\d{1,2})\s*期/))) issue = m[1];
    if (!issue && (m = rest.match(/(?<!\d)(\d{1,4})\s*[(（]\s*0*(\d{1,2})\s*[)）]/))) { if (!/^(19|20)\d{2}$/.test(m[1])) vol = vol || m[1]; issue = m[2]; }
    if (!issue && (m = rest.match(/(?<![\d.])(\d{1,3})\.(\d{1,2})(?![\d.])/))) { vol = vol || m[1]; issue = m[2]; }
    if (!vol && (m = rest.match(/^\s*(\d{1,3})(?=\s*[,，(（])/)) && !/^(19|20)\d{2}$/.test(m[1])) vol = m[1];
    let page = '', explicit = false;
    if ((m = rest.match(/第\s*([\d\-–—～~、,，\s]+?)\s*页/))) { page = m[1].trim(); explicit = true; }   // 手册写法：作者写明的所引页码
    else if ((m = rest.match(/[:：]\s*(\d+(?:\s*[-–—～~]\s*\d+)?)\s*$/)) || (m = rest.match(/[Pp]{1,2}\.?\s*(\d+(?:\s*[-–—～~]\s*\d+)?)/)) || (m = rest.match(/[,，]\s*(\d+\s*[-–—～~]\s*\d+)\s*$/))) page = m[1].trim();
    if (!year) return null;
    if (tw) { d.style = 'vq'; if (vol) d.volume = vol; }
    if (!issue) notes.push('没有找到期号，请补充');
    // Zotero / APA / MLA 等参考文献格式中的页码范围是文章起止页（第48条）
    if (page && !explicit && /[-–—～~]/.test(page)) notes.push(`页码“${page.replace(/\s+/g, '')}”可能是文章起止页，引用特定内容时请改为所引的具体页码（第48条）`);
    Object.assign(d, { journal: jname, year, issue, page });
    return { type: 'cn_article', data: d, conf: jm || issue ? 'high' : vol || /[学报刊志誌]$|评论|研究/.test(jname) ? 'mid' : 'low', via: '中文引注（通用识别）', notes };
  }
  // 图书：题名后出现出版社
  const pm = rest.match(PUBLISHER_RE);
  if (pm) {
    let m;
    d.publisher = pm[1].replace(/^(北京|上海|天津|重庆|广州|武汉|南京|杭州|长春|成都|西安)\s*[:：]?\s*/, '');
    d.year = (rest.match(/((?:19|20)\d{2})/) || [])[1] || apaYear;
    if ((m = rest.match(/第\s*([\d一二三四五六七八九十]+)\s*版|([\d一二三四五六七八九十]+)\s*版(?!社)|(修订版|增订版)/))) d.edition = m[3] || '第' + (m[1] || m[2]) + '版';
    if ((m = rest.match(/第\s*([\d\-–—～~、,，\s]+?)\s*页/)) || (m = rest.match(/[:：]\s*(\d+(?:\s*[-–—～~]\s*\d+)?)\s*$/)) || (m = rest.match(/[Pp]{1,2}\.?\s*(\d+(?:\s*[-–—～~]\s*\d+)?)/))) d.page = m[1].trim();
    const tr = rest.match(/([\u4e00-\u9fff·、]{2,15}?)\s*[,，]?\s*(?:译|翻译)(?=[\s.．。,，]|$)/); if (tr) d.translators = tr[1];
    return { type: 'cn_book', data: d, conf: d.year ? 'high' : 'mid', via: '中文引注（通用识别）', notes };
  }
  return null;
}

Object.assign(X, { canonJournal, findJournal, parseCNGeneric });
})(typeof globalThis !== 'undefined' ? globalThis : this);
