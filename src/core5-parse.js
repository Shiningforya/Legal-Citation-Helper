/* ==========================================================
 * 核心模块（五）：识别、转换、校对、批量与参考文献
 * ========================================================== */
(function (root) {
'use strict';
const U = root.CiteUtil, P = root.CitePeople, T = root.CiteTypes;
const { clean, cnText, stripBook, stripEnd, yearOf, hasCJK } = U;

/* ---------- 文本切分工具 ---------- */
const OPEN = '《〈（(“「『[［【〔{', CLOSE = '》〉）)”」』]］】〕}';
function splitTop(s, seps) {
  const out = []; let depth = 0, cur = '', inQ = false, de = 0;
  for (const ch of s) {
    if (ch === '"') inQ = !inQ;
    if (ch === '„') { de++; depth++; }   // 德文引号 „…“
    else if (ch === '“' && de) { de--; depth = Math.max(0, depth - 1); }
    else if (OPEN.includes(ch)) depth++;
    else if (CLOSE.includes(ch)) depth = Math.max(0, depth - 1);
    if (depth === 0 && !inQ && seps.includes(ch)) { out.push(cur); cur = ''; continue; }
    cur += ch;
  }
  out.push(cur);
  return out.map(x => x.trim()).filter(Boolean);
}
function findBook(s, from = 0) {
  const st = s.indexOf('《', from); if (st < 0) return null;
  let depth = 0;
  for (let i = st; i < s.length; i++) {
    if (s[i] === '《') depth++;
    else if (s[i] === '》') { depth--; if (depth === 0) return { start: st, end: i + 1, inner: s.slice(st + 1, i) }; }
  }
  return null;
}
/** 拆出第一句（引注主体）和其后的说明文字 */
function splitNote(s) {
  let depth = 0;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (OPEN.includes(ch)) depth++; else if (CLOSE.includes(ch)) depth = Math.max(0, depth - 1);
    if (depth === 0 && ch === '。' && i < s.length - 1) return [s.slice(0, i), s.slice(i + 1).trim()];
  }
  return [s, ''];
}
const circledToInt = c => { const x = c.charCodeAt(0); if (x >= 0x2460 && x <= 0x2473) return x - 0x2460 + 1; if (x >= 0x3251 && x <= 0x325f) return x - 0x3251 + 21; if (x >= 0x32b1 && x <= 0x32bf) return x - 0x32b1 + 36; return null; };

function stripNumber(s) {
  s = clean(s); let m, num = null;
  if (/^[\[［〔【(（]\s*(?:19|20)\d{2}\s*[\]］〕】)）]/.test(s)) return { num: null, body: s };   // 括号中的年份，不是注释编号
  if ((m = s.match(/^(?:注\s*)?[\[［〔【(（]\s*(\d{1,4})\s*[\]］〕】)）]\s*/)) || (m = s.match(/^(\d{1,4})\s*[.．、:：)）]\s*(?=\S)(?!\d)/))) { num = +m[1]; s = s.slice(m[0].length); }
  else if ((m = s.match(/^([①-⑳㉑-㉟㊱-㊿])\s*/))) { num = circledToInt(m[1]); s = s.slice(m[0].length); }
  else if ((m = s.match(/^\*\s*/))) s = s.slice(m[0].length);
  return { num, body: s };
}
function stripLead(s) {
  let m, lead = '';
  if ((m = s.match(/^(参见|又见|另见|详见|参看|参阅|见)\s*[：:]?\s*/)) && s.length > m[0].length + 1) {
    lead = { 详见: '参见', 参看: '参见', 参阅: '参见' }[m[1]] || m[1]; s = s.slice(m[0].length);
  } else if ((m = s.match(/^(See also|Also see|See, e\.g\.,|See generally|See,|See|Cf\.)\s+/i))) { lead = /also/i.test(m[1]) ? 'Also see' : 'See'; s = s.slice(m[0].length); }
  else if ((m = s.match(/^(Vgl\.|Siehe auch)\s+/))) { lead = m[1]; s = s.slice(m[0].length); }
  else if ((m = s.match(/^См\.\s*/))) { lead = 'См.'; s = s.slice(m[0].length); }
  return { lead, body: s };
}

/* ---------- 网站名称推测 ---------- */
const SITES = [[/people\.com\.cn/, '人民网'], [/xinhuanet\.com|news\.cn/, '新华网'], [/caixin\.com/, '财新网'], [/npc\.gov\.cn/, '中国人大网'],
  [/court\.gov\.cn/, '最高人民法院网站'], [/chinacourt\.org/, '中国法院网'], [/spp\.gov\.cn/, '最高人民检察院网站'], [/^https?:\/\/www\.gov\.cn/, '中国政府网'],
  [/thepaper\.cn/, '澎湃新闻'], [/cctv\.com|cntv\.cn/, '央视网'], [/legaldaily\.com\.cn/, '法治网'], [/chinadaily\.com\.cn/, '中国日报网'],
  [/sina\.com\.cn/, '新浪网'], [/163\.com/, '网易'], [/(^|\.)qq\.com/, '腾讯网'], [/sohu\.com/, '搜狐网'], [/ifeng\.com/, '凤凰网'], [/infzm\.com/, '南方周末网'],
  [/gmw\.cn/, '光明网'], [/cssn\.cn/, '中国社会科学网'], [/moj\.gov\.cn/, '司法部网站'], [/chinalaw\.org\.cn/, '中国法学会网站'], [/chinanews\.com/, '中国新闻网'],
  [/bbc\.(com|co\.uk)/, 'BBC News'], [/nytimes\.com/, 'New York Times'], [/theguardian\.com/, 'The Guardian'], [/reuters\.com/, 'Reuters'], [/washingtonpost\.com/, 'Washington Post']];
function guessSite(url) { for (const [re, n] of SITES) if (re.test(url)) return n; return ''; }

/* ---------- 法律文件识别 ---------- */
const LAW_END = /(宪法|法典|法|条例|规定|办法|细则|规则|修正案|通则|章程)(（[^（）]*）)?$/;
const DOC_END = /(解释|决定|决议|通知|意见|批复|答复|复函|纪要|规划|纲要|建议|公告|指引|命令|方案|计划|指导意见|白皮书)(（[^（）]*）)?$/;
const FOREIGN_PREFIX = /^(我国台湾地区|台湾地区|中国香港|香港|澳门|联合国|欧盟|英国|美国|德国|法国|日本|意大利|俄罗斯|韩国|加拿大|澳大利亚|荷兰|瑞士|瑞典|新加坡|印度|巴西|西班牙|葡萄牙|奥地利|比利时|丹麦|挪威|芬兰|新西兰|以色列|南非|世界贸易组织|国际劳工组织)$/;
const WENHAO_RE = /[一-鿿]{1,8}\s*[\[［【(（〔]\s*\d{2,4}\s*[\]］】)）〕]\s*[一-鿿]{0,4}?第?\s*\d+\s*号/;

function parseLaw(s) {
  const [main, note] = splitNote(stripEnd(s));
  let b = findBook(main);
  let pre, name, rest;
  const bare = !/^《/.test(main) && main.match(/^((?:[一-鿿、]{2,40}?)关于[^，。（(]*?(?:解释|规定|通知|意见|决定|批复|办法|答复|纪要|条例|细则))\s*([（(，,].*|第.*)?$/);
  if (bare && (!b || b.start > 0)) { b = { start: 0, end: bare[1].length, inner: bare[1] }; }
  if (b) {
    pre = main.slice(0, b.start).trim(); name = b.inner.trim(); rest = main.slice(b.end).trim();
    if (/[：:.．。,，、]$/.test(pre) || /载|，/.test(pre) || pre.length > 40 || /^(?:在|对|对于|依|依据|根据|按照|关于|自|从|由|以|与|和)$/.test(pre)) return null;
    if (/^论|研究$|问题$|方法$|之道$|探析$|初探$|刍议$/.test(name)) return null;   // 论文题名而非法律文件
  } else {
    const m = main.match(/^(中华人民共和国)?([一-鿿（）]{1,30}?(?:法典|法|条例))\s*(第[零一二两三四五六七八九十百千\d]+条.*)$/);
    let m2;
    if (m) { pre = ''; name = (m[1] || '') + m[2]; rest = m[3]; }
    else if ((m2 = main.match(/^([一-鿿、“”]{4,80}?(?:通知|意见|决定|解释|批复|规定|办法|条例|纪要|答复))\s*([（(][^（）()]*?\d+\s*号[^（）()]*[）)].*)$/))) { pre = ''; name = m2[1]; rest = m2[2]; }
    else return null;
  }
  const nameCore = name.replace(/（[^（）]*）$/, '');
  const isLaw = LAW_END.test(name) || /草案/.test(name), isDoc = DOC_END.test(name);
  const gbt = (main.match(/(GB(?:\/[TZ])?\s*\d+(?:\.\d+)?\s*[—\-–－]\s*\d{4})/) || [])[1];
  if (!isLaw && !isDoc && !gbt) return null;
  const d = {}; const notes = [];
  let type;
  if (gbt) { type = 'cn_standard'; d.organ = pre; d.name = name; d.num = gbt; return { type, data: d, conf: 'high' }; }
  if (FOREIGN_PREFIX.test(pre)) {
    type = 'cn_foreignlaw'; d.prefix = pre; d.name = name;
    let m;
    if ((m = rest.match(/^[（(]([^）)]+)[）)]/))) { d.paren = m[1]; rest = rest.slice(m[0].length); }
    const segs = splitTop(rest, '，,');
    for (const g of segs) { if (/^https?:/.test(g)) d.url = g; else if (/^第/.test(g)) d.article = g; else notes.push(g); }
    return { type, data: d, conf: notes.length ? 'low' : 'high', leftovers: notes };
  }
  let m, docno = '', parenInfo = [];
  if ((m = rest.match(/^[（(]([^（）()]*(?:[（(][^（）()]*[）)][^（）()]*)*)[）)]/))) {
    parenInfo = m[1].split(/[，,]/).map(x => x.trim()).filter(Boolean);
    rest = rest.slice(m[0].length).trim();
  }
  for (const x of parenInfo) {
    if (WENHAO_RE.test(x) || /〔\d{2,4}〕/.test(x)) docno = x;
    else if (/^已?(废止|失效)$/.test(x)) d.repealed = true;
    else if ((m = x.match(/^以下简称(.+)$/))) d.alias = stripBook(m[1]);
    else if (/^\d{4}年?(修订|修正|修改)?$/.test(x)) d.version = x;
    else if (/^\d{4}年\d{1,2}月\d{1,2}日$/.test(x)) { d.date = x; d.dateStyle = 'paren'; }
    else notes.push('（' + x + '）');
  }
  if ((m = rest.match(/^((?:第[^，,。：:“]*?(?:条|款|项|目|句)(?:之[一二三四五六七八九十]+)?)+(?:[、和及]第?[^，,。：:“]*?(?:条|款|项|目))*)/))) { d.article = m[1]; rest = rest.slice(m[0].length).trim(); }
  if (rest && !/^[，,（(]/.test(rest)) return null;   // 后面紧接叙述文字的，是说明而不是引注
  let carrier = '';   // 载××编：《……》，出版社（第76条）
  if ((m = rest.match(/[，,]\s*(载.+)$/))) { carrier = m[1]; rest = rest.slice(0, m.index); }
  const segs = splitTop(rest.replace(/^[，,]\s*/, ''), '，,');
  const tail = [];
  for (const g of segs) {
    if (!docno && (WENHAO_RE.test(g) || /^〔\d{2,4}〕/.test(g))) { docno = g; continue; }
    if (/^https?:\/\//.test(g)) { d.url = g; continue; }
    if (/^第.+?(条|款|项|节|小节|部分|点)$/.test(g)) { d.section = g; continue; }
    if ((m = g.match(/^(\d{4}\s*年\s*\d{1,2}\s*月\s*\d{1,2}\s*日|\d{4}-\d{1,2}-\d{1,2})\s*(发布|印发|公布)?$/))) { d.date = m[1]; if (!m[2] && /^\d{4}年/.test(g)) d.dateStyle = 'bare'; continue; }
    tail.push(g);
  }
  // 决定、决议：会议通过
  const tailStr = tail.join('，');
  const meet = tailStr.match(/^(\d{4}年\d{1,2}月\d{1,2}日)(.+?)(通过|批准|修正|修订)$/);
  if (meet && /决定|决议|建议|纲要|规划/.test(nameCore) && !docno) {
    return { type: 'cn_decision', data: { name, date: meet[1], meeting: meet[2], action: meet[3], note }, conf: 'high' };
  }
  if (docno || (isDoc && !isLaw)) {
    type = 'cn_normdoc';
    Object.assign(d, { organ: pre, name, docno, numStyle: parenInfo.length && docno && parenInfo.includes(docno) ? 'paren' : (docno ? 'comma' : 'paren') });
    if (d.url) { d.source = d.url; delete d.url; }
    if (carrier) d.source = [carrier, d.source].filter(Boolean).join('，');
    if (tailStr) notes.push(tailStr);
    if (d.article) { d.section = d.article; delete d.article; }
    if (d.version) { notes.push(d.version); delete d.version; }
  } else {
    type = 'cn_law';
    Object.assign(d, { organ: pre, name });
    delete d.dateStyle;
    if (tailStr || carrier) d.info = [tailStr, carrier].filter(Boolean).join('，');
    if (d.date) { d.info = [d.date + '发布', d.info].filter(Boolean).join('，'); delete d.date; }
    if (d.url) { d.info = [d.info, d.url].filter(Boolean).join('，'); delete d.url; }
    if (d.section) { d.article = (d.article || '') + d.section; delete d.section; }
  }
  d.note = note;
  return { type, data: d, conf: notes.length ? 'low' : 'high', leftovers: notes };
}

/* ---------- 司法案例识别 ---------- */
const CASENO_RE = /[（(\[【〔［]\s*(\d{4})\s*[）)\]】〕］]\s*[一-鿿][一-鿿\d]{0,20}?\s*第?\s*\d+\s*号/;
const ADMNO_RE = /[一-鿿]\s*[〔\[［【(（]\s*(\d{4})\s*[〕\]］】)）]\s*第?\s*\d+\s*号(?=[一-鿿]{0,8}(决定书|裁决书))/;
const CONN = /^(?:此外|另外|同时|而且|并且|再如|又如|例如|比如|其中|另|还有)[，,]?\s*(?=[一-鿿]{2,30}法院)/;
const DOCTYPE_RE = /^([一-鿿]{0,10}?(?:判决书|裁定书|调解书|决定书|裁决书|通知书|支付令))/;
function parseCase(s) {
  const [main, note] = splitNote(stripEnd(s));
  let m;
  if ((m = main.match(/^(.*?)[，,]\s*(最高人民法院|最高人民检察院)(?:发布的)?\s*(?:第\s*(\d+)\s*号指导性?案例|指导性?案例\s*(?:检例)?\s*第?\s*(\d+)\s*号)\s*(?:[（(]\s*(\d{4})\s*年?\s*[)）])?\s*$/)))
    return { type: 'cn_guiding', data: { caseName: m[1], organ: m[2], num: m[3] || m[4], year: m[5] || '', note }, conf: 'high' };
  if ((m = main.match(/^(.*?)[，,]\s*(?:载|见|参见)?\s*《?(?:中华人民共和国)?(最高人民法院公报|最高人民检察院公报)》?\s*(\d{4})\s*年\s*第?\s*(\d+)\s*期\s*$/)))
    return { type: 'cn_gazette', data: { caseName: m[1], gazette: m[2], year: m[3], issue: m[4], note }, conf: 'high' };
  if ((m = main.match(/^(.*?)[，,]\s*(?:载|见)?\s*[“"]?人民法院案例库[”"]?\s*[，,：:]?\s*(?:入库编号\s*[:：]?)?\s*([\d\-－—]{10,})\s*$/)))
    return { type: 'cn_casebase', data: { caseName: m[1], code: m[2], note }, conf: 'high' };
  let cm = main.match(CASENO_RE) || main.match(ADMNO_RE);
  if (!cm) return null;
  let idx = cm.index, noStr = cm[0];
  if (main.match(ADMNO_RE) && !main.match(CASENO_RE)) { idx = cm.index + 1; noStr = cm[0].slice(1); }
  const before = main.slice(0, idx), after = main.slice(idx + noStr.length);
  const dm = after.match(DOCTYPE_RE);
  const docType = dm ? dm[1] : '';
  const rest = after.slice(docType.length);
  // 一句中还有别的案号或评论，或法院前有“此外”等连接词：由 splitCases 切分
  if (/^[、和及与]/.test(rest) || CASENO_RE.test(rest) || /(也|均|亦|都)?(?:持|采|采取|采用)(?:了)?(?:同样|相同|类似|相反)|(?:认为|指出|主张|观点)/.test(rest) || CONN.test(before)) return null;
  const bparts = splitTop(before, '，,');
  let court = bparts.pop() || '', caseName = bparts.join('，');
  if (!caseName && /案/.test(court) && /(法院|委员会|仲裁)/.test(court)) {
    const k = court.lastIndexOf('案'); caseName = court.slice(0, k + 1); court = court.slice(k + 1);
  }
  const d = { caseName, court, caseNo: noStr, docType, note };
  const left = [];
  for (const g of splitTop(rest.replace(/^[，,]\s*/, ''), '，,')) {
    if (/^\d{4}\s*年\s*\d{1,2}\s*月\s*\d{1,2}\s*日$|^\d{4}-\d{1,2}-\d{1,2}$/.test(g)) d.date = g;
    else left.push(g);
  }
  if (left.length) d.source = left.join('，');
  return { type: 'cn_judgment', data: d, conf: court ? 'high' : docType && !left.length ? 'mid' : 'low' };
}

/* ---------- 中文“作者：《题名》，……”式（含旧式写法）识别 ---------- */
const PUB_WORD = /(出版社|书局|书店|印书馆|出版公司|出版有限公司|出版集团|出版社有限公司|文化事业|图书公司|社|出版|自版|研究所|研究院|中心|基金会|学会|协会)$/;
function parseLegacyCN(s) {
  const [main0, note] = splitNote(stripEnd(s));
  const main = stripEnd(main0);
  let b = findBook(main);
  if (!b) return null;
  { const b2 = b.start === 0 && findBook(main, b.end), mid = b2 && main.slice(b.end, b2.start); if (b2 && /^[一-鿿]{1,12}(?:主编|编著|编|著)?[：:]$/.test(mid)) b = b2; }
  let authorPart = main.slice(0, b.start).trim();
  const hadColon = /[：:]$/.test(authorPart);
  authorPart = authorPart.replace(/[：:]\s*$/, '').trim();
  const d = { title: b.inner, note };
  if (authorPart) {
    if (!hadColon && !P.ROLE_RE.test(authorPart)) return null;
    const ap = splitTop(authorPart, '，,');
    const au = [];
    for (const x of ap) {
      if (/译$/.test(x) && ap.length > 1) d.translators = x.replace(/译$/, '');
      else if (/(?<!点|勘)校$/.test(x) && ap.length > 1) d.proof = x.replace(/校$/, '');
      else au.push(x);
    }
    let a = au.join('、');
    const rm = a.match(P.ROLE_RE);
    if (rm && a.length > rm[1].length + 1) { d.role = rm[1] === '著' || rm[1] === '撰' ? '' : rm[1]; a = a.slice(0, -rm[1].length); }
    d.authors = a;
  }
  let rest = main.slice(b.end).trim();
  let m;
  if (/^[（(][^）)]+[）)]/.test(rest)) {
    while ((m = rest.match(/^[（(]([^）)]+)[）)]/))) {   // （第一卷）（第一分册）：依次排列（第39条）
      const inner = m[1];
      const em = inner.match(/(第[\d一二三四五六七八九十]+版|修订版|增订版|重排版|修订本|增订本)/);
      if (em) d.edition = em[1];
      const vol = inner.replace(em ? em[1] : '', '').trim();
      if (vol && d.volume && !/^(?:第.+?(?:卷|辑|册|分册|编|部|集)|[上中下][卷册])+$/.test(vol)) break;
      if (vol) d.volume = (d.volume || '') + vol;
      rest = rest.slice(m[0].length).trim();
    }
  } else if ((m = rest.match(/^(第[\d一二三四五六七八九十]+(?:卷|辑|册)(?:第[\d一二三四五六七八九十]+(?:辑|期|册))?)/))) {
    d.volume = m[1]; d.jikan = true; rest = rest.slice(m[0].length).trim();
  }
  const segs = splitTop(rest.replace(/^[，,]\s*/, ''), '，,');
  let kind = '', pendingPub = '';
  const left = [];
  for (let i = 0; i < segs.length; i++) {
    let g = segs[i];
    if (/^《[^》]+》\s*(\d{4}\s*年|第\s*\d+\s*卷)/.test(g)) g = '载' + g;   // 缺少“载”字的期刊来源
    if (/^https?:\/\//i.test(g)) { d.url = g; continue; }
    if ((m = g.match(/^(?:最后)?(?:访问|浏览|检索|查阅)(?:日期|时间)?[:：为]?\s*(.+)$/)) || (m = g.match(/^(.+?)\s*(?:最后)?访问$/))) { d.access = m[1]; continue; }
    if (/(编译|译注|选译|节译|校译|译校)$/.test(g)) { d.others = [d.others, g].filter(Boolean).join('，'); continue; }
    if (/译$/.test(g) && !(kind === 'chapter' ? d.bookTrans : d.translators)) {
      let t = g.replace(/译$/, '');   // “蒋毅，季红明译”：译者之间误用逗号
      for (let k = i - 1; k >= 0 && left.length && left[left.length - 1] === segs[k] && /^[一-鿿·]{2,12}$/.test(segs[k]) && !PUB_WORD.test(segs[k]); k--) t = left.pop() + '、' + t;
      if (kind === 'chapter') d.bookTrans = t; else d.translators = t; continue;
    }
    if (/(?<!点|勘)校$/.test(g) && !/学校$/.test(g)) { d.proof = g.replace(/校$/, ''); continue; }
    if (/(点校|整理|勘校|校注|校点)$/.test(g)) { d.others = g; continue; }
    if ((m = g.match(/^[载載](.+)$/))) {
      const src = m[1].trim();
      let mm;
      if ((mm = src.match(/^《(.+?)》\s*(\d{4})\s*年\s*第?\s*0*(\d+|[一二三四五六七八九十]+)\s*期(?:[（(](.+?)[）)])?$/))) { kind = 'article'; Object.assign(d, { journal: mm[1], year: mm[2], issue: mm[3] }); if (mm[4]) { d.style = 'qd'; d.date = mm[4]; } continue; }
      if ((mm = src.match(/^《(.+?)》\s*(\d{4})\s*年\s*(\d{1,2}\s*月(?:特刊|增刊|专刊|專刊|号|號|刊)|(?:特刊|增刊|专刊|專刊)(?:第?\s*\d+\s*[号號期])?)$/))) { kind = 'article'; Object.assign(d, { journal: mm[1], year: mm[2], issue: mm[3].replace(/\s+/g, '') }); continue; }
      if ((mm = src.match(/^《([^《》]+)》$/)) && i === segs.length - 1 && d.authors) { kind = 'article'; d.journal = mm[1]; continue; }
      if ((mm = src.match(/^《(.+?)》\s*第\s*(\d+)\s*卷\s*第\s*(\d+)\s*期\s*[（(]\s*(\d{4})\s*年?\s*[）)]$/))) { kind = 'article'; Object.assign(d, { journal: mm[1], volume: mm[2], issue: mm[3], year: mm[4], style: 'vq' }); continue; }
      if ((mm = src.match(/^《(.+?)》\s*第\s*(\d+)\s*期\s*[（(]\s*(\d{4})\s*年?\s*[）)]$/))) { kind = 'article'; Object.assign(d, { journal: mm[1], issue: mm[2], year: mm[3], style: 'vq' }); continue; }
      if ((mm = src.match(/^《(.+?)》\s*(\d{4}\s*年\s*\d{1,2}\s*月\s*\d{1,2}\s*日)$/))) { kind = 'news'; Object.assign(d, { paper: mm[1], date: mm[2] }); continue; }
      if ((mm = src.match(/^微信公众号\s*[“"「](.+?)[”"」]\s*(.*)$/))) { kind = 'wechat'; Object.assign(d, { account: mm[1], date: mm[2] }); continue; }
      if ((mm = src.match(/^[“"](.+?)[”"]\s*App\s*(.*)$/i))) { kind = 'app'; Object.assign(d, { app: mm[1], date: mm[2] }); continue; }
      if ((mm = src.match(/^(.*?)[：:]\s*《(.+?)》(.*)$/)) || (mm = src.match(/^()《(.+?)》(.*)$/))) {
        kind = 'chapter';
        let ed = mm[1].trim(), er = '';
        const rr = ed.match(P.ROLE_RE); if (rr && ed.length > rr[1].length) { er = rr[1]; ed = ed.slice(0, -er.length); }
        Object.assign(d, { editors: ed, edRole: er, book: mm[2] });
        let after = mm[3].trim();
        let pm;
        if ((pm = after.match(/^[（(]([^）)]+)[）)]/))) {
          const em = pm[1].match(/(第[\d一二三四五六七八九十]+版|修订版|增订版)/);
          if (em) d.edition = em[1];
          const v = pm[1].replace(em ? em[1] : '', '').trim(); if (v) d.volume = v;
          after = after.slice(pm[0].length);
        } else if ((pm = after.match(/^(第.+?(?:卷|辑|册).*)$/))) { d.volume = pm[1]; d.jikan = true; after = ''; }
        if (after.trim()) left.push(after.trim());
        continue;
      }
      if ((mm = src.match(/^(.+?)\s*(\d{4}\s*年\s*\d{1,2}\s*月\s*\d{1,2}\s*日|\d{4}-\d{1,2}-\d{1,2})?$/))) { kind = 'web'; Object.assign(d, { site: mm[1], date: mm[2] || '' }); continue; }
    }
    if ((m = g.match(/^(.*?)(\d{4})\s*年\s*(博士|硕士|学士)(?:学位)?论文$/))) { kind = 'thesis'; Object.assign(d, { school: m[1], year: m[2], degree: m[3] }); continue; }
    if ((m = g.match(/^(.+?)\s*(博士|硕士|碩士|学士|學士)(?:学位|學位)?(?:论文|論文)$/)) && /^\d{4}\s*年?$/.test(segs[i + 1] || '')) { kind = 'thesis'; Object.assign(d, { school: m[1], year: yearOf(segs[++i]), degree: m[2].replace('碩', '硕').replace('學', '学') }); continue; }
    if (/(会议论文|年会论文)$/.test(g)) { kind = 'conf'; d.conf = g.replace(/(会议)?论文$/, ''); continue; }
    if (kind === 'conf' && (m = g.match(/^(\d{4}年\d{1,2}月(?:\d{1,2}日)?)\s*于\s*(.+)$/))) { d.date = m[1]; d.place = m[2]; continue; }
    if (kind === 'news' && (m = g.match(/^第?\s*0*([A-Z]?\d+)\s*版$/))) { d.edition = m[1]; continue; }
    // 出版信息：法律出版社1995年版 / 北京：法律出版社，1995年版 / 法律出版社，1995
    if ((m = g.match(/^(?:[一-鿿]{2,5}[：:])?\s*(.+?)\s*[，,]?\s*(\d{4})\s*年?\s*(?:(\d{1,2})\s*月)?\s*(版|影印本|活字本|刻本|印本)?$/)) && (PUB_WORD.test(m[1]) || m[4])) {
      d.publisher = g.match(/^([一-鿿]{2,5})[：:]/) ? g.replace(/^[一-鿿]{2,5}[：:]\s*/, '').replace(/\s*[，,]?\s*\d{4}.*$/, '') : m[1];
      d.year = m[2]; if (m[3]) d.month = m[3]; if (m[4] && m[4] !== '版') d.edType = m[4];
      if (!kind) kind = 'book'; continue;
    }
    if (PUB_WORD.test(g.replace(/^[一-鿿]{2,5}[：:]\s*/, '')) && i + 1 < segs.length && /^\d{4}\s*年?\s*版?$/.test(segs[i + 1])) {
      d.publisher = g.replace(/^[一-鿿]{2,5}[：:]\s*/, ''); d.year = yearOf(segs[i + 1]); i++; if (!kind) kind = 'book'; continue;
    }
    if ((m = g.match(/^(\d{4})\s*年\s*(修订|增订)?\s*自版$/))) { d.publisher = (m[2] || '') + '自版'; d.year = m[1]; kind = kind || 'book'; continue; }
    if (/^(?:详见|尤见|尤其参见|参见|见)第.+[页条段节章]/.test(g) || (d.page && /^(?:脚)?注(?:释)?\s*[\d一二三四五六七八九十]+$/.test(g))) { d.page = (d.page ? d.page + '，' : '') + g; continue; }
    if (/^((?:尤其是|特别是|尤见)?第.*页.*|第.*[章节编].*|[Pp]{1,2}\.?\s*\d.*|\d+\s*[-—–~]\s*\d+\s*页|\d+\s*页|案例\s*\d+|“.+?”条)$/.test(g)) { d.page = (d.page ? d.page + '，' : '') + g; continue; }
    if ((m = g.match(/^(\d{4}\s*年\s*\d{1,2}\s*月\s*\d{1,2}\s*日)$/)) && (kind === 'web' || d.site || kind === 'wechat')) { d.date = m[1]; continue; }
    if (!kind && !d.site && /(网|网站|官网|博客|栏目)$/.test(g)) { kind = 'web'; d.site = g; continue; }
    left.push(g);
  }
  let type = { book: 'cn_book', article: 'cn_article', chapter: 'cn_chapter', news: 'cn_newspaper', wechat: 'cn_wechat', app: 'cn_app', web: 'cn_web', thesis: 'cn_thesis', conf: 'cn_conf' }[kind];
  if (!type) { if (d.url) type = 'cn_web'; else return null; }
  if (type === 'cn_chapter' && !d.publisher && d.jikan && !d.editors) { /* 集刊无编者 */ }
  if (type === 'cn_book' && d.translators && P.parseCNPeople(d.authors).list.some(x => !x.nat) === false) { /* ok */ }
  if (type === 'cn_ancient' || (/^[（(](先秦|汉|唐|宋|元|明|清|晋|隋)[）)]/.test(d.authors || ''))) type = 'cn_ancient';
  if (d.access && d.date) delete d.access;
  return { type, data: d, conf: left.length ? 'low' : 'high', leftovers: left };
}

/* ---------- GB/T 7714 ---------- */
const GBT_RE = /\[(EB\/OL|DB\/OL|J\/OL|M\/OL|N\/OL|C\/OL|D\/OL|R\/OL|S\/OL|Z\/OL|CP\/DK|J|M|D|N|C|A|R|S|Z|G|P|DB|CP|EB|OL)\]/i;
function splitAuthorsTitle(pre) {
  const prot = pre.replace(/,?\s*et al\./gi, ' et al').replace(/,?\s*等\s*\./g, '等.');
  const m = prot.match(/^(.+?)[.．。]\s*(?=\S)/);
  if (!m) return { authors: '', title: pre };
  const a = m[1].replace(/ et al$/, ' et al.');
  if (a.length > 80) return { authors: '', title: pre };
  return { authors: a, title: prot.slice(m[0].length).replace(/ et al\b/, ' et al.') };
}
function gbtPub(seg) {
  const m = clean(seg).match(/^(?:(.+?)\s*[:：]\s*)?(.+?)\s*[,，]\s*(\d{4})\s*(?:[:：]\s*(.+?))?\s*[.．。]?$/);
  if (!m) return null;
  return { place: m[1] || '', publisher: m[2], year: m[3], pages: (m[4] || '').trim() };
}
function cleanGbtPages(p, notes) {
  if (!p) return '';
  let s = p.replace(/\s+/g, '');
  const pp = U.splitPlusPages(s); if (pp.extra) { s = pp.page; notes.push(U.plusNote(pp.extra)); }
  return s;
}
function parseGBT(s0) {
  let s = clean(s0).replace(/［/g, '[').replace(/］/g, ']');
  const m = s.match(GBT_RE); if (!m) return null;
  const code = m[1].toUpperCase();
  const base = code.split('/')[0];
  const online = /OL/.test(code);
  const pre = s.slice(0, m.index).trim();
  let post = s.slice(m.index + m[0].length).trim();
  const notes = [];
  let url = '', access = '', upload = '', mm;
  if ((mm = post.match(/\s*(https?:\/\/\S+?)\.?\s*(?:DOI\s*[:：]\s*\S+)?\s*$/i))) { url = mm[1]; post = post.slice(0, mm.index).trim(); }
  post = post.replace(/\s*DOI\s*[:：]\s*\S+\s*$/i, '').trim();
  if ((mm = post.match(/[\[［]\s*(\d{4}-\d{1,2}-\d{1,2})\s*[\]］]\s*[.．]?\s*$/))) { access = mm[1]; post = post.slice(0, mm.index).trim(); }
  if ((mm = post.match(/[(（]\s*(\d{4}-\d{1,2}-\d{1,2})\s*[)）]\s*[.．]?\s*$/))) { upload = mm[1]; post = post.slice(0, mm.index).trim(); }
  post = post.replace(/^[.．。]\s*/, '');
  let { authors, title } = splitAuthorsTitle(pre);
  const zh = hasCJK(title + authors);
  if (zh) authors = authors.split(/\s*[,，]\s*/).join('、');
  const lang = zh ? 'cn' : 'en';
  const d = {};
  let type;
  const chapter = /^\/\//.test(post);
  if (chapter) post = post.replace(/^\/\/\s*/, '');
  const segs = (zh ? post.split(/[.．。]\s*/) : post.split(/(?<![A-Z]|\bet al|\bed|\beds|\bvol|\bno|\bp|\bpp)\.\s+/)).map(x => x.trim()).filter(Boolean);
  const takeVolume = t => { const vm = t.match(/^(.*?)\s*[:：]\s*(第\s*\S+?\s*[卷册辑](?:\s*第\s*\S+?\s*[辑期册])?|[Vv]ol\.\s*\d+)$/); if (vm) return [vm[1], vm[2].replace(/\s+/g, '')]; const bm = t.match(/^(.+?)\s*[（(\[［]\s*(第\s*[\d一二三四五六七八九十百]+\s*[卷册辑集](?:\s*第\s*\S+?\s*[辑期册])?|[上中下][卷册])\s*[)）\]］]$/); return bm ? [bm[1], bm[2].replace(/\s+/g, '')] : [t, '']; };
  if (base === 'J') {
    const j = (segs.join('. ')).match(/^(.+?)\s*[,，]\s*(\d{4})\s*(?:[,，]\s*)?(?:(\d+)\s*)?(?:[(（]\s*([^)）]*?)\s*[)）])?\s*(?:[:：]\s*(.+?))?\s*$/);
    if (!j) return null;
    let pages = cleanGbtPages(j[5], notes);
    // GB/T 参考文献中的页码范围通常是文章起止页：保留，并提示改为所引页码（第48条）
    const span = zh && pages && /[-–—～~]/.test(pages);
    if (span) notes.push(`页码“${pages}”可能是文章起止页，引用特定内容时请改为所引的具体页码（第48条）`);
    if (zh) { type = 'cn_article'; Object.assign(d, { authors, title, journal: j[1], year: j[2], issue: (j[4] || '').replace(/^0+(?=\d)/, ''), page: pages }); if (j[3]) { d.volume = j[3]; } }
    else { type = 'en_article'; Object.assign(d, { authors, title, journal: j[1], year: j[2], volume: j[3] || '', issue: j[4] || '', first: (pages || '').split('-')[0] }); if (pages && /-/.test(pages)) notes.push('GB/T页码为文章起止页，写法①只保留首页'); }
    if (pages && zh && !span) notes.push('GB/T中的页码通常为文章起止页；如这是所引内容的页码可保留，否则请改为具体页码');
  } else if (base === 'N') {
    const n = segs.join('. ').match(/^(.+?)\s*[,，]\s*(\d{4}-\d{1,2}-\d{1,2})\s*(?:[(（]\s*0*([A-Za-z]?\d+)\s*[)）])?/);
    if (!n) return null;
    type = zh ? 'cn_newspaper' : 'en_news';
    Object.assign(d, { authors, title, paper: n[1], date: n[2] }, zh ? { edition: n[3] || '' } : { loc: n[3] || '' });
  } else if (base === 'D') {
    const pb = gbtPub(segs[segs.length - 1] || '');
    type = zh ? 'cn_thesis' : 'en_book';
    if (zh) { Object.assign(d, { authors, title, school: pb ? pb.publisher : segs.join(''), year: pb ? pb.year : yearOf(post), page: pb ? cleanGbtPages(pb.pages, notes) : '', degree: /硕士/.test(s) ? '硕士' : '博士' }); if (!/硕士|博士/.test(s)) notes.push('GB/T未注明学位层级，已默认为“博士”，请核对'); }
    else Object.assign(d, { authors, title, publisher: pb ? pb.publisher : '', year: pb ? pb.year : '' });
  } else if (base === 'S' && zh) {
    const num = (s.match(/(GB(?:\/[TZ])?\s*\d+(?:\.\d+)?\s*[—\-–－]\s*\d{4})/) || [])[1] || '';
    type = 'cn_standard';
    Object.assign(d, { organ: authors.replace(/^中华人民共和国/, ''), name: title.replace(num, '').replace(/[:：]\s*$/, '').trim(), num });
  } else if (online && !chapter) {
    if (/mp\.weixin\.qq\.com/.test(url)) { type = 'cn_wechat'; Object.assign(d, { authors, title, account: '', date: upload, url }); notes.push('微信公众号文章：请补充公众号名称'); }
    else if (zh) { type = 'cn_web'; Object.assign(d, { authors, title, site: guessSite(url), date: upload, url, access: upload ? '' : access }); if (!d.site) notes.push('GB/T格式不含网站名称，请补充'); else notes.push(`网站名称“${d.site}”系根据链接推测，请核对`); if (upload && access) notes.push('已有上传日期，省略访问日期（第54条）'); }
    else { type = 'en_web'; Object.assign(d, { authors, title, site: guessSite(url), date: upload, url, access: upload ? '' : access }); }
  } else if (chapter || base === 'C' || base === 'A') {
    // 析出文献：编者. 文集名: 卷. 出版地: 出版者, 年: 页码.
    const pb = gbtPub(segs[segs.length - 1] || '');
    const head = pb ? segs.slice(0, -1) : segs;
    let editors = '', book = '';
    if (head.length >= 2) { editors = head[0]; book = head.slice(1).join('. '); }
    else book = head[0] || '';
    let edRole = '';
    const er = editors.match(/[,，]?\s*(主编|编|编著|ed\.|eds\.)\s*$/);
    if (er) { edRole = er[1]; editors = editors.slice(0, er.index); }
    const paren = /[)）\]］]\s*$/.test(book); let vol; [book, vol] = takeVolume(book);
    if (zh) {
      type = chapter || base !== 'C' ? 'cn_chapter' : 'cn_chapter';
      if (!edRole && editors) { edRole = '主编'; notes.push('GB/T未区分编者的著作方式，已默认为“主编”，请核对'); }
      Object.assign(d, { authors, title, editors: editors.split(/\s*[,，]\s*/).join('、'), edRole, book, volume: vol, jikan: !!vol && !/[（(]/.test(vol) && !paren, publisher: pb ? pb.publisher : '', year: pb ? pb.year : '', page: pb ? cleanGbtPages(pb.pages, notes) : '' });
    } else {
      type = 'en_chapter';
      Object.assign(d, { authors, title, editors, book, publisher: pb ? pb.publisher : '', year: pb ? pb.year : '', page: pb ? cleanGbtPages(pb.pages, notes) : '' });
    }
    if (url) d.url = url;
  } else {
    // 图书 M / R / Z / G 等
    const pbIdx = segs.findIndex(x => gbtPub(x));
    const pb = pbIdx >= 0 ? gbtPub(segs[pbIdx]) : null;
    let edition = '', translators = '', proof = '', others = '';
    for (const g of segs.slice(0, pbIdx >= 0 ? pbIdx : segs.length)) {
      if (/(?:[,，]\s*)?(译|翻译|译注)$/.test(g) || /^trans(?:lated)?(?: by)?\s/i.test(g)) translators = g.replace(/\s*[,，]?\s*(译|翻译|译注)$/, '').replace(/^trans(?:lated)?(?: by)?\s+/i, '');
      else if (/(版|ed|edition|éd)$/i.test(g)) edition = g;
      else if (/[,，]?\s*校$/.test(g)) proof = g.replace(/\s*[,，]?\s*校$/, '');
      else if (/(点校|整理|勘校)$/.test(g)) others = g.replace(/\s*[,，]\s*/, '');
    }
    let vol; [title, vol] = takeVolume(title);
    if (zh && (LAW_END.test(title) || DOC_END.test(title)) && !pb) {
      const pl = parseLaw('《' + title + '》');
      if (pl) return Object.assign(pl, { via: 'GB/T 7714', notes });
    }
    if (zh) {
      type = 'cn_book';
      let role = '';
      const rm = authors.match(/[、,，]?\s*(主编|编著|编|著)$/); if (rm) { role = rm[1] === '著' ? '' : rm[1]; authors = authors.slice(0, rm.index); }
      Object.assign(d, { authors, role, title, edition: edition.replace(/^(\d+)\s*版$/, '第$1版'), volume: vol, translators: translators.split(/\s*[,，]\s*/).join('、'), proof, others, publisher: pb ? pb.publisher : '', year: pb ? pb.year : yearOf(post), page: pb ? cleanGbtPages(pb.pages, notes) : '' });
      if (authors && !role) notes.push('GB/T格式不区分著作方式；如为主编、编著作品，请在“著作方式”中选择');
      if (d.translators && !/[［\[]/.test(authors)) notes.push('译著的外籍作者应在姓名前用［ ］注明国籍，如“［美］富勒”，请补充');
    } else {
      type = 'en_book';
      Object.assign(d, { authors, title, edition, translators, publisher: pb ? pb.publisher : '', year: pb ? pb.year : yearOf(post), page: pb ? cleanGbtPages(pb.pages, notes) : '' });
    }
  }
  if (!d.title && !d.name) return null;
  return { type, data: d, conf: 'high', via: 'GB/T 7714', notes };
}

/* ---------- 英文常见格式（Bluebook / APA / Chicago / 本手册） ---------- */
const PUBLISHERS = /(Press|Academic|Publishing|Publishers?|Books|Verlag|Ltd\.?|Inc\.?|Group|House|Macmillan|Routledge\w*|Springer|Wiley|Elgar|Hart|Kluwer|Brill|Sweet & Maxwell|Thomson Reuters|LexisNexis|West|Aspen|Clarendon|Penguin|Norton|Knopf|Belknap|Butterworths|Dalloz|Montchrestien|Beck|Giuffrè|UTET|Bloomsbury|Blackwell|Sage|Polity|Verso|Edward Elgar|Hachette|HarperCollins|Basic Books|Free Press)$/;
function namesAndTitle(head) {
  const chunks = head.split(/,\s+/);
  if (chunks.length < 2) return { authors: '', title: head };
  let k = 1;
  if (chunks.length > 2 && / & /.test(chunks[1]) && chunks[1].split(/\s+/).length <= 7) k = 2;
  return { authors: chunks.slice(0, k).join(', '), title: chunks.slice(k).join(', ') };
}
const X5f = k => root.CiteParse[k] || (() => null);
const unItal = s => { let t = clean(s).replace(/^[*_]+|[*_]+$/g, '').replace(/[,]$/, ''); const q = t.match(/^([“"])([^“”"]*)([”"])[.,]?$/); if (q) t = q[2]; return t.replace(/[.,]$/, ''); };
/** 作者（像人名）, 书名, 出版社（首字母大写的短语）, 年份 */
function bookShape(m) {
  const h = root.CiteParse.enHead(m[1] + ', ' + m[2]);
  return !!h.authors && h.title.split(/\s+/).length >= 2 && /^[A-ZÀ-Þ][\p{L}&.'’\- ]{1,60}$/u.test(m[5]) && !/\d/.test(m[5]) && !/\b(?:Journal|Review|Quarterly|Law Reports?)\b/.test(m[5]);
}
function parseEN(s0) {
  let s = clean(s0).replace(/\s+\.$/, '.');
  let m;
  const body = s.replace(/\.$/, '');
  // 网络
  if ((m = body.match(/^(.*?),?\s*(https?:\/\/\S+?)(?:,\s*(?:visited|accessed|last visited)(?: on)?\s+(.+))?$/i))) {
    const head = m[1].replace(/[,;.]?\s*\b(?:see also|also see|see|available at)\s*[,:]?\s*$/i, '').replace(/[,\s]+$/, '');
    if (/[a-z)]{2,}\.\s+(?:See|Cf\.)[\s,]/.test(head)) return null;   // 前面有说明文字，先切分
    const d = { url: m[2], access: m[3] || '' };
    const sp = root.CiteParse.enSpecial && root.CiteParse.enSpecial(head, d); if (sp) return sp;
    // 图书、论文附网址（第100条第3款）：… , also see Online Library of Liberty, http://…
    const al = head.match(/^(.+?),\s*(?:also see|see also)\s+([^,]+)$/i), core = al ? al[1] : head;
    if (core && (al || (/\d{4}/.test(core) && !/\([^()]*\p{L}{3,}[^()]*\d{4}\)$/u.test(core)))) { const c = [X5f('parseENForms'), X5f('parseENMore'), parseEN].map(f => { try { return f(core); } catch (e) { return null; } }).find(r => r && r.conf !== 'low' && /^en_(?:book|article|chapter|statute|case)$/.test(r.type)); if (c) { c.data.also = [al ? al[2] : '', d.url].filter(Boolean).join(', '); return c; } }
    const sm = head.match(/^(.*?),?\s*([^,]+?)\s*\(([^()]+\d{4})\)$/);
    if (sm) { const nt = root.CiteParse.webHead(sm[1]); Object.assign(d, { authors: nt.authors, title: unItal(nt.title || sm[1]), site: sm[2], date: sm[3], access: '' }); }
    else { const nt = root.CiteParse.webHead(head); Object.assign(d, { authors: nt.authors, title: unItal(nt.title) }); }
    return { type: 'en_web', data: d, conf: 'mid', via: '英文网络文献' };
  }
  // 美国案例
  if ((m = body.match(/^(.+?\sv\.?\s.+?),\s+(\d+\s+[A-Z][A-Za-z.\s\d]*?\s+\d+[a-z]?(?:,\s*\d+\s+[A-Z][A-Za-z.\s\d]*?\s+\d+)*)(?:,\s*(\d+(?:[-–]\d+)?))?\s*\(([^()]*?)\s*(\d{4})\)$/))) {
    return { type: 'en_case', data: { name: m[1], cite: m[2], pin: m[3] || '', court: m[4].trim(), year: m[5] }, conf: 'high', via: '美国案例' };
  }
  // 英国案例
  if ((m = body.match(/^(.+?(?:\sv\.?\s.+?|Case))\s+((?:\[\d{4}\]|\(\d{4}\)).+?)(?:,\s*(?:at\s+|para\.\s*)(\S+))?(?:\s*\(per\s+(.+?)\))?$/))) {
    return { type: 'en_case', data: { name: m[1], cite: m[2], pin: m[3] || '', judge: m[4] || '' }, conf: 'high', via: '英国案例' };
  }
  // Bluebook / 本手册写法①：…, 73 Yale L.J. 733, 737 (1964)
  if ((m = body.match(/^(.+?),\s+(\d+)\s+([A-Z][^,]*?)\s+(\d+)(?:,\s*(\d+(?:\s*[-–]\s*\d+)?(?:,\s*\d+(?:[-–]\d+)?)*))?\s+\((\d{4})\)$/))) {
    const nt = namesAndTitle(m[1]);
    return { type: 'en_article', data: { authors: nt.authors, title: unItal(nt.title), volume: m[2], journal: m[3], first: m[4], pin: (m[5] || '').replace(/\s/g, ''), year: m[6] }, conf: 'high', via: 'Bluebook / 卷次写法①' };
  }
  // 本手册写法②：…, Stanford Law Review, Vol. 56:1, p. 1-73 (2003)
  if ((m = body.match(/^(.+?),\s+([^,]+?),\s+Vol\.\s*(\d+)(?::(\d+))?,\s*pp?\.\s*([\d\-–]+)\s*\((\d{4})\)$/))) {
    const nt = namesAndTitle(m[1]);
    return { type: 'en_article', data: { authors: nt.authors, title: unItal(nt.title), journal: m[2], volume: m[3], issue: m[4] || '', pin: m[5], year: m[6], style: '2' }, conf: 'high', via: '卷次写法②' };
  }
  // APA 期刊
  if ((m = body.match(/^(.+?)\s*\((\d{4})[a-z]?(?:,[^)]*)?\)\.\s*(.+?[.?!])\s+([^,]+?),\s*(\d+)(?:\s*\((\d+)\))?,\s*(\d+)\s*[-–]\s*(\d+)(?:\.\s*(?:https?:\/\/\S+|doi:\S+))?$/i))) {
    return { type: 'en_article', data: { authors: m[1], title: m[3].replace(/\.$/, ''), journal: m[4], volume: m[5], issue: m[6] || '', first: m[7], year: m[2] }, conf: 'high', via: 'APA' };
  }
  // APA 图书
  if ((m = body.match(/^(.+?)\s*\((\d{4})\)\.\s*(.+?)(?:\s*\((\d+)(?:st|nd|rd|th)\s*ed\.\))?\.\s*([^.]+?)$/))) {
    return { type: 'en_book', data: { authors: m[1], title: m[3], edition: m[4] || '', publisher: m[5], year: m[2] }, conf: 'mid', via: 'APA' };
  }
  // Chicago 期刊
  if ((m = body.match(/^(.+?)\.\s+[“"](.+?)[.,]?[”"]\s+(.+?)\s+(\d+)(?:,\s*no\.\s*(\d+))?\s*\((?:[A-Za-z]+\.?\s+)?(\d{4})\):\s*([\d\-–]+)$/))) {
    return { type: 'en_article', data: { authors: m[1], title: m[2], journal: m[3], volume: m[4], issue: m[5] || '', first: m[7].split(/[-–]/)[0], year: m[6] }, conf: 'high', via: 'Chicago' };
  }
  // Chicago 图书
  if ((m = body.match(/^(.+?)\.\s+(.+?)\.\s+(?:(\d+)(?:st|nd|rd|th)\s+ed\.\s+)?(?:[A-Z][\w .]+?):\s*(.+?),\s*(\d{4})$/))) {
    return { type: 'en_book', data: { authors: m[1], title: m[2], edition: m[3] || '', publisher: m[4], year: m[5] }, conf: 'high', via: 'Chicago' };
  }
  // Bluebook 图书：RICHARD A. POSNER, ECONOMIC ANALYSIS OF LAW 25 (9th ed. 2014)
  // 版次：9th ed. / 2d ed. / 3d ed.（Bluebook 写法）/ rev. ed.
  if ((m = body.match(/^(.+?),\s+(.+?)\s+(\d+(?:[-–]\d+)?)?\s*\((?:(.+?)\s+)?(?:(\d+)(?:st|nd|rd|th|d)\s+ed\.\s*)?(\d{4})\)$/)) && !/\d+\s+[A-Z].*\s\d+$/.test(m[2])) {
    let pub = m[4] || '', ed = m[5] || '';
    const em = pub.match(/^(?:(.*?)\s+)?(\d+)(?:st|nd|rd|th|d)\s+ed\.$/); if (em) { ed = em[2]; pub = em[1] || ''; }
    const rm = pub.match(/^(?:(.*?)\s+)?(rev\.|revised|abr\.|abridged|student|special)\s+ed\.$/i); if (rm) { ed = rm[2].toLowerCase().replace(/^revised$/, 'rev.').replace(/^abridged$/, 'abr.') + ' ed.'; pub = rm[1] || ''; }
    return { type: 'en_book', data: { authors: m[1], title: m[2], page: m[3] || '', publisher: pub, edition: ed, year: m[6] }, conf: 'mid', via: 'Bluebook 图书', notes: pub ? [] : ['Bluebook图书格式不含出版社，请补充'] };
  }
  // 文集中的章节（没有编者）：A, B & C, Title, in Book (3rd ed.), Oxford Academic, 2023
  if ((m = body.match(/^(.+?),\s+in:?\s+([A-Z][^()]*?)(?:\s*\(\s*(\d+\w*|rev\.)\s*ed(?:n|ition)?\.?\s*\)|,\s+(\d+(?:st|nd|rd|th|d)|rev\.)\s+ed(?:n|ition)?\.?)?,\s+([A-Z][^,()]*?),\s*(\d{4})(?:,\s*(.+))?$/i)) && /^[A-Z]/.test(m[2]) && !/\beds?\.?,|\(eds?\.?\)/.test(m[2]) && /,\s/.test(m[1])) {
    const h = root.CiteParse.enHead(m[1].replace(/\s*[‘“"](.+?)[,.]?[’”"]$/, ' $1'));
    if (h.authors && h.title) return { type: 'en_chapter', data: { authors: h.authors, title: unItal(h.title), book: m[2], edition: (m[3] || m[4] || '').replace(/d$/, x => (/\dd$/.test(m[3] || m[4]) ? '' : x)), publisher: m[5], year: m[6], page: m[7] || '' }, conf: 'high', via: '英文文集' };
  }
  // 没有年份的期刊：…, Vindobona Journal of …, 15(2), 345-364
  if ((m = body.match(/^(.+),\s+((?=[^,]*\b(?:Journal|Review|Quarterly|Yearbook|Bulletin|Archives?)\b|[^,]+,\s+(?:Vol\.?\s*)?\d{1,4}\s*\(\d)[A-Z][^,]*?),\s+(?:Vol\.?\s*)?(\d{1,4})(?:\s*\((\d+(?:[-–\/]\d+)?)\))?,\s*(?:pp?\.\s*)?(\d+)\s*[-–]\s*(\d+)(?:,?\s*\(?(\d{4})\)?)?$/))) {
    const h = root.CiteParse.enHead(m[1]);
    if (h.authors && h.title) return { type: 'en_article', data: { authors: h.authors, title: unItal(h.title), journal: m[2], volume: m[3], issue: m[4] || '', first: m[5] + '-' + m[6], year: m[7] || '', style: '2' }, conf: 'high', via: '英文期刊', notes: [`“${m[5]}-${m[6]}”是文章起止页，引用特定内容请填写“所引页码”`] };
  }
  // 本手册图书 / 文集
  if ((m = body.match(/^(.+?),\s+(.+?)(?:\s*\(((?:\d+\w*|rev\.)\s*ed\.)\))?,\s+(?:translated by (.+?),\s+)?([^,]+?),\s*(\d{4})(?:,\s*(.+))?$/)) && (PUBLISHERS.test(m[5]) || bookShape(m))) {
    const head = m[1] + ', ' + m[2];
    const inm = head.match(/^(.+?),\s+(.+?),\s+in\s+(.+?)\s+(eds?\.),\s+(.+)$/);
    if (inm) return { type: 'en_chapter', data: { authors: inm[1], title: unItal(inm[2]), editors: inm[3], book: inm[5], edition: m[3] || '', publisher: m[5], year: m[6], page: m[7] || '' }, conf: 'high', via: '英文文集' };
    const ed = head.match(/^(.+?)\s+((?:chief )?eds?\.),\s+(.+)$/);   // A, B et al. eds., Title
    const nt = ed ? { authors: ed[1] + ' ' + ed[2], title: ed[3] } : namesAndTitle(head);
    const em = String(nt.title).match(/^(.+?),\s*((?:\d+(?:st|nd|rd|th|d)|rev\.|revised)\s+ed\.)$/i);   // 本手册以外的写法：书名, 9th ed., 出版社
    if (em && !m[3]) { nt.title = em[1]; m[3] = em[2].replace(/(\d+)d\b/, '$1'); }
    let a = nt.authors, role = '';
    const rm = a.match(/\s+(chief ed\.|eds?\.)$/); if (rm) { role = rm[1].startsWith('chief') ? 'chief ed.' : 'ed.'; a = a.slice(0, rm.index); }
    return { type: 'en_book', data: { authors: a, role, title: unItal(nt.title), edition: m[3] || '', translators: m[4] || '', publisher: m[5], year: m[6], page: m[7] || '' }, conf: 'high', via: '英文图书' };
  }
  // 报纸：…, New York Times, 15 June 1990, at A1
  if ((m = body.match(/^(.+?),\s+([^,]+?),\s+((?:\d{1,2}\s+[A-Z][a-z]+|[A-Z][a-z]+\.?\s+\d{1,2},?)\s+\d{4})(?:,\s*(at\s+\S+|p\.\s*\S+))?$/))) {
    const nt = namesAndTitle(m[1]);
    return { type: 'en_news', data: { authors: nt.authors, title: unItal(nt.title), paper: m[2], date: m[3], loc: m[4] || '' }, conf: 'mid', via: '英文报刊' };
  }
  return null;
}

/* ---------- 德文图书（第123条） ----------
 * Claus Roxin, Strafrecht Allgemeiner Teil, Band I, 4. Aufl., C.H.Beck, 2006, § 15 Rn. 19.
 * Ralf Dreier/Stanley L. Paulson (Hrsg.), Gustav Radbruch Rechtsphilosophie, 2. Aufl., C.F.Müller, 2003, S. 181. */
const DE_SIGNAL = /\d\.\s*Aufl\.|\bBand\s+[IVXLC\d]+\b|\bBd\.\s*[IVXLC\d]|\bS\.\s*\d|\bRn\.|\(Hrsg\.\)|\bHrsg\./;
function parseDE(s0) {
  const s = clean(s0).replace(/\.$/, '');
  if (!DE_SIGNAL.test(s)) return null;
  const m = s.match(/^(.+?),\s+(.+?)(?:,\s+(?:Band|Bd\.)\s+([IVXLC\d]+))?(?:,\s+(\d+)\.\s*Aufl\.)?,\s+(?:([A-ZÄÖÜ][\wäöüß\-]+(?:\s[A-ZÄÖÜ][\wäöüß\-]+)?)\s*:\s*)?([^,]+?),\s+(\d{4})(?:,\s+(.+?))?$/);
  if (!m) return null;
  const notes = [];
  let authors = m[1], role = false;
  if (/\(\s*Hrsg\.\s*\)$/.test(authors)) { role = true; authors = authors.replace(/\s*\(\s*Hrsg\.\s*\)$/, ''); }
  if (m[5]) notes.push(`已删除出版地“${m[5]}”（第123条示例不标出版地）`);
  let page = (m[8] || '').trim();
  const sm = page.match(/^S\.\s*(\d+(?:\s*[-–]\s*\d+)?(?:\s*f{1,2}\.)?)$/); if (sm) page = sm[1];
  return { type: 'de_book', data: { authors, role, title: m[2], band: m[3] || '', edition: m[4] || '', publisher: m[6].trim(), year: m[7], page }, conf: 'high', via: '德文图书', notes };
}

/* ---------- 指导性案例的另一种写法：最高人民法院指导案例15号：案名 ---------- */
function parseGuidingRev(s0) {
  const s = clean(s0).replace(/[。.]$/, '');
  const m = s.match(/^(最高人民(?:法院|检察院))\s*(?:发布的)?\s*(?:第\s*)?(?:指导性?案例|指导案例)\s*(?:第\s*)?(\d+)\s*号\s*[：:，,]?\s*(.{4,}?案)\s*(?:[（(]\s*((?:19|20)\d{2})\s*年?\s*[)）])?$/);
  if (!m) return null;
  return { type: 'cn_guiding', data: { caseName: m[3], organ: m[1], num: m[2], year: m[4] || '' }, conf: 'high', via: '指导性案例',
    notes: m[4] ? [] : ['请补充指导性案例的发布年份，如“（2014年）”'] };
}

/* ---------- 日文 ---------- */
function parseJP(s0) {
  const s = stripEnd(clean(s0)).replace(/。$/, '');
  let m, lead = '';
  let t = s; if (/参照$/.test(t)) { lead = '参照'; t = t.replace(/参照$/, ''); }
  const jc = T.parseJPCase(t); if (jc) return { type: 'jp_case', data: { abbr: t, lead }, conf: 'high', via: '日本判例简写' };
  if ((m = t.match(/^(.+?)「(.+?)」(.+?)編『(.+?)』\s*[（(](.+?)[，,、]\s*(\d{4})年?[）)]\s*(\d+(?:[-－]\d+)?)?頁?(以下)?$/)))
    return { type: 'jp_article', data: { authors: m[1], title: m[2], editors: m[3], book: m[4], publisher: m[5], year: m[6], page: m[7] || '', ika: !!m[8], lead }, conf: 'high', via: '日文' };
  if ((m = t.match(/^(.+?)「(.+?)」(.+?)(\d+)巻(?:(\d+)号)?\s*[（(](\d{4})年?[）)]\s*(\d+(?:[-－]\d+)?)?頁?(以下)?$/)))
    return { type: 'jp_article', data: { authors: m[1], title: m[2], journal: m[3], vol: m[4], no: m[5] || '', year: m[6], page: m[7] || '', ika: !!m[8], lead }, conf: 'high', via: '日文' };
  if ((m = t.match(/^(.+?)『(.+?)(?:（(.+?)）)?』\s*[（(](.+?)[，,、]\s*(\d{4})年?[）)]\s*(\d+(?:[-－]\d+)?)?頁?$/)))
    return { type: 'jp_book', data: { authors: m[1], title: m[2], series: m[3] || '', publisher: m[4], year: m[5], page: m[6] || '', lead }, conf: 'high', via: '日文' };
  return null;
}

/* ---------- 结构化导入：RIS / EndNote / BibTeX ---------- */
/** 逐条取出 BibTeX 记录：[整段, 类型, 字段部分]；按大括号配对，记录可以写在一行 */
function bibEntries(t) {
  const out = []; const re = /@(\w+)\s*\{/g; let m;
  while ((m = re.exec(t))) {
    let depth = 1, i = re.lastIndex;
    for (; i < t.length && depth; i++) { if (t[i] === '{') depth++; else if (t[i] === '}') depth--; }
    const inner = t.slice(re.lastIndex, i - 1), comma = inner.indexOf(',');
    if (comma >= 0) out.push([t.slice(m.index, i), m[1], inner.slice(comma + 1)]);
    re.lastIndex = i;
  }
  return out;
}
function recToItem(r) {
  if (!clean(r.title)) return null;
  const zh = hasCJK((r.title || '') + (r.journal || '') + (r.authors || []).join(''));
  const au = (r.authors || []).map(clean).filter(Boolean);
  const authors = zh ? au.join('、') : au.join('; ');
  const pages = r.sp ? (r.ep ? r.sp + '-' + r.ep : r.sp) : (r.pages || '');
  const pq = U.splitPlusPages(pages), pg = String(pq.page || '');
  const k = (r.kind || '').toLowerCase();
  let type, d;
  if (/thes|diss|学位/.test(k)) { type = zh ? 'cn_thesis' : 'en_book'; d = zh ? { authors, title: r.title, school: r.publisher || r.school, year: r.year, degree: /硕士|master/i.test(r.degree || '') ? '硕士' : '博士' } : { authors, title: r.title, publisher: r.school || r.publisher, year: r.year }; }
  else if (/chap|incollection|inbook|book section|section/.test(k)) { type = zh ? 'cn_chapter' : 'en_chapter'; d = { authors, title: r.title, editors: (r.editors || []).join(zh ? '、' : '; '), book: r.journal || r.booktitle, publisher: r.publisher, year: r.year, page: zh ? '' : '' }; }
  else if (/book|monograph/.test(k)) { type = zh ? 'cn_book' : 'en_book'; d = { authors, title: r.title, edition: r.edition || '', publisher: r.publisher, year: r.year, translators: (r.translators || []).join(zh ? '、' : '; ') }; }
  else if (/news|newspaper/.test(k)) { type = zh ? 'cn_newspaper' : 'en_news'; d = { authors, title: r.title, paper: r.journal, date: r.date || r.year, edition: r.issue || '' }; }
  else if (/elec|web|online|misc/.test(k) && r.url) { type = zh ? 'cn_web' : 'en_web'; d = { authors, title: r.title, site: guessSite(r.url), date: r.date || '', url: r.url }; }
  else if (/conf|proceed/.test(k)) { type = zh ? 'cn_chapter' : 'en_chapter'; d = { authors, title: r.title, book: r.journal || r.booktitle, publisher: r.publisher, year: r.year }; }
  else { type = zh ? 'cn_article' : 'en_article'; d = zh ? { authors, title: r.title, journal: r.journal, year: r.year, issue: String(r.issue || '').replace(/^0+(?=\d)/, ''), page: pg } : { authors, title: r.title, journal: r.journal, volume: r.volume || '', issue: r.issue || '', first: String(pg).split('-')[0], year: r.year }; }
  const notes = [];
  if (zh && pg && /article|chapter/.test(type)) notes.push(`页码“${pg}”是题录中的文章起止页，引用特定内容时请改为所引的具体页码（第48条）`);
  if (pq.extra) notes.push(U.plusNote(pq.extra));
  if (zh && type === 'cn_chapter' && !d.edRole) { d.edRole = '主编'; }
  return { type, data: d, conf: 'high', via: r.via, notes };
}
function parseStructured(text) {
  const t = String(text || '');
  const out = [];
  if (/^\s*TY\s{1,2}-/m.test(t)) {
    for (const block of t.split(/^\s*ER\s{1,2}-.*$/m)) {
      if (!/TY\s{1,2}-/.test(block)) continue;
      const r = { authors: [], editors: [], via: 'RIS' };
      for (const line of block.split(/\r?\n/)) {
        const m = line.match(/^([A-Z][A-Z0-9])\s{1,2}-\s?(.*)$/); if (!m) continue;
        const [, tag, v] = m; const val = v.trim();
        if (tag === 'TY') r.kind = { JOUR: 'article', BOOK: 'book', CHAP: 'chapter', THES: 'thesis', NEWS: 'news', ELEC: 'web', CONF: 'conf', RPRT: 'book', EDBOOK: 'book', GEN: 'article', MGZN: 'article' }[val] || val;
        else if (/^(AU|A1|A2)$/.test(tag) && tag !== 'A2') r.authors.push(val);
        else if (tag === 'A2' || tag === 'ED') r.editors.push(val);
        else if (/^(TI|T1)$/.test(tag)) r.title = val;
        else if (/^(T2|JO|JF|JA|BT)$/.test(tag) && !r.journal) r.journal = val;
        else if (tag === 'VL') r.volume = val; else if (tag === 'IS') r.issue = val;
        else if (tag === 'SP') r.sp = val; else if (tag === 'EP') r.ep = val;
        else if (/^(PY|Y1)$/.test(tag)) r.year = yearOf(val); else if (tag === 'DA') r.date = val;
        else if (tag === 'PB') r.publisher = val; else if (tag === 'UR') r.url = val; else if (tag === 'ET') r.edition = val;
      }
      { const it = recToItem(r); if (it) out.push(it); }
    }
    return out.length ? out : null;
  }
  if (/^\s*%0\s/m.test(t)) {
    for (const block of t.split(/(?=^\s*%0\s)/m)) {
      if (!/%0/.test(block)) continue;
      const r = { authors: [], editors: [], translators: [], via: 'EndNote' };
      for (const line of block.split(/\r?\n/)) {
        const m = line.match(/^%(\S)\s+(.*)$/); if (!m) continue;
        const [, tag, v] = m; const val = v.trim();
        switch (tag) {
          case '0': r.kind = /Journal/i.test(val) ? 'article' : /Book Section/i.test(val) ? 'chapter' : /Book/i.test(val) ? 'book' : /Thesis/i.test(val) ? 'thesis' : /Newspaper/i.test(val) ? 'news' : /Web|Electronic/i.test(val) ? 'web' : /Conference/i.test(val) ? 'conf' : val; break;
          case 'A': r.authors.push(...val.split(/\s*[;；]\s*/).filter(Boolean)); break;
          case 'E': r.editors.push(...val.split(/\s*[;；]\s*/)); break;
          case 'T': r.title = val; break;
          case 'J': r.journal = val; break; case 'B': r.journal = r.journal || val; break;
          case 'D': r.year = yearOf(val); break; case 'V': r.volume = val; break; case 'N': r.issue = val; break;
          case 'P': r.pages = val; break; case 'I': r.publisher = val; break; case 'U': r.url = val; break;
          case '7': r.edition = val; break; case '9': r.degree = val; break; case '8': r.date = val; break;
        }
      }
      { const it = recToItem(r); if (it) out.push(it); }
    }
    return out.length ? out : null;
  }
  if (/@\w+\s*\{/.test(t)) {
    for (const m of bibEntries(t)) {
      const r = { kind: m[1].toLowerCase(), via: 'BibTeX', authors: [], editors: [] };
      const fre = /(\w+)\s*=\s*(?:\{((?:[^{}]|\{[^{}]*\})*)\}|"([^"]*)"|(\d+))/g; let fm;
      while ((fm = fre.exec(m[2]))) {
        const k = fm[1].toLowerCase(); const v = (fm[2] || fm[3] || fm[4] || '').replace(/[{}]/g, '').trim();
        if (k === 'author') r.authors = v.split(/\s+and\s+/); else if (k === 'editor') r.editors = v.split(/\s+and\s+/);
        else if (k === 'title') r.title = v; else if (k === 'journal' || k === 'journaltitle') r.journal = v; else if (k === 'booktitle') r.booktitle = v;
        else if (k === 'year') r.year = v; else if (k === 'date') { r.date = v; r.year = r.year || yearOf(v); } else if (k === 'volume') r.volume = v; else if (k === 'number') r.issue = v;
        else if (k === 'pages') r.pages = v.replace(/--/g, '-'); else if (k === 'publisher') r.publisher = v; else if (k === 'school') r.school = v;
        else if (k === 'url') r.url = v; else if (k === 'edition') r.edition = v; else if (k === 'type') r.degree = v;
      }
      if (/phdthesis|mastersthesis/.test(r.kind)) { r.degree = r.kind === 'mastersthesis' ? '硕士' : '博士'; r.kind = 'thesis'; }
      { const it = recToItem(r); if (it) out.push(it); }
    }
    return out.length ? out : null;
  }
  return null;
}

/* ---------- 总入口：识别单条引注 ---------- */
/** 去掉“DOI: 10.…”一类附注（手册不要求著录），以免被当作标题或出版社 */
const dropDoi = s => String(s).replace(/[,，.。;；\s]*[［\[(（]?\bdoi\s*[:：]\s*10\.\d{4,9}\/[^\s,，;；。\]］)）]+[\]］)）]?/ig, '').trim() || String(s);
/** “原初文献，转引自二手文献”：拆成两部分（第8条） */
function splitFrom(s) {
  const t = String(s || '');
  const pm = t.match(/^(.+?)[，,。.\s]*[（(]\s*(?:转引自|转引于|轉引自)\s*[:：]?\s*(.+?)[）)]\s*[。.]?$/);
  if (pm && pm[1].length > 5) return { head: pm[1], tail: stripEnd(pm[2]) };
  const re = /转引自|转引于|轉引自|zitiert nach/g; let m;
  while ((m = re.exec(t))) {
    let depth = 0; for (const ch of t.slice(0, m.index)) { if (OPEN.includes(ch)) depth++; else if (CLOSE.includes(ch)) depth = Math.max(0, depth - 1); }
    const head = t.slice(0, m.index).replace(/[，,。.;；\s]+$/, ''), tail = stripEnd(t.slice(m.index + m[0].length).replace(/^[\s:：]+/, ''));
    if (!depth && head.length > 5 && tail.length > 3) return { head, tail };
  }
  return null;
}
/** 二手文献：能识别的按手册格式写，否则照原文 */
function fromText(tail) {
  let r = null; try { r = parseAny(tail); } catch (e) { r = null; }
  if (r && r.conf !== 'low' && T.TYPES[r.type] && root.CiteParse.saneCite(r, tail)) return stripEnd(U.toPlain(T.formatCitation(r.type, Object.assign({}, r.data, { lead: '' }), T.DEFAULT_OPTS).text));
  return tail;
}
function parseAny(text) {
  const st = parseStructured(text); if (st && st.length) return st[0];
  text = String(text || '').replace(/《[^《》]{2,30}》/g, m => { const t = m.replace(/(?<=[\u4e00-\u9fff])[ \u00a0\u3000]+(?=[\u4e00-\u9fff])/g, ''); return t !== m && root.CiteParse.canonJournal(t).known ? t : m; });   // 期刊名中从 PDF 复制带来的空格
  const sf = splitFrom(text);
  if (sf) {
    const r = parseAny(sf.head);
    if (r && r.conf !== 'low' && T.TYPES[r.type]) { r.data.transfer = fromText(sf.tail); return r; }
  }
  let s = dropDoi(clean(text));
  if (!s) return null;
  const { body: b1 } = stripNumber(s);
  const { lead, body: b2 } = stripLead(b1);
  const X5 = root.CiteParse, rem = X5.stripRemarks(b2), tail = hasCJK(rem.s.replace(/[（）]/g, '')) ? { s: rem.s, note: '' } : X5.tailNote(rem.s);
  let body = tail.s;
  const enBody = X5.enAccess && X5.enAccess(body, lead); if (enBody) body = enBody;
  const tryAll = [];
  if (GBT_RE.test(body)) tryAll.push(parseGBT);
  if (/[『「]/.test(body) || /^(大|最|.{1,6}(高|地|家|簡))(判|決)/.test(body)) tryAll.push(parseJP, X5.parseJPCaseFull, X5.parseJPMore);
  else if (/裁判所|大審院/.test(body)) tryAll.push(X5.parseJPCaseFull);
  if (hasCJK(body)) tryAll.push(parseGuidingRev, X5.parseCNForms, parseCase, parseLaw, parseLegacyCN, root.CiteParse.parseCNGeneric, X5.parseUN, X5.parseCNUrl, parseWebCN);
  else {
    const lg = X5.latinLang(body);
    tryAll.push(X5.parseENForms, X5.parseDEForms);
    if (lg === 'ru') tryAll.push(X5.parseRU); else if (lg === 'fr') tryAll.push(X5.parseFR); else if (lg === 'it') tryAll.push(X5.parseIT);
    else tryAll.push(X5.parseDEMore, parseDE, ...(lg === 'de' ? [] : [X5.parseENMore, parseEN]));   // 法文、意大利文、俄文不套用英文规则
  }
  let fallback = null;
  for (const fn of tryAll) {
    if (!fn) continue;
    let r = null;
    try { r = fn(body); } catch (e) { r = null; }
    if (!r) continue;
    r.data = r.data || {};
    for (const k of ['page', 'pin']) if (r.data[k]) { const pp = U.splitPlusPages(r.data[k]); if (pp.extra) { r.data[k] = pp.page; r.notes = (r.notes || []).concat(U.plusNote(pp.extra)); } }
    if (lead && !r.data.lead) r.data.lead = adaptLead(lead, T.TYPES[r.type].lang);
    r.via = r.via || { parseCase: '司法案例', parseLaw: '法律文件', parseLegacyCN: '中文引注', parseWebCN: '中文网络文献', parseUN: '联合国文件', parseCNUrl: '附有链接的引注' }[fn.name] || fn.name;
    r.notes = (r.notes || []).concat((r.leftovers || []).length ? ['以下内容未能归入字段：' + r.leftovers.join('；')] : [], rem.removed.length ? ['已去掉附注：' + rem.removed.join('；')] : []);
    if (tail.note && !r.data.note) r.data.note = tail.note;
    if (r.data.url && !T.TYPES[r.type].fields.some(f => f.k === 'url')) { r.notes.push(`已有纸质出版信息，链接没有写入（第50条）：${r.data.url}`); delete r.data.url; }
    if (r.conf !== 'low') return r;
    if (!fallback) fallback = r;   // 识别不完整的结果先留着，继续尝试其他规则
  }
  // 出处只写在附注里：载［出版物待核，链接路径显示为《投资者》第25辑］
  if (!fallback && rem.removed.length) {
    const b = findBook(body), k = rem.removed.join('').match(/《([^》]+)》\s*(第\s*\d+\s*(?:辑|卷|期))?/);
    if (b && k && /[：:]$/.test(body.slice(0, b.start).trim())) fallback = { type: 'cn_chapter', data: { authors: body.slice(0, b.start).replace(/[：:]\s*$/, '').trim(), title: b.inner, book: k[1], volume: k[2] || '', jikan: true }, conf: 'low', via: '中文引注', notes: ['出处取自附注，请核对：' + rem.removed.join('；')] };
  }
  return fallback;
}
function adaptLead(lead, lang) {
  const map = { zh: { See: '参见', 'Also see': '又见' }, en: { '参见': 'See', '又见': 'Also see', '另见': 'Also see', '见': '' } };
  if (map[lang] && lead in map[lang]) return map[lang][lead];
  return (T.LEADS[lang] || []).includes(lead) ? lead : '';
}
/** 无书名号的中文网络文献：××网站，https://…，2024年10月8日访问 */
function parseWebCN(s) {
  const segs = splitTop(stripEnd(s), '，,');
  const url = segs.find(x => /^https?:\/\//.test(x));
  if (!url) return null;
  const d = { url };
  const left = [];
  for (const g of segs) {
    if (g === url) continue;
    let m;
    if ((m = g.match(/^(.+?)\s*(?:最后)?访问$/)) || (m = g.match(/^(?:最后)?访问(?:日期|时间)?[:：]?\s*(.+)$/))) d.access = m[1];
    else if (!d.site) { const mm = g.match(/^(?:载)?(.+?)\s*(\d{4}\s*年\s*\d{1,2}\s*月\s*\d{1,2}\s*日)?$/); d.site = mm[1]; d.date = mm[2] || ''; }
    else left.push(g);
  }
  return { type: 'cn_web', data: d, conf: left.length ? 'low' : 'high', leftovers: left };
}

/* =================== 校对模式（不改变结构，逐项修正） =================== */
const NAT_LIST = '美|英|德|法|日|意|俄|苏|加|澳|韩|荷|奥|比|丹|西|葡|印|瑞士|瑞典|挪威|芬兰|巴西|以色列|古希腊|古罗马|新西兰|新加坡|爱尔兰|奥地利|西班牙|葡萄牙|意大利|加拿大|澳大利亚|荷兰|比利时|丹麦|波兰|匈牙利|捷克|希腊|墨西哥|阿根廷|南非|埃及|印度|泰国|越南|马来西亚|菲律宾|土耳其|伊朗|乌克兰|苏联|智利|秘鲁|哥伦比亚|罗马尼亚|保加利亚|塞尔维亚|克罗地亚|斯洛文尼亚|爱沙尼亚|拉脱维亚|立陶宛|冰岛|卢森堡|摩纳哥|巴基斯坦|孟加拉|斯里兰卡|尼泊尔|蒙古|朝鲜|印度尼西亚|缅甸|柬埔寨|老挝|沙特|伊拉克|叙利亚|约旦|黎巴嫩|肯尼亚|尼日利亚|埃塞俄比亚|古巴|委内瑞拉';
const DYN_LIST = [...P.DYNASTIES].sort((a, b) => b.length - a.length).join('|');
const CITY_LIST = '北京|上海|天津|重庆|广州|武汉|南京|杭州|长春|成都|西安|厦门|济南|长沙|郑州|沈阳|哈尔滨|台北|香港|桂林|福州|昆明|合肥|南昌|太原|兰州|石家庄|呼和浩特|乌鲁木齐|贵阳|南宁|海口|银川|西宁|拉萨|大连|青岛|深圳|苏州|开封|保定|湘潭|新北|台中|高雄|澳门';
function fixText(input, opts) {
  opts = Object.assign({}, T.DEFAULT_OPTS, opts || {});
  const changes = [];
  const note = (m, r) => { if (!changes.some(c => c.m === m)) changes.push({ m, r }); };
  let s = clean(input);
  // 保护网址
  const urls = [];
  s = s.replace(/https?:\/\/[^\s，。；、）)》”]+/g, u => { urls.push(u); return '\u0005' + (urls.length - 1) + '\u0006'; });
  const rep = (re, to, m, r) => { const t = s.replace(re, to); if (t !== s) { s = t; note(m, r); } };
  const jp = /[\u3040-\u30ff]|前掲|『/.test(s), zh = hasCJK(s.replace(/（注：.*）/g, '')) && !jp;
  if (zh) {
    rep(/^(参见|又见|另见|见)\s*[：:]\s*/, '$1', '引领词后不加冒号', '第8条');
    rep(/(?<![一-鿿])(?<![，,](?=详见第[\d一二三四五六七八九十]+[^，。；]{0,4}[页条段节章]))(详见|参看|参阅)(?=\S)/, '参见', '概括引用统一用“参见”', '第8条');
    rep(/载于/g, '载', '来源前标注“载”，不写“载于”', '第8条');
    rep(/(?<=[一-鿿）］a-zA-Z])(?<![编译合原校名专论遗])\s*著\s*[：:]?\s*(?=《)/g, '：', '原创作品作者后省略“著”字，作者与作品之间用冒号', '第25、27条');
    rep(/(?<=[一-鿿）］])(主编|编著|编译|编|整理|译注)(?=《)/g, '$1：', '作者（编者）与作品之间用冒号', '第25条');
    rep(new RegExp('[\\[【〔<〈(（]\\s*(' + NAT_LIST + ')\\s*[\\]】〕>〉)）]', 'g'), '［$1］', '外籍作者国籍用方括号［ ］标注', '第33条');
    rep(new RegExp('[\\[【〔［<〈(]\\s*(' + DYN_LIST + ')\\s*[\\]】〕］>〉)](?=[\\u4e00-\\u9fff])', 'g'), '（$1）', '古籍作者的朝代用圆括号（ ）标注', '第34条');
    rep(/［巴］/g, '［巴西］', '国籍“巴”可能引起歧义，应写“巴西”（请核实）', '第33条');
    rep(/(?<=[一-鿿])\s*[•・‧∙⋅.．]\s*(?=[一-鿿])/g, '·', '姓名、篇名之间的间隔号用中圆点“·”', '第33条');
    rep(/(?<=[一-鿿])\s*[•・‧∙⋅.．]\s*(?=[A-Z][.·•・])/g, '·', '姓名之间的间隔号用中圆点“·”', '第33条');
    rep(/([A-Z])\s*[·•・]\s*(?=[一-鿿])/g, '$1.', '中外文混用姓名中的首字母后加下脚点“.”', '第33条');
    // 书名号嵌套、并列书名号
    { let out = '', depth = 0; for (const ch of s) { if (ch === '《') { depth++; out += depth > 1 ? '〈' : '《'; } else if (ch === '》') { out += depth > 1 ? '〉' : '》'; depth = Math.max(0, depth - 1); } else out += ch; } if (out !== s) { s = out; note('书名号内的书名改用单书名号〈〉', '第37、67条'); } }
    rep(/》\s*、\s*《/g, '》《', '并列的书名号之间不加顿号', '第24条');
    rep(/《([^《》]+?)[（(](第[\d一二三四五六七八九十]+版|修订版|增订版|重排版)[）)]》/g, '《$1》（$2）', '版次括注于书名号之后', '第40条');
    rep(/（第([一二三四五六七八九十]+)版）/g, (m, n) => '（第' + U.cnToInt(n) + '版）', '版次一般用阿拉伯数字', '第39—40条');
    rep(/(?<=》)[（(]第1版[）)]|(?<=》)[（(]初版[）)]/g, '', '初版图书无须标明“初版”“第1版”', '第40条');
    // 出版信息
    rep(new RegExp('([，,]\\s*)(' + CITY_LIST + ')\\s*[:：]\\s*(?=[\\u4e00-\\u9fff]{2,}(出版|书局|书店|印书馆|社))', 'g'), '$1', '出版社之前不写所在城市', '第41条');
    rep(/(出版社|书局|书店|印书馆|出版公司|有限公司|出版集团)\s*[，,]\s*(\d{4})\s*(年)?\s*(版)?(?=[，,。；]|$)/g, (m, p, y) => p + y + '年版', '出版信息写作“出版社××年版”', '第41条');
    rep(/(出版社|书局|书店|印书馆|出版公司|有限公司|出版集团)(\d{4})(?:年)?(?!年|版|\d|月|重印|影印|重排|活字|刻本|抄本|石印|印本|修订|增订|自版)/g, '$1$2年版', '出版信息写作“出版社××年版”', '第41条');
    rep(/(\d{4})版(?=[，,。；]|$)/g, '$1年版', '出版信息写作“××年版”', '第41条');
    // 期刊卷期
    rep(/》\s*[，,]?\s*(\d{4})\s*[，,]?\s*[（(]\s*0*(\d+)\s*[)）]/g, '》$1年第$2期', '期刊出版信息写作“××年第×期”', '第43条');
    rep(/》\s*[，,]\s*(\d{4})\s*年\s*第?\s*0*(\d+)\s*期/g, '》$1年第$2期', '期刊名称与年份之间不加逗号', '第43条');
    rep(/(?<=》\d{4})年\s*0*(\d+)\s*期/g, '年第$1期', '期刊出版信息写作“××年第×期”', '第43条');
    rep(/年第0+(\d+)期/g, '年第$1期', '期号前不加“0”', '第43条');
    rep(/(第\d+期)\s*(第[\d\-、]+页)/g, '$1，$2', '期号与页码之间用逗号', '第25条');
    rep(/第\s*0+(\d+)\s*版(?=[，,。；]|$)/g, '第$1版', '报纸版面序号前不加“0”', '第45条');
    // 页码
    rep(/第\s*(\d+)\s*[—–~～－至]\s*(\d+)\s*页/g, '第$1-$2页', '连续页码用短横线“-”连接', '第48条');
    rep(/第(\d+)页\s*[、，,]\s*第(\d+)页/g, '第$1、$2页', '“第”和“页”只写一次', '第48条');
    rep(/第(\d+)、(\d+)页/g, (m, a, b) => (+b === +a + 1 ? '第' + a + '-' + b + '页' : m), '连续两页也用“-”连接', '第48条');
    rep(/[，,]\s*[Pp]{1,2}\s*\.?\s*(\d+(?:\s*[-–—~]\s*\d+)?)(?=\s*[。；]?$|[；;])/g, (m, p) => '，第' + p.replace(/\s*[-–—~]\s*/, '-') + '页', '中文文献页码写作“第×页”', '第48条');
    rep(/[，,]\s*(\d+(?:-\d+)?)\s*页(?=[。；]|$)/g, '，第$1页', '页码写作“第×页”', '第48条');
    // 网络文献
    if (urls.length) rep(/[，,]?\s*[（(\[【]?\s*(?:最后)?(?:访问|浏览|查阅|检索|引用)(?:日期|时间)?\s*[:：为]?\s*(\d{4})\s*[-./年]\s*(\d{1,2})\s*[-./月]\s*(\d{1,2})\s*日?\s*[）)\]】]?/g, (m, y, mo, d) => '，' + y + '年' + (+mo) + '月' + (+d) + '日访问', '访问日期写作“×年×月×日访问”，不写“最后访问”', '第54条');
    rep(/最后访问/g, '访问', '不写“最后访问”', '第54条');
    // 法律文件
    if (opts.stripPRC !== false) rep(/《中华人民共和国([^《》〈〉]{2,30}?(?:法|法典|条例|修正案)(?:（[^）]*）)?)》/g, '《$1》', '法律名称中的“中华人民共和国”可以省略', '第67条');
    rep(/《([^《》]+?)》\s*(\(|（)(试行|草案|修订草案|修正草案)(\)|）)/g, '《$1（$3）》', '“试行”“草案”括注于书名号内', '第67条');
    rep(/([一-鿿]{1,8})\s*[\[［【(（]\s*(\d{2,4})\s*[\]］】)）]\s*(\d+)\s*号/g, '$1〔$2〕$3号', '发文字号中的年份用六角括号〔〕', '第74条');
    {
      const t = s.replace(/(》|^)(第[^，。；,;]*?(?:条|款|项|目)(?:之[一二三四五六七八九十]+)?(?:[、和及]第[^，。；,;]*?(?:条|款|项|目))*)/g, (m, a, b) => a + T.normArticle(b));
      if (t !== s) { s = t; note('法条序数采用阿拉伯数字，省略项序号的括号', '第70条'); }
    }
    // 案号
    if (/(法院|判决书|裁定书|调解书)/.test(s)) {
      rep(/[\[【〔［(]\s*(\d{4})\s*[\]】〕］)](?=\s*[一-鿿][一-鿿\d]{0,20}?\d+\s*号)/g, '（$1）', '案号中的年份用圆括号（ ）', '第89条');
      rep(/([一-鿿])0+(\d+号)/g, '$1$2', '案件编号开头的“0”可以不写', '第89条');
      rep(/(?<=（\d{4}）[一-鿿\d]{1,20}?)\s+(?=\d+号)/g, '', '案号中不留空格', '第89条');
    }
    // 再次引用
    rep(/^同上注\s*[\[［〔【(（]?\s*(\d+)\s*[\]］〕】)）]?/, (m, n) => '同前注' + U.refMark(+n, opts.noteStyle), '“同上注”不加序号，有序号的写“同前注〔×〕”', '第13条');
    rep(/^同上(?:书|文|引)?(?=[，,。]|$)/, '同上注', '前后紧邻的相同文献写“同上注”', '第13条');
    rep(/^(?:前引|前揭|同前引|前注|同前|参见前注|见前注)\s*(?:注\s*)?[\[［〔【(（]?\s*(\d+)\s*[\]］〕】)）]?\s*[，,]?/, (m, n) => '同前注' + U.refMark(+n, opts.noteStyle) + '，', '再次引用写作“同前注〔×〕”', '第13条');
    s = s.replace(/^(同前注[^，。]*)，\s*(?=[。.]?$)/, '$1');   // 后面没有页码等内容时不留逗号
    rep(/同前注\s*[\[［【(（]\s*(\d+)\s*[\]］】)）]/g, (m, n) => '同前注' + U.refMark(+n, opts.noteStyle), '前注序号与编号样式保持一致', '第13条');
    // 标点
    const t = cnText(s.replace(/\u0005\d+\u0006/g, x => x));
    if (t !== s) { s = t; note('中文语境下使用全角标点；破折号、引号等符号规范化', '第24条'); }
    rep(/([（(]\s*[一二三四五六七八九十]+\s*[）)])\s*、/g, '$1', '序数括号后不加顿号', '第24条');
  }
  // 英文部分
  rep(/\bpp\.\s*/g, 'p. ', '页码为复数也用p.，不用pp.', '第107条');
  rep(/\bp\.(?=\d)/g, 'p. ', 'p.与页码之间空一格', '第107条');
  if (!zh && !jp) rep(/\b(\d+)\s*[–—]\s*(\d+)\b/g, '$1-$2', '页码区间用短横线“-”', '第107条');
  rep(/\bId\.(?=,|\s|$)/g, 'Ibid.', '紧邻的相同文献用“Ibid.”', '第101条');
  rep(/\bIbid(?!\.)/g, 'Ibid.', 'Ibid.后加实心点', '第101条');
  rep(/\bet al(?![.\w])/g, 'et al.', 'et al.后加实心点', '第102条');
  rep(/\b(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{1,2}),\s+(\d{4})/g, '$2 $1 $3', '英文日期采用“日 月 年”格式', '第106条');
  rep(/\s+vs?\.?\s+(?=[A-Z])/g, ' v. ', '案例名称中原、被告之间用“v.”', '第112条');
  if (!zh) {
    for (const k in U.JOURNAL_ABBR) if (s.includes(' ' + k + ' ')) { s = s.replace(' ' + k + ' ', ' ' + U.JOURNAL_ABBR[k] + ' '); note(`期刊名缩写“${k}”已展开为全称`, '第97条'); }
  }
  // 结尾标点
  s = s.replace(/\u0005(\d+)\u0006/g, (m, i) => urls[+i]);
  const plainEnd = s.replace(/[\s]+$/, '');
  if (zh && !/[。？！]$/.test(plainEnd) && !/[.]$/.test(plainEnd)) { s = plainEnd.replace(/[，,；;]$/, '') + '。'; note('引注以句号结尾', '第25条'); }
  else if (zh && /[一-鿿》）”页版]\.$/.test(plainEnd)) { s = plainEnd.slice(0, -1) + '。'; note('中文引注以中文句号结尾', '第24条'); }
  else if (jp && !/[。？！.]$/.test(plainEnd)) { s = plainEnd.replace(/[，,；;]$/, '') + '。'; }
  else if (!zh && !jp && !/[.?!。）]$/.test(plainEnd)) { s = plainEnd.replace(/[,;]$/, '') + '.'; note('英文引注以实心点结尾', '第102条'); }
  return { text: s, changes };
}

/* =================== 再次引用（第13、101、122、128、134、150条） =================== */
function keyOf(type, d) {
  const norm = x => clean(x).toLowerCase().replace(/[\s《》〈〉“”"'‘’「」『』*_，,。.:：；;！!？?\-—（）()［］\[\]·]/g, '');
  const t = T.TYPES[type]; if (!t) return null;
  // 外文法规、案例（第101条第2款）：按名称认定同一文献
  if (!t.lit) return t.lang !== 'zh' && /^(law|case)$/.test(t.cat) && clean(d.name || d.caseName) ? t.lang + '|' + type + '|' + norm(d.name || d.caseName) + '|' + norm(d.number || d.cite || d.no || '') : null;
  const title = d.title || d.name || d.work || '';
  if (!clean(title)) return null;
  return t.lang + '|' + norm(d.authors || d.reporter || '') + '|' + norm(title);
}
function mainTitle(t) {
  const s = clean(t);
  const m = s.match(/^(.+?)(?:——|—|：|:\s)/);
  return m && m[1].length >= 2 ? m[1].replace(/[？?]$/, '？') : s;
}
/** 再次引用的略写。ctx：{ sameName: 同姓氏有不同的人, manyWorks: 同一作者有多篇文献 }（第101条） */
function shortCite(type, d, refNo, opts, isIbid, ctx) {
  const t = T.TYPES[type];
  const lang = t.lang;
  ctx = ctx || {};
  const ref = U.refMark(refNo, opts.noteStyle);
  if (lang === 'zh') {
    const pg = U.pagesCN(d.page);
    if (isIbid) return '同上注' + (pg ? '，' + pg : '') + '。';
    if (t.lit === 'report') return '同前注' + ref + '，' + (clean(d.reporter) ? cnText(d.reporter) + '：' : '') + '《' + U.cnTitle(d.title) + '》' + (pg ? '，' + pg : '') + '。';
    const au = P.shortCNPeople(d.authors);
    let part;
    if (opts.shortStyle === 'kind' && au) part = au + (t.lit === 'book' ? '书' : '文');
    else part = (au ? au + '：' : '') + '《' + U.cnTitle(mainTitle(d.title)) + '》';
    return '同前注' + ref + '，' + part + (pg ? '，' + pg : '') + '。';
  }
  const people = P.parseWesternPeople(d.authors);
  if (lang === 'en') {
    const pin = U.pagesEN(type === 'en_article' ? d.pin : type === 'en_statute' ? d.section : type === 'en_case' ? d.pin : d.page);
    const pg = pin ? (/^\d/.test(pin) && !/^en_(statute|case)$/.test(type) ? 'p. ' + pin : pin) : '';
    if (isIbid) return 'Ibid.' + (pg ? ', ' + pg + '.' : '');
    if (type === 'en_statute') {   // 第101条第2款：只写名称；第一次出现时标了首字母缩写的，只写缩写
      const ab = (clean(d.name).match(/\(([A-Z][A-Za-z]{1,10})\)\s*$/) || [])[1];
      return (ab || clean(d.name).replace(/^The\s+/, '')) + (clean(d.section) ? ', ' + clean(d.section).replace(/^Art\.\s*/, 'art. ') : '') + '.';
    }
    if (type === 'en_case' || type === 'en_intlcase') return U.ital(clean(d.name)) + (pg ? ', ' + pg : '') + '.';
    const sn = people.list.map(x => (ctx.sameName ? x : P.surname(x)));
    const au = sn.length > 2 || people.etal ? sn[0] + ' et al.' : sn.join(' & ');
    const ttl = !au || ctx.manyWorks ? U.ital(mainTitle(d.title)) + ', ' : '';
    return (au ? au + ', ' : '') + ttl + 'supra note ' + refNo + (pg ? ', ' + pg : '') + '.';
  }
  if (lang === 'ja') {
    const pg = clean(d.page) ? clean(d.page) + '頁' : '';
    if (isIbid) return (t.lit === 'book' ? '同書' : '同論文') + pg + '。';
    return clean(d.authors).split(/[＝、]/)[0] + '・前掲注' + ref + pg + '。';
  }
  if (lang === 'de') {   // 第128条：Roxin (Fn. 19), S. 101.；评注：Schwab, in Münchener Kommentar BGB (Fn. 5), § 817 Rn. 9.
    const sn = people.list.map(P.surname).join('/');
    const loc = clean(d.page) ? (/^\d/.test(clean(d.page)) ? 'S. ' + U.normRange(clean(d.page)) : clean(d.page)) : '';
    const head = (sn || clean(d.title)) + (type === 'de_commentary' && clean(d.work) ? ', in ' + clean(d.work) : '');
    return head + ' (Fn. ' + refNo + ')' + (loc ? ', ' + loc : '') + '.';
  }
  if (lang === 'fr' || lang === 'it') {   // 第122、134条
    const n = people.list[0] || '';
    const ini = n ? n.split(/\s+/)[0].charAt(0) + '. ' + P.surname(n) : '';
    if (isIbid) return 'Ibid.' + (clean(d.page) ? ', ' + U.pagesEN(d.page) + '.' : '');
    return [ini, U.ital(mainTitle(d.title)), lang === 'fr' ? 'op. cit.' : 'cit.', U.pagesEN(d.page)].filter(Boolean).join(', ') + '.';
  }
  if (lang === 'ru') {   // 第142条：См. прим. 6. Жалинский книги. С. 88.
    const sn = people.list.map(P.surname).join(', ');
    const pg = clean(d.page) ? 'С. ' + U.normRange(clean(d.page).replace(/^[сcСC]\.\s*/, '')) + '.' : '';
    return ['См. прим. ' + refNo + '.', (sn ? sn + ' ' : '') + (t.lit === 'book' ? 'книги' : 'статьи') + '.', pg].filter(Boolean).join(' ');
  }
  return null;
}

/* =================== 批量处理 =================== */
function joinParts(parts) {
  // 第10条：各条文献结尾的分号使用该语种符号，结尾句号使用最后一条文献语种的符号
  let out = '';
  parts.forEach((p, i) => {
    let t = p.text;
    const last = i === parts.length - 1;
    const isZh = p.lang === 'zh' || p.lang === 'ja';
    if (!last && p.gid && p.gid === parts[i + 1].gid) {   // 同一条混合脚注中的各段：保留各自的句末标点
      if (/[.)]$/.test(U.toPlain(t)) || (!isZh && /^[A-Za-z]/.test(U.toPlain(parts[i + 1].text)))) t += ' ';
    } else if (!last) {
      t = t.replace(/(?:[。]|(?<!\b(?:al|ed|eds|Inc|Co|Ltd|v|No|p|cit|Ibid|op|Aufl|Hrsg|u\.a|S|dir|éd))\.)(\u0002?)$/, '$1');
      t = t.replace(/[\s]+$/, '') + (isZh ? '；' : '; ');
    }
    out += t;
  });
  return out;
}
function processBatch(text, opts) {
  opts = Object.assign({}, T.DEFAULT_OPTS, opts || {});
  const mode = opts.mode || 'smart';
  const items = [];
  const st = parseStructured(text);
  let lines;
  if (st && st.length) lines = st.map(r => ({ structured: r }));
  else lines = String(text || '').split(/\r?\n/).map(clean).filter(Boolean).map(l => ({ line: l }));
  const seen = new Map();   // key -> 首次出现的注号
  const bySur = new Map();   // 外文作者姓氏 -> { names: Set, works: Set }
  const surOf = (type, d) => (T.TYPES[type].lang === 'zh' || T.TYPES[type].lang === 'ja' ? [] : P.parseWesternPeople(d.authors).list);
  const noteAuthors = (type, d) => { const k = keyOf(type, d); for (const n of surOf(type, d)) { const s = P.surname(n), r = bySur.get(s) || { names: new Set(), works: new Set() }; r.names.add(n); if (k) r.works.add(k); bySur.set(s, r); } };
  const authorCtx = (type, d) => { const ns = surOf(type, d).map(n => bySur.get(P.surname(n))).filter(Boolean); return { sameName: ns.some(r => r.names.size > 1), manyWorks: ns.some(r => r.works.size > 1) }; };
  let prevKey = null;
  let idx = 0;
  for (const L of lines) {
    idx++;
    let num = null, rawParts, input;
    if (L.structured) { input = L.structured.via + ' 记录'; rawParts = [{ parsed: L.structured, raw: '' }]; }
    else {
      input = L.line;
      const sn = stripNumber(L.line); num = sn.num;
      rawParts = splitTop(sn.body, '；;').map(raw => ({ raw }));
    }
    const n = opts.keepNum && num ? num : (opts.start || 1) + idx - 1;
    const parts = [];
    const citePart = (parsed, raw, okey, over, pre) => {
      const r = T.formatCitation(parsed.type, parsed.data, opts);
      return { via: 'parse', parser: parsed.via, type: parsed.type, data: parsed.data, text: (pre || '') + r.text, pre: pre || '', lang: r.lang, warns: r.warns, notes: parsed.notes || [], raw, okey, over };
    };
    const manualPart = (over, raw, okey) => ({ via: 'fix', manual: true, text: over.text, lang: hasCJK(over.text) ? 'zh' : 'en', changes: [], notes: [], raw, okey, over });
    let gid = 0;
    /** 说明与引注混合：说明原样保留，引注逐条处理 */
    const pushSegs = (segs, rootKey, rootOver) => {
      gid++;
      for (const g of segs) {
        const src = g.kind === 'cite' ? g.src : g.text, o2 = (opts.overrides && opts.overrides.get(src)) || null;
        let p;
        if (o2 && o2.text != null) p = manualPart(o2, src, src);
        else if (o2 && T.TYPES[o2.type]) p = citePart(o2, src, src, o2, root.CiteParse.tidyText(g.pre));
        else if (g.kind === 'text') p = { via: 'text', text: root.CiteParse.tidyText(g.text), lang: hasCJK(g.text) ? 'zh' : 'en', changes: [], notes: [], raw: src, okey: src };
        else {
          const parsed = root.CiteParse.parseCite(src);
          if (parsed && g.court && !parsed.data.court) { p = citePart(Object.assign({}, parsed, { data: Object.assign({}, parsed.data, { court: g.court }) }), src, src, null, ''); const noC = T.formatCitation(parsed.type, Object.assign({}, parsed.data, { court: '' }), opts); p.text = g.pre + stripEnd(noC.text); p.pre = g.pre; }
          else if (parsed) p = citePart(parsed, src, src, null, root.CiteParse.tidyText(g.pre));
          else { const fx = fixText(src, opts); p = { via: 'fix', text: (g.pre || '') + fx.text, pre: g.pre || '', lang: hasCJK(fx.text) ? 'zh' : 'en', changes: fx.changes, notes: [], raw: src, okey: src }; }
        }
        if (g.open) p.text = stripEnd(p.text);
        parts.push(Object.assign(p, { gid, rootKey, rootOver: rootOver || null }));
      }
    };
    for (const rp of rawParts) {
      // 采用的修改（手动编辑、AI、联网结果）：按原文查找；题录记录没有原文，按内容查找
      const okey = rp.raw || (rp.parsed ? '\u0005' + JSON.stringify([rp.parsed.type, rp.parsed.data]) : '');
      const over = (opts.overrides && okey && opts.overrides.get(okey)) || null;
      if (over && over.text != null) {   // 直接改写的文字
        parts.push(manualPart(over, rp.raw, okey));
        continue;
      }
      if (over && over.segs) { pushSegs(over.segs, okey, over); continue; }
      let parsed = over || rp.parsed || null;
      if (!parsed && mode === 'smart') parsed = parseAny(rp.raw);
      const usable = parsed && (over || (parsed.conf !== 'low' && (rp.parsed || root.CiteParse.saneCite(parsed, rp.raw)))) && T.TYPES[parsed.type];
      const segs = !usable && mode === 'smart' && rp.raw ? root.CiteParse.segmentNote(rp.raw) : null;
      if (segs) pushSegs(segs, okey);
      else if (usable) parts.push(citePart(parsed, rp.raw, okey, over));
      else {
        const fx = fixText(rp.raw, opts);
        parts.push({ via: 'fix', text: fx.text, lang: hasCJK(fx.text) ? 'zh' : 'en', changes: fx.changes, notes: parsed && parsed.conf === 'low' ? ['识别结果不完整，已改用保守校对：' + (parsed.leftovers || []).join('；')] : [], raw: rp.raw, okey, low: parsed && T.TYPES[parsed.type] ? { type: parsed.type, data: parsed.data } : null });
      }
    }
    // 再次引用
    let ibidApplied = false;
    if (opts.recite) {
      parts.forEach(p => { if (p.via === 'parse') noteAuthors(p.type, p.data); });
      parts.forEach(p => {
        if (p.via !== 'parse') return;
        const k = keyOf(p.type, p.data);
        if (!k) return;
        if (seen.has(k)) {
          const isIbid = opts.ibid !== false && parts.length === 1 && prevKey === k;
          const sc = shortCite(p.type, Object.assign({}, p.data), seen.get(k), opts, isIbid, authorCtx(p.type, p.data));
          if (sc) {
            p.full = p.text;
            p.text = (p.pre || '') + (p.data.lead && !isIbid && T.TYPES[p.type].lang === 'zh' ? p.data.lead : '') + sc;
            p.short = true; ibidApplied = ibidApplied || isIbid;
          }
        } else seen.set(k, n);
      });
    }
    const keys = parts.map(p => (p.via === 'parse' ? keyOf(p.type, p.data) : null));
    prevKey = parts.length === 1 ? keys[0] : null;
    const out = joinParts(parts);
    items.push({ idx, n, num, input, text: out, plain: U.toPlain(out), html: U.toHTML(out), parts, changed: U.toPlain(out) !== input.replace(/^(?:注\s*)?[\[［〔【(（]?\s*\d{1,4}\s*[\]］〕】)）.．、]?\s*/, '') });
  }
  return items;
}

/* =================== 参考文献（第22条） =================== */
const CAT_LABEL = { book: '著作', article: '论文', web: '网络文献', law: '法律文件', case: '司法案例', other: '其他文献' };
const CAT_ORDER = ['book', 'article', 'web', 'law', 'case', 'other'];
let collator;
try { collator = new Intl.Collator('zh-Hans-CN-u-co-pinyin'); } catch (e) { collator = { compare: (a, b) => (a < b ? -1 : a > b ? 1 : 0) }; }
function sortKey(type, d) {
  const t = T.TYPES[type];
  if (t.lang === 'zh') { const p = P.parseCNPeople(d.authors || d.reporter || d.organ || ''); const ttl = U.toPlain(stripBook(d.title || d.name || d.caseName || d.site || d.account || '')); return (p.list[0] ? p.list[0].name : ttl || '\uffff' + (d.url || '')) + '\u0000' + ttl; }   // 只有网址的排在最后
  const p = P.parseWesternPeople(d.authors || '');
  return (p.list[0] ? P.surname(p.list[0]) : d.title || d.name || d.site ? '' : '\uffff') + '\u0000' + (d.title || d.name || d.url || '');
}
function bibliography(entries, opts) {
  opts = Object.assign({}, T.DEFAULT_OPTS, opts || {});
  const by = opts.bibGroup || 'lang';
  const rows = entries.filter(e => T.TYPES[e.type]).map(e => {
    const t = T.TYPES[e.type];
    if (e.src) {   // 没有识别的条目：照原文列出，不用推测的字段
      const raw = stripEnd(stripLead(stripNumber(e.src).body).body), zh = hasCJK(raw.replace(/https?:\/\/\S+/g, '').replace(/\d{4}年\d{1,2}月\d{1,2}日(?:最后)?访问/, ''));
      return { type: e.type, lang: zh ? 'zh' : 'en', cat: 'other', text: raw + (zh ? '。' : '.'), key: '\uffff' + raw, year: '', raw: true };
    }
    const d = Object.assign({}, e.data, { lead: '', page: '', pin: '', note: '', intro: '', transfer: '', loc: t.lang === 'zh' ? e.data.loc : '' });
    if (t.cat === 'law') { d.article = ''; d.section = ''; }
    if (e.type === 'cn_undoc' && d.loc) d.loc = String(d.loc).split(/[，,]/).filter(x => !/^第.+[页段条节章]$|^原则|^\d+(?:-\d+)?$/.test(x.trim())).join('，');
    const r = T.formatCitation(e.type, d, opts);
    return { type: e.type, lang: t.lang, cat: t.cat, text: r.text, key: sortKey(e.type, e.data), year: yearOf(e.data.year || e.data.date || '') };
  });
  const uniq = []; const seenT = new Set();
  for (const r of rows) { const k = U.toPlain(r.text); if (!seenT.has(k)) { seenT.add(k); uniq.push(r); } }
  // 分组：按语种、按类别，或两者交叉（一级 / 二级）
  const LANGS = ['中文文献', '英文文献', '日文文献', '其他外文文献'];
  const langOf = r => (r.lang === 'zh' ? LANGS[0] : r.lang === 'en' ? LANGS[1] : r.lang === 'ja' ? LANGS[2] : LANGS[3]);
  const catOf = r => CAT_LABEL[r.cat] || CAT_LABEL.other;
  const CATS = CAT_ORDER.map(c => CAT_LABEL[c]);
  // 平铺：中文论文、中文著作、…、英文论文、英文著作……
  const FLAT_CATS = ['论文', '著作'].concat(CATS.filter(c => c !== '论文' && c !== '著作'));
  const flatOf = r => langOf(r).replace(/文献$/, '') + catOf(r);
  const FLATS = LANGS.flatMap(l => FLAT_CATS.map(c => l.replace(/文献$/, '') + c));
  const levels = { lang: [[langOf, LANGS]], cat: [[catOf, CATS]], catlang: [[catOf, CATS], [langOf, LANGS]], langcat: [[langOf, LANGS], [catOf, CATS]], flat: [[flatOf, FLATS]], none: [] }[by] || [[langOf, LANGS]];
  // 同一组内有多个语种时：中文在前，其次英文、日文、其他外文
  const LR = { zh: 0, en: 1, ja: 2 }, lr = r => (r.lang in LR ? LR[r.lang] : 3);
  const sortList = list => {
    if (opts.bibSort === 'year') list.sort((a, b) => lr(a) - lr(b) || (a.year || '9999').localeCompare(b.year || '9999') || collator.compare(a.key, b.key));
    else list.sort((a, b) => lr(a) - lr(b) || (a.lang === 'zh' && b.lang === 'zh' ? collator.compare(a.key, b.key) : a.key.localeCompare(b.key)));
    return list;
  };
  if (!levels.length) return uniq.length ? [{ group: '', sub: '', items: sortList(uniq) }] : [];
  const [f1, o1] = levels[0], second = levels[1];
  const out = [];
  for (const g of o1) {
    const inG = uniq.filter(r => f1(r) === g);
    if (!inG.length) continue;
    if (!second) { out.push({ group: g, sub: '', items: sortList(inG) }); continue; }
    const [f2, o2] = second;
    for (const sg of o2) { const inS = inG.filter(r => f2(r) === sg); if (inS.length) out.push({ group: g, sub: sg, items: sortList(inS) }); }
  }
  return out;
}

root.CiteParse = { findBook, splitNote, parseAny, parseGBT, parseLegacyCN, parseLaw, parseCase, parseEN, parseJP, parseStructured, fixText, processBatch, bibliography, shortCite, keyOf, splitTop, stripNumber, stripLead, splitFrom, fromText, dropDoi, guessSite, CAT_LABEL };
if (typeof module !== 'undefined' && module.exports) module.exports = { U: root.CiteUtil, P: root.CitePeople, T: root.CiteTypes, X: root.CiteParse };
})(typeof globalThis !== 'undefined' ? globalThis : this);
