/* ==========================================================
 * 核心模块（五·补二）：更多写法的识别
 * 整理者附注、德文期刊与评注、日文期刊、OSCOLA 图书与文集、带起止页的英文期刊
 * ========================================================== */
(function (root) {
'use strict';
const U = root.CiteUtil, X = root.CiteParse;
const { clean, hasCJK } = U;

/* ---------- 整理者附注：（知网题录已核）、［卷期待核］、（指导教授：×××）等 ---------- */
const REMARK = /待核|待考|待补|待查|待确认|已核|未核|核对|核实|核實|存疑|见页面|指导(?:教授|老师|教师)|指導(?:教授|老師|教師)/;
const PAIRS = { '（': '）', '(': ')', '［': '］', '[': ']', '【': '】' };
const QUOTES = { '《': '》', '〈': '〉', '「': '」', '『': '』', '“': '”', '‘': '’' };
/** 去掉书名号、引号之外的附注；返回 { s, removed } */
function stripRemarks(text) {
  let out = '', i = 0; const removed = [], stack = [];
  const s = String(text);
  while (i < s.length) {
    const ch = s[i];
    if (!stack.length && PAIRS[ch]) {
      let depth = 0, j = i;
      for (; j < s.length; j++) { if (s[j] === ch) depth++; else if (s[j] === PAIRS[ch] && --depth === 0) break; }
      if (j < s.length) {
        const inner = s.slice(i + 1, j);
        if (hasCJK(inner) && REMARK.test(inner)) { removed.push(inner); out = out.replace(/\s+$/, ''); i = j + 1; continue; }
      }
    }
    if (QUOTES[ch] && ch !== '‘') stack.push(QUOTES[ch]);
    else if (stack.length && ch === stack[stack.length - 1]) stack.pop();
    out += ch; i++;
  }
  if (!removed.length) return { s, removed };
  out = out.replace(/([。.])[。.]+$/, '$1').replace(/[，,、；;：:\s]*(?:[，,]\s*[载載]于?)\s*(?=[。.]?$)/, '').replace(/[，,、；;：:\s]+(?=[。.]?$)/, '').trim();
  return { s: out, removed };
}
/** 外文引注末尾全角括号中的说明：移到补充说明 */
function tailNote(s) {
  const m = s.match(/^(.+?)\s*（([^（）]*)）\s*[.。]?$/);
  return m && !hasCJK(m[2].replace(/[（）§]/g, '')) ? { s: m[1], note: '(' + m[2].trim() + ')' } : { s, note: '' };
}
const range = s => String(s || '').replace(/\s*[-–—~～]+\s*/g, '-');

/* ---------- 德文 ---------- */
const DE_JOURNALS = new Set(('ZHR ZIP NZG AG GmbHR GmbH-Rundschau NJW NJW-RR JZ DB BB WM DStR EWiR RNotZ ZGR WuB ZStW AcP RabelsZ NVwZ DÖV DVBl AöR JuS JA Jura JURA MDR NStZ StV GA KritV KJ ZRP ZfPW ZBB ZVglRWiss EuZW EuR EuGRZ VersR FamRZ NZA RdA ZfA BKR CR MMR GRUR JR Rpfleger DNotZ NotBZ MittBayNot StuW FR IStR VerwArch ARSP ZaöRV ZInsO NZI KTS WRP K&R ZUM ZD DuD NuR ZUR UPR NZBau BauR ZfBR NZM WuM ZMR SGb VSSR ZfRV JBl ÖJZ SJZ ZSR AJP ZBJV RIW IPRax ECFR ZEuP GPR Konzern|Der_Konzern|Der_Staat|Die_Verwaltung|Rechtstheorie|Die_Bank').split(/[\s|]+/).map(x => x.replace(/_/g, ' ')));
const deWords = s => (s.match(/(?:^|\s)(?:der|die|das|des|dem|den|und|beim|bei|zum|zur|im|am|von|vom|für|nach|eine[rsnm]?|über|gegen|auf)(?=\s|$)/g) || []).length;
const isGerman = s => /[äöüßÄÖÜ]/.test(s) ? deWords(s) >= 1 || /(ung|keit|heit|recht|schaft)\w{0,3}\b/.test(s) : deWords(s) >= 2;
function deHead(head) {
  const chunks = head.split(/,\s+/);
  if (chunks.length < 2) return { authors: '', title: head };
  const name = /^(?:(?:Prof\.|Dr\.)\s+)*\p{Lu}[\p{L}.'’\-]*(?:\s+(?:von|van|de|zu|der|&|\/)?\s*\p{Lu}[\p{L}.'’\-]*){1,7}$/u;
  return name.test(chunks[0].replace(/\s*[&\/]\s*/g, ' ')) ? { authors: chunks[0], title: chunks.slice(1).join(', ') } : { authors: '', title: head };
}
function parseDEMore(s0) {
  const s = clean(s0).replace(/\.$/, '');
  let m;
  // 期刊：…, ZHR 167 (2003), 1–7 ／ …, ZIP 2004, 145–156 ／ …, Der Konzern 2006, 338 f.
  if ((m = s.match(/^(.+),\s+([\p{Lu}][\p{L}.&\- ]{0,30}?)\s+(?:(\d{1,3})\s+\((\d{4})\)|(\d{4})),\s+(?:S\.\s*)?(\d+(?:\s*[-–—]\s*\d+)?(?:\s*f{1,2}\.?)?)$/u)) && (DE_JOURNALS.has(m[2]) || isGerman(m[1]))) {
    const h = deHead(m[1]);
    return { type: 'de_article', data: { authors: h.authors, title: h.title, journal: m[2], volume: m[3] || '', year: m[4] || m[5], page: range(m[6]).replace(/(\sf{1,2})$/, '$1.') }, conf: 'high', via: '德文期刊' };
  }
  // WuB 等活页期刊：…, WuB II A § 202 AktG 1.06
  if ((m = s.match(/^(.+),\s+(WuB|LM|EzA|AP)\s+((?:[IVX]+\s+[A-Z]\s+)?§.+)$/))) {
    const h = deHead(m[1]);
    return { type: 'de_article', data: { authors: h.authors, title: h.title, journal: m[2], page: m[3] }, conf: 'mid', via: '德文期刊', notes: ['没有找到年份，请补充'] };
  }
  // 评注：Lieder, in: Bürgers/Lieder, AktG, 6. Aufl. 2024, § 189
  if ((m = s.match(/^(?:([^:：]{3,40}(?:literatur|Kommentar\w*))\s*:\s*)?(\p{Lu}[\p{L}.\s\-\/]{1,40}?),\s+in:\s+(.+?),\s+(\d+)\.\s*Aufl\.(?:\s*(\d{4}))?(?:,\s+(.+))?$/u)))
    return { type: 'de_commentary', data: { authors: m[2], work: m[3], edition: m[4], year: m[5] || '', page: m[6] || '' }, conf: 'mid', via: '德文评注', notes: (m[1] ? [`已去掉开头的“${m[1]}”`] : []).concat(['没有找到出版社' + (m[5] ? '' : '、年份') + '，请补充']) };
  // 图书、学位论文：…, Dissertation, Peter Lang 2015, 494 S. ／ …, ×× Bd. 125, Tübingen: Mohr Siebeck
  const segs = s.split(/,\s+/), notes = [];
  if (segs.length >= 3 && (/(?:^|, )Diss(?:ertation|\.)/.test(s) || /\bBd\.\s*\d+/.test(s) || /\d\s*S$/.test(s)) && isGerman(s)) {
    const last = () => segs[segs.length - 1] || '';
    const d = { title: '', authors: '', publisher: '', year: '' };
    if (/^(?:[IVXLC]+\s*\+\s*)?\d+\s*S\.?$/.test(last())) notes.push(`已去掉总页数“${segs.pop()}”`);
    if (/^\d{4}$/.test(last())) d.year = segs.pop();
    if ((m = last().match(/^(\p{Lu}[\p{L}\/ .]+?):\s*(.+?)(?:\s+(\d{4}))?$/u)) && !/Bd\./.test(last())) { segs.pop(); d.publisher = m[2]; d.year = d.year || m[3] || ''; notes.push(`已删除出版地“${m[1]}”（第123条示例不标出版地）`); }
    else if ((m = last().match(/^([^\d]+?)\s+(\d{4})$/))) { segs.pop(); d.publisher = m[1]; d.year = m[2]; }
    while (segs.length > 2 && (/^Diss(?:ertation|\.)/.test(last()) || /\bBd\.\s*\d+$/.test(last()))) { const x = segs.pop(); notes.push(/^Diss/.test(x) ? `已去掉“${x}”：论文已出版，按图书著录` : `已去掉丛书信息“${x}”，一般省略丛书名`); }
    if (d.publisher && segs.length >= 2) {
      const h = deHead(segs.join(', '));
      if (h.authors) return { type: 'de_book', data: Object.assign(d, h), conf: 'mid', via: '德文图书', notes: notes.concat(d.year ? [] : ['没有找到年份，请补充']) };
    }
  }
  return null;
}

/* ---------- 英文 ---------- */
const PUB_ABBR = { OUP: 'Oxford University Press', CUP: 'Cambridge University Press', HUP: 'Harvard University Press', YUP: 'Yale University Press' };
const PUB = /^(?:OUP|CUP|HUP|YUP|Hart|Elgar|Routledge|Springer|Sweet & Maxwell|.*(?:Press|Academic|Publishing|Publishers|Books|Elgar|Hart|Routledge|Kluwer|Brill|Springer|Wiley|Maxwell|Butterworths|LexisNexis|Penguin|Beck|Nomos|Verlag))$/;
const NAME = /^\p{Lu}[\p{L}.'’\-]*(?:\s+(?:van|von|de|der|den|di|la|du|el|bin)?\s*\p{Lu}[\p{L}.'’\-]*){1,4}$/u;
/** 分开作者与标题：A, B, C & D, Title ／ A & B, Title ／ A, Title */
function enHead(head) {
  const c = head.split(/,\s+/);
  if (c.length < 2) return { authors: '', title: head };
  for (let j = 0; j < Math.min(c.length - 1, 7); j++) {
    if (/\s&\s|\band\b/.test(c[j]) && c[j].split(/\s(?:&|and)\s/).every(x => NAME.test(x.replace(/\s+et al\.?$/, '')))) return { authors: c.slice(0, j + 1).join(', '), title: c.slice(j + 1).join(', ') };
    if (!NAME.test(c[j])) break;
  }
  return NAME.test(c[0].replace(/\s+et al\.?$/, '')) ? { authors: c[0], title: c.slice(1).join(', ') } : { authors: '', title: head };
}
/** ch 5 ‘Share Allotments’, pp 139–166 → Chap. 5 “Share Allotments”, p. 139-166 */
function enLoc(rest) {
  let t = clean(rest).replace(/^[,\s]+/, '');
  if (!t) return '';
  t = t.replace(/\b[Cc]h(?:ap)?(?:ter)?s?\.?(?=\s+[\d‘'“"IVX])/g, 'Chap.').replace(/[‘'“"]([^’'”"]+)[’'”"]/g, '“$1”').replace(/\bpp?\.?\s*(?=\d)/g, 'p. ');
  t = range(t).replace(/(\S)-(?=\D)/g, '$1-');
  return /^p\. [\d\-]+$/.test(t) ? t.slice(3) : t;
}
function parseENMore(s0) {
  const s = clean(s0).replace(/\.$/, '');
  let m;
  // 期刊（带起止页、期号）：…, 137(2) Journal of Financial Economics 353–370 (2020)
  if ((m = s.match(/^(.+?),\s+(\d{1,4})(?:\s?\((\d+(?:[-–\/]\d+)?)\))?\s+([A-Z][^,]*?)\s+(\d+)\s*[-–—]\s*(\d+)\s+\((\d{4})\)$/))) {
    const h = enHead(m[1]);
    return { type: 'en_article', data: { authors: h.authors, title: h.title.replace(/^[‘“"']|[’”"']$/g, ''), volume: m[2], issue: m[3] || '', journal: m[4], first: m[5] + '-' + m[6], year: m[7] }, conf: 'high', via: 'Bluebook / 卷次写法①', notes: [`“${m[5]}-${m[6]}”是文章起止页，写法①只写首页；引用特定内容请填写“所引页码”`] };
  }
  // OSCOLA 出版信息：(3rd edn, OUP 2017)
  const pub = s.match(/^(.+?)\s+\((?:(\d+)(?:st|nd|rd|th|d)\s+ed(?:n|\.)?,?\s+)?([A-Z][^()]*?),?\s+(\d{4})\)(?:,?\s+(.+))?$/);
  // 页码写在出版信息之前：…, UN Law on International Sales, at 15 (Springer-Verlag, 2009)
  const at = pub && !pub[5] && pub[1].match(/^(.+?),?\s+(?:at|pp?\.)\s*(\d+(?:\s*[-–]\s*\d+)?)$/);
  if (at) { pub[1] = at[1]; pub[5] = 'p. ' + at[2]; }
  if (pub && PUB.test(pub[3]) && (pub[2] || pub[5] || PUB_ABBR[pub[3]])) {
    const publisher = PUB_ABBR[pub[3]] || pub[3], notes = PUB_ABBR[pub[3]] ? [`出版社“${pub[3]}”已写为全称`] : [];
    const base = { edition: pub[2] || '', publisher, year: pub[4], page: enLoc(pub[5] || '') };
    // 文集：A, ‘Title’, in B (ed), Book
    if ((m = pub[1].match(/^(.+?),\s+[‘“"'](.+?)[’”"'],?\s+in:?\s+(.+)$/))) {
      let em, editors = '', book = m[3];
      if ((em = m[3].match(/^(.+?)\s*\(eds?\.?\),?\s+(.+)$/)) || (em = m[3].match(/^(.+?\bet al\.?),\s+(.+)$/)) || (em = m[3].match(/^([^,]+),\s+(.+)$/))) { editors = em[1].replace(/\bet al$/, 'et al.'); book = em[2]; }
      return { type: 'en_chapter', data: Object.assign({ authors: m[1], title: m[2], editors, book }, base), conf: 'high', via: 'OSCOLA 文集', notes };
    }
    if ((m = pub[1].match(/^(.+?),\s+in:?\s+([A-Z].+)$/)) && !/\beds?\.?[,)]/.test(m[2])) { const h0 = enHead(m[1]); if (h0.authors && h0.title) return { type: 'en_chapter', data: Object.assign({ authors: h0.authors, title: h0.title, book: m[2] }, base), conf: 'high', via: 'OSCOLA 文集', notes }; }
    const h = enHead(pub[1]);
    if (h.authors) return { type: 'en_book', data: Object.assign({ authors: h.authors, title: h.title }, base), conf: 'high', via: 'OSCOLA 图书', notes };
  }
  // 没有网址的网络文章：Title, Site (July 28, 2019)
  if ((m = s.match(/^(.+),\s+([A-Z][^,()]+?)\s+\(((?:[A-Z][a-z]+\.?\s+\d{1,2},\s*|\d{1,2}\s+[A-Z][a-z]+\s+)\d{4})\)$/))) {
    const h = enHead(m[1]);
    return { type: 'en_web', data: { authors: h.authors, title: h.title, site: m[2], date: m[3] }, conf: 'mid', via: '英文网络文献', notes: ['没有网页链接，请补充'] };
  }
  return null;
}

/* ---------- 日文期刊：作者「题名」期刊×巻×号×頁（××年） ---------- */
function parseJPMore(s0) {
  const s = clean(s0).replace(/[。.]$/, '');
  const a = s.indexOf('「'), b = s.lastIndexOf('」');
  if (a < 1 || b <= a || /『/.test(s.slice(b))) return null;
  let rest = clean(s.slice(b + 1));
  const d = { authors: s.slice(0, a), title: s.slice(a + 1, b) }, notes = [];
  if (!/^[\p{L}][\p{L}・·＝=、\sー]*$/u.test(d.authors) || d.authors.length > 60) return null;
  let m;
  if (/参照$/.test(rest)) { d.lead = '参照'; rest = rest.replace(/参照$/, ''); }
  if ((m = rest.match(/[（(](\d{4})年?[）)]/))) { d.year = m[1]; rest = rest.slice(0, m.index) + rest.slice(m.index + m[0].length); }
  if ((m = rest.match(/[（(]通[巻卷]\d+号[）)]/))) { notes.push(`已去掉“${m[0].slice(1, -1)}”`); rest = rest.replace(m[0], ''); }
  const PG = '(\\d+(?:\\s*[-–—~～]\\s*\\d+)?)\\s*頁?(以下)?';
  let more = '';
  if ((m = rest.match(/^(.+?頁)、\s*(\d+)号\s*(\d+(?:\s*[-–—~～]\s*\d+)?)頁$/))) { rest = m[1]; more = `頁、${m[2]}号${d.year ? `（${d.year}年）` : ''}${range(m[3])}`; }   // 连载：1528号5–16頁、1529号5–26頁
  if ((m = rest.match(new RegExp('^(.+?)(\\d+)巻(?:\\s*(\\d+(?:[・·]\\d+)*)号)?\\s*(?:' + PG + ')?$')))) Object.assign(d, { journal: m[1], vol: m[2], no: m[3] || '', page: range(m[4]) + more, ika: !!m[5] });
  else if ((m = rest.match(new RegExp('^(.+?)(\\d+(?:[・·]\\d+)*)号\\s*(?:' + PG + ')?$')))) Object.assign(d, { journal: m[1], no: m[2], page: range(m[3]) + more, ika: !!m[4] });
  else if (!rest || (/^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー・]{2,24}$/u.test(rest) && /[\p{Script=Han}\p{Script=Katakana}ー]{2}/u.test(rest) && !/(?:による|参照|参考|所収)$/.test(rest))) d.journal = rest;
  else return null;
  if (!d.journal) notes.push('没有找到期刊名称，请补充');
  return { type: 'jp_article', data: d, conf: d.journal && d.year ? 'high' : 'mid', via: '日文', notes };
}

/* ---------- 附有网址的引注 ---------- */
const ACC = /[,，]?\s*[（(]?\s*(\d{4})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*日\s*(?:最后)?\s*(?:访问|浏览|查阅|检索)\s*[）)]?\s*[。.]?\s*$/;
/** 英文网络文献末尾写了中文访问日期：换成英文写法（第100条） */
function enAccess(body, lead) {
  const m = String(body).match(ACC); if (!m || +m[2] < 1 || +m[2] > 12) return null;
  const head = body.slice(0, m.index).replace(/[,，\s]+$/, '');
  if (hasCJK(head) || !/https?:\/\//.test(head)) return null;
  if (/^\s*https?:/.test(head) && !/^(?:See|Also see|Cf\.)/.test(lead || '')) return null;   // 只有网址的，按引领词判断语种
  return `${head}, visited on ${+m[3]} ${U.EN_MONTHS[+m[2] - 1]} ${m[1]}`;
}
const ORG = /\b(?:Nations|Collection|Department|Ministry|Commission|Council|Committee|Office|Bureau|Agency|Association|Organi[sz]ation|Court|Conference|Institute|Library|University|Bank|Government|Secretariat|Authority|Centre|Center|Foundation|Union|Law)\b/;
/** 英文网页：作者（个人或机构）与题名 */
function webHead(head) {
  const c = head.split(/,\s+/);
  if (c.length < 2) return { authors: '', title: head };
  if (ORG.test(c[0]) && !/\bCase\b|\sv\.?\s/.test(c[0]) && c[0].split(/\s+/).length <= 8) return { authors: c[0], title: c.slice(1).join(', ') };
  return enHead(head);
}
const FR_CH = { 'first civil': '1re civ.', 'second civil': '2e civ.', 'third civil': '3e civ.', commercial: 'com.', social: 'soc.', criminal: 'crim.' };
/** 附有网址的英文条目中的法律、案例 */
function enSpecial(head, d) {
  let m;
  // 香港条例的英文写法
  if ((m = head.match(/^(.+?\bOrdinance)(?:\s*\((Cap\.[^()]+)\)|,\s*((?:Ord|Cap|L\.\s?N)\.?\s*(?:No\.?)?\s*[^,]+?))?$/)) && (m[2] || m[3])) return { type: 'en_statute', data: { sys: 'uk', name: m[1], number: m[2] || m[3], url: d.url }, conf: 'high', via: '英文法律', notes: ['香港法律文件引用中文版本的，名称用简体中文（第81条）'] };
  // 法国最高法院判决（第120条）
  if ((m = head.match(/^French (?:Court of Cassation|Supreme Court|Cour de cassation),?\s+(First Civil|Second Civil|Third Civil|Commercial|Social|Criminal) (?:Division|Chamber)(?:,?\s+(.+?))?,\s+(\d{1,2} [A-Z][a-z]+ \d{4}|[A-Z][a-z]+ \d{1,2}, \d{4}),\s*(?:No\.?|n°)\s*([\d.\-]+)$/i))) {
    const no = m[4].replace(/^(\d{2}-\d{2})(\d{3})$/, '$1.$2');
    return { type: 'fr_case', data: { court: 'Cass.', chamber: FR_CH[m[1].toLowerCase()], date: m[3], name: (m[2] || '').trim(), no, url: d.url }, conf: 'high', via: '法国案例', notes: ['法国法院案例按第120条改用法文缩写写法，请核对'] };
  }
  return null;
}
const LOOKALIKE = { А: 'A', В: 'B', С: 'C', Е: 'E', Н: 'H', К: 'K', М: 'M', О: 'O', Р: 'P', Т: 'T', Х: 'X' };
const symClean = s => clean(s).replace(/[\u0400-\u042f]/g, c => LOOKALIKE[c] || c).replace(/\.\s+/g, '.').replace(/([A-Z])\.(?=\d)/g, '$1.');
/** 联合国文件（第86条）：《名称》，机构与文件性质，编号，日期 */
function parseUN(s0) {
  const s = clean(s0).replace(/[。.]\s*$/, '');
  const b = X.findBook(s);
  if (!b || b.start > 0 || !/联合国|安理会|国际法委员会/.test(s) || /出版社/.test(s)) return null;
  let rest = s.slice(b.end), m;
  const d = { title: b.inner }, loc = [];
  if ((m = rest.match(/^\s*[（(]([^（）()]*[A-Z\u0400-\u042f]\s*\/[^（）()]*(?:\([^()]*\)[^（）()]*)?)[）)]/))) { d.symbol = symClean(m[1]); rest = rest.slice(m[0].length); }
  for (const g of rest.split(/[，,]/).map(x => x.trim()).filter(Boolean)) {
    if (/^https?:/.test(g)) d.url = g;
    else if ((m = g.match(/^(?:见|参见)?\s*(https?:\S+)$/))) d.url = m[1];
    else if ((m = g.match(/^(\d{4}\s*年\s*\d{1,2}\s*月(?:\s*\d{1,2}\s*日)?)\s*(通过|发布)?$/))) { d.date = m[1]; d.action = m[2] || ''; }
    else if (/(?:访问|浏览)$/.test(g)) continue;
    else if (!d.symbol && (/^[A-Z\u0400-\u042f]{1,4}\//.test(g) || /^\d+\s*[A-Z]?\s*[(（][ⅠⅡⅢⅣⅤⅥⅦⅧⅨⅩIVX]+[)）]$/.test(g))) d.symbol = symClean(g);
    else if (!d.organ && /^(?:联合国|安理会|国际法委员会|人权理事会)/.test(g)) d.organ = g;
    else loc.push(g);
  }
  if (!d.symbol && !d.organ && (!/联合国|国际法委员会/.test(d.title) || /(?:公约|条约|协定|宪章|议定书|盟约)$/.test(d.title))) return null;   // 公约按第85条
  if (!d.symbol && !d.organ && !loc.length && !d.url) return null;
  if (loc.some(x => /条$/.test(x)) && !d.symbol && !d.organ) return null;   // 公约的条文，不是联合国文件
  if (loc.length) d.loc = loc.join('，');
  return { type: 'cn_undoc', data: d, conf: 'high', via: '联合国文件' };
}
const CASENO = /^[（(〔\[]\s*\d{4}\s*[）)〕\]]\s*[\u4e00-\u9fff][\u4e00-\u9fff\d]{0,20}?第?\s*\d+\s*号/;
/** 引注后附网址：……，参见https://…，2026年4月20日访问 */
function parseCNUrl(s0) {
  let s = clean(s0).replace(/[。.]\s*$/, ''), acc = '';
  const am = s.match(ACC); if (am) { acc = `${am[1]}年${+am[2]}月${+am[3]}日`; s = s.slice(0, am.index); }
  const m = s.match(/^(.+?)[，,]?\s*(?:参见|详见|见|载于?)?\s*([\u4e00-\u9fff“”]{0,14}?)\s*(https?:\/\/[^\s，。；、）)》”]+)\s*$/);
  if (!m) return null;
  const core = m[1].replace(/[，,]\s*(?:参见|详见|见|载于?)?\s*$/, '').trim(), site = m[2].replace(/^(?:参见|详见|见|载于?)/, ''), url = m[3].replace(/[,.;]+$/, '');
  let k;
  // 案号 + 裁判文书网链接
  if ((k = core.match(CASENO))) {
    const dt = core.slice(k[0].length);
    if (dt && !/^[\u4e00-\u9fff]{0,8}(?:判决书|裁定书|调解书|决定书|裁决书)$/.test(dt)) return null;
    return { type: 'cn_judgment', data: { court: '', caseNo: k[0], docType: dt, source: [site, url, acc && acc + '访问'].filter(Boolean).join('，') }, conf: 'mid', via: '司法案例', notes: ['原文没有写裁判机关和文书类型，请补充（第87条）'] };
  }
  const un = parseUN(core); if (un) { un.data.url = url; return un; }
  // 《国际文件》（制定机构，日期），第×条：国际组织名称置于书名号之前（第85条）
  const b = X.findBook(core);
  if (b && b.start === 0 && (k = core.slice(b.end).match(/^\s*(?:[（(]([^（）()]+)[）)])?\s*(?:[，,]?\s*(第.+?[条款项段]))?$/)) && (k[1] || k[2])) {
    let prefix = '', paren = k[1] || '';
    const ps = paren.split(/[，,]\s*/), o = ps.findIndex(x => /(?:会议|组织|委员会|大会|联盟|理事会|协会|学会|联合会|议会)$/.test(x));
    if (o >= 0) { prefix = ps[o]; ps.splice(o, 1); paren = ps.join('，'); }
    return { type: 'cn_foreignlaw', data: { prefix, name: b.inner, paren, article: k[2] || '', url }, conf: 'high', via: '国际文件', notes: prefix ? ['国际组织名称已移至书名号之前（第85条）'] : [] };
  }
  return null;
}
/** 一句中的几个案号：此外上海市××法院（2022）沪…号判决书、（2022）沪…号判决书也持同样观点 */
function splitCases(s) {
  const NO = '[（(\\[【〔［]\\s*\\d{4}\\s*[）)\\]】〕］]\\s*[\\u4e00-\\u9fff][\\u4e00-\\u9fff\\d]{0,20}?第?\\s*\\d+\\s*号', DT = '(?:[\\u4e00-\\u9fff]{0,8}?(?:判决书|裁定书|调解书|决定书|裁决书))?', CT = '[\\u4e00-\\u9fff]{2,30}?法院';
  const m = s.match(new RegExp('^(.*?)(' + CT + ')\\s*(' + NO + DT + ')'));
  if (!m) return null;
  let pre = m[1], court = m[2];
  // 法院名称之前的连接词、引导语
  const c = court.match(/^.*(?:参见|[见如]|例如|此外|另外|同时|而且|并且|再如|又如|比如|其中|还有|以及|[，,：:])(?![皋东])/); if (c && /法院$/.test(court.slice(c[0].length)) && court.length - c[0].length >= 4) { pre += c[0]; court = court.slice(c[0].length); }
  if (/《|https?:/.test(pre)) return null;
  const out = [{ kind: 'cite', pre, src: court + m[3], open: true }];
  let rest = s.slice(m[0].length), k;
  while ((k = rest.match(new RegExp('^([、，；]?(?:和|及|与|以及)?)\\s*(' + CT + ')?\\s*(' + NO + DT + ')'))) && (k[1] || k[2])) {
    if (k[2]) { court = k[2]; out.push({ kind: 'cite', pre: k[1], src: k[2] + k[3], open: true }); } else out.push({ kind: 'cite', pre: k[1], src: k[3], open: true, court });
    rest = rest.slice(k[0].length);
  }
  if (out.length === 1 && !pre && (!rest || /^[，,。]/.test(rest))) return null;
  if (rest.replace(/[。.]/g, '')) out.push({ kind: 'text', text: rest }); else out[out.length - 1].open = false;
  return out;
}

Object.assign(X, { enAccess, webHead, enSpecial, parseUN, parseCNUrl, splitCases, stripRemarks, tailNote, parseDEMore, parseENMore, parseJPMore, enHead });
})(typeof globalThis !== 'undefined' ? globalThis : this);
