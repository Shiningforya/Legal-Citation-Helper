/* ==========================================================
 * 核心模块（四）：外文文献类型（第95—150条）
 * ========================================================== */
(function (root) {
'use strict';
const U = root.CiteUtil, P = root.CitePeople, T = root.CiteTypes;
const { clean, ital, sup, pagesEN, edEN, edFR, edDE, edIT, edRU, enDate, frDate, itDate, dotDate, isoDate, yearOf, titleCase, expandJournal, stripEnd, stripQuote, cnText, cnToInt } = U;
const { def, f, F, withCommon } = T;

function enAuthors(d, ctx, lang, key = 'authors', roleKey = 'role') {
  const p = P.parseWesternPeople(d[key]);
  let role = d[roleKey] != null && clean(d[roleKey]) !== '' ? clean(d[roleKey]) : p.role;
  const names = P.fmtWesternPeople(p, lang, ctx, ctx.opts);
  if (!names) return '';
  const multi = p.list.length > 1 || p.etal;
  if (lang === 'en' && role) {
    if (/^eds?\.?$/.test(role)) role = multi ? 'eds.' : 'ed.';
    return names + ' ' + role;
  }
  if (lang === 'fr' && role) return names + ' dir.';
  if (lang === 'de' && role) return names + ' (Hrsg.)';
  if (lang === 'it' && role) return names + ' (a cura di)';
  if (lang === 'ru' && role) return names + ', ред.';
  return names;
}
function enTitle(t, ctx) {
  const s = U.stripQuote(clean(t).replace(/^[*_]+|[*_]+$/g, ''));
  if (!s) return '';
  if (ctx.opts.titleCase === false) return s;
  const tc = titleCase(s);
  if (tc !== s) ctx.info('英文标题已按“实词首字母大写”调整', '第103条');
  return tc;
}
function stripPlace(p, ctx) {
  const m = clean(p).match(/^([A-Z][A-Za-z .]+?)\s*:\s*(.+)$/);
  if (m) { ctx && ctx.info(`已删除出版地“${m[1]}”`, '第104条'); return m[2]; }
  return clean(p);
}
const fixV = n => clean(n).replace(/\s+(?:v\.?|vs\.?|V\.|versus)\s+/g, ' ' + ital('v.') + ' ').replace(/\bex parte\b/gi, ital('ex parte'));

// 中文引领词出现在外文引注前时，换成该语种的写法（第99条：概括引用用 See，又见用 also see；直接引用不用引领词）
const LEAD_MAP = {
  en: { 参见: 'See', 见: '', 又见: 'Also see', 另见: 'Also see' },
  de: { 参见: 'Vgl.', 见: '', 又见: 'Siehe auch', 另见: 'Siehe auch' },
  ru: { 参见: 'См.', 见: '', 又见: 'См. также', 另见: 'См. также' },
};
function leadFor(lead, lang) {
  lead = clean(lead);
  if (!lead || !/[\u4e00-\u9fff]/.test(lead)) return lead;
  const m = LEAD_MAP[lang] || {};
  return lead in m ? m[lead] : '';
}
function finishLatin(body, d, lang, ctx) {
  let s = String(body).replace(/[\s,;]+$/, '');
  const lead = leadFor(d.lead, lang);
  if (lead) s = lead + ' ' + s;
  const intro = clean(d.intro); if (intro) s = intro + (/[A-Za-z.,)]$/.test(intro) ? ' ' : '') + s;
  if (lang === 'en' && clean(d.also)) s += ', also see ' + clean(d.also).replace(/^also see\s*/i, '').replace(/(https?:\/\/\S+)$/, u => T.cleanUrl(u));
  const from = stripEnd(clean(d.transfer)).replace(/^(?:转引自|zitiert nach)\s*/i, '');
  if (from) {   // 第8条“转引自”；德文用 zitiert nach
    const comma = T.fromSep(d, ctx) === '，';
    if (U.hasCJK(from)) s += (comma ? '，' : '。') + '转引自' + cnText(from) + '。';
    else s += (lang === 'de' ? ', zitiert nach ' : comma ? ', 转引自' : '. 转引自') + from;
    if (U.hasCJK(from)) return s + (clean(d.note) ? clean(d.note) : '');
  }
  if (!/[.?!]$/.test(U.toPlain(s))) s += '.';
  if (clean(d.note)) s += ' ' + clean(d.note);
  return s;
}

/* =================== 英文 =================== */
const G_EN = '英文';
def('en_book', {
  label: '英文图书', group: G_EN, lang: 'en', cat: 'book', lit: 'book',
  rules: ['第102条：名在前、姓在后；两位作者用&，三位用逗号和&，超过三位可只写一到两位加et al.；编者加ed./eds./chief ed.；译者写translated by。',
    '第103条：书名实词首字母大写，斜体，不加引号。', '第104条：再版在书名后括注版次；出版社前不写地址。',
    '第107条：页码前加p.，复数也用p.，不用pp.；可用Chap.、para.标注。', '第96条：人名“名从主人”，不写成“Alford, William P.”。'],
  fields: withCommon('en', [F.authors('Authors 作者', '如：William P. Alford；多人用 & 或分号分隔'), f('role', '编者标记', { kind: 'select', w: 'third', opts: [['', '（原创）'], ['ed.', 'ed./eds.'], ['chief ed.', 'chief ed.']] }),
    F.title('Title 书名'), f('edition', '版次', { w: 'third', ph: '如 9 / 2nd' }), f('translators', '译者', { ph: '如：William Rehg' }),
    f('publisher', '出版社', { ph: '如：Stanford University Press' }), F.year(), F.page('页码/章节', '如 98-100 / Chap. 14 “The police”')]),
  example: { authors: 'William P. Alford', title: 'To Steal a Book Is an Elegant Offense: Intellectual Property Law in Chinese Civilization', publisher: 'Stanford University Press', year: '1995', page: '98-99' },
  format(d, ctx) {
    const a = enAuthors(d, ctx, 'en');
    const t = enTitle(d.title, ctx);
    if (!t) ctx.err('缺少书名', '第103条');
    const ed = edEN(d.edition);
    let s = (a ? a + ', ' : '') + ital(t) + (ed ? ' (' + ed + ')' : '');
    if (clean(d.translators)) s += ', translated by ' + P.fmtWesternPeople(P.parseWesternPeople(d.translators.replace(/^translated by\s*/i, '')), 'en', null, { enTruncate: false });
    const pub = stripPlace(d.publisher, ctx), y = yearOf(d.year);
    if (!pub) ctx.warn('缺少出版社', '第104条');
    if (!y) ctx.warn('缺少出版年份', '第104条');
    s += [pub, y].filter(Boolean).map(x => ', ' + x).join('');
    const pg = pagesEN(d.page); if (pg) s += ', ' + pg;
    if (/\bpp\./.test(d.page || '')) ctx.info('页码为复数也用p.，不用pp.', '第107条');
    return s;
  },
});

def('en_article', {
  label: '英文期刊论文', group: G_EN, lang: 'en', cat: 'article', lit: 'article',
  rules: ['第103条：文章标题斜体、实词首字母大写；期刊名不用斜体。',
    '第105条：卷次两种写法：①“73 Yale Law Journal 733, 737-738 (1964)”；②“Stanford Law Review, Vol. 56:1, p. 1-73 (2003)”；同一文章应统一。',
    '第107条：采用第①种写法的，特定页码前不加p.。', '第97条：报刊名称一般写全称，慎用简称。'],
  fields: withCommon('en', [F.authors('Authors 作者', '如：Charles A. Reich'), F.title('Title 文章标题'), f('journal', '期刊名称', { ph: '如：Yale Law Journal（缩写会尝试展开）' }),
    f('volume', '卷', { w: 'third' }), f('issue', '期（写法②用）', { w: 'third' }), f('first', '首页', { w: 'third' }), f('pin', '所引页码', { w: 'third', ph: '如 737-738' }), F.year(),
    f('style', '卷次写法', { kind: 'select', w: 'third', opts: [['', '跟随设置'], ['1', '① 卷 期刊 首页'], ['2', '② 期刊, Vol.']] })]),
  example: { authors: 'Charles A. Reich', title: 'The New Property', journal: 'Yale L.J.', volume: '73', first: '733', pin: '737-738', year: '1964' },
  format(d, ctx) {
    const a = enAuthors(d, ctx, 'en');
    const t = enTitle(d.title, ctx);
    let j = ctx.opts.expandAbbr === false ? clean(d.journal) : expandJournal(d.journal, ctx);
    if (!j) { ctx.err('缺少期刊名称', '第105条'); j = '[journal]'; }
    const y = yearOf(d.year); if (!y) ctx.warn('缺少年份', '第105条');
    const style = clean(d.style) || ctx.opts.enJournalStyle || '1';
    const vol = clean(d.volume), first = clean(d.first).replace(/^p+\.\s*/, ''), pin = U.normRange(clean(d.pin).replace(/^(?:pp?\.|at)\s*/, ''));
    let s = (a ? a + ', ' : '') + ital(t) + ', ';
    if (style === '1' && vol) {
      s += vol + ' ' + j + (first ? ' ' + U.normRange(first).split('-')[0] : '') + (pin ? ', ' + pin : '') + (y ? ' (' + y + ')' : '');
      if (first && /-/.test(U.normRange(first)) && !pin) ctx.info('写法①只写文章首页；引用特定内容请填写“所引页码”', '第105条');
    } else {
      const pages = pin || U.normRange(first);
      s += j + (vol ? ', Vol. ' + vol + (clean(d.issue) ? ':' + clean(d.issue) : '') : '') + (pages ? ', p. ' + pages : '') + (y ? ' (' + y + ')' : '');
    }
    return s;
  },
});

def('en_chapter', {
  label: '英文文集中的文章', group: G_EN, lang: 'en', cat: 'article', lit: 'article',
  rules: ['第99条：所引文献来源于某本图书，用in表示“载于”。', '第103条：被引文章斜体；刊载文章的图书名称实词首字母大写，但不用斜体。'],
  fields: withCommon('en', [F.authors('Authors 作者'), F.title('Title 文章标题'), f('editors', '编者', { ph: '如：Randall Peerenboom' }), f('book', '文集名称', { w: 'full' }),
    f('edition', '版次', { w: 'third' }), f('publisher', '出版社'), F.year(), F.page('页码', '如 220')]),
  example: { authors: 'John O. Haley & Veronica Taylor', title: 'Rule of Law in Japan', editors: 'Randall Peerenboom', book: 'Asian Discourses of Rule of Law: Theories and Implementation of Rule of Law in Twelve Asian Countries, France and the U.S.', publisher: 'RoutledgeCurzon', year: '2004' },
  format(d, ctx) {
    const a = enAuthors(d, ctx, 'en');
    let s = (a ? a + ', ' : '') + ital(enTitle(d.title, ctx));
    const ep = P.parseWesternPeople(d.editors);
    const eds = P.fmtWesternPeople(ep, 'en', ctx, ctx.opts);
    const b = ctx.opts.titleCase === false ? clean(d.book) : titleCase(clean(d.book));
    if (!b) ctx.err('缺少文集名称', '第103条');
    const ed = edEN(d.edition);
    s += ', in ' + (eds ? eds + ' ' + (ep.list.length > 1 || ep.etal ? 'eds.' : 'ed.') + ', ' : '') + b + (ed ? ' (' + ed + ')' : '');
    s += [stripPlace(d.publisher, ctx), yearOf(d.year)].filter(Boolean).map(x => ', ' + x).join('');
    const pg = pagesEN(d.page); if (pg) s += ', ' + pg;
    return s;
  },
});

def('en_news', {
  label: '英文报纸/杂志文章', group: G_EN, lang: 'en', cat: 'article', lit: 'article',
  rules: ['第106条：出版日期采用“日—月—年”格式，如15 June 1990，不写June 15, 1990；报纸可加版面，杂志可加页码。'],
  fields: withCommon('en', [F.authors('Authors 作者'), F.title('Title 标题'), f('paper', '报刊名称', { ph: '如：New York Times' }), f('date', '日期', { w: 'third', ph: '如 1990-06-15 或 June 15, 1990' }),
    f('loc', '版面/页码', { w: 'third', ph: '如 A1 / 10' })]),
  example: { authors: 'Andrew Rosenthal', title: 'White House Tutors Kremlin in How a Presidency Works', paper: 'New York Times', date: 'June 15, 1990', loc: 'A1' },
  format(d, ctx) {
    const a = enAuthors(d, ctx, 'en');
    let s = (a ? a + ', ' : '') + ital(enTitle(d.title, ctx)) + ', ' + clean(d.paper).replace(/^The\s+/, '');
    if (clean(d.date)) { s += ', ' + enDate(d.date); if (!U.parseDate(d.date)) ctx.warn('日期无法识别，应为“日 月 年”格式', '第106条'); }
    const loc = clean(d.loc).replace(/^(at|p\.)\s*/i, '');
    if (loc) s += /^[A-Z]\d+$/.test(loc) ? ', at ' + loc : /^\d+(-\d+)?$/.test(loc) ? ', p. ' + loc : ', ' + loc;
    return s;
  },
});

def('en_web', {
  label: '英文网络文献', group: G_EN, lang: 'en', cat: 'web', lit: 'article',
  rules: ['第100条：作者、文献名之后标明网站名、上传日期（括注）和网页链接。', '网页没有上传日期或日期没有意义的，在链接后标明“visited on 日 月 年”。', '读者不易查找的纸质文献，可同时提供网页链接（also see）。'],
  fields: withCommon('en', [F.authors('Authors 作者'), F.title('Title 标题'), f('site', '网站名', { ph: '如：BBC News' }), f('date', '上传日期', { w: 'third' }), F.url(), f('access', '访问日期', { w: 'third' })]),
  example: { authors: 'Stephen McDonell', title: 'When China Began Streaming Trials Online', site: 'BBC News', date: '2016-09-30', url: 'https://www.bbc.com/news/blogs-china-blog-37515399' },
  format(d, ctx) {
    const a = enAuthors(d, ctx, 'en');
    const t = enTitle(d.title, ctx);
    let s = (a ? a + ', ' : '') + (t ? (a ? ital(t) : t) : '');
    if (clean(d.site)) s += (s ? ', ' : '') + clean(d.site) + (clean(d.date) ? ' (' + enDate(d.date) + ')' : '');
    else if (clean(d.date)) s += ' (' + enDate(d.date) + ')';
    if (clean(d.url)) s += (s ? ', ' : '') + T.cleanUrl(d.url);
    if (clean(d.access)) s += ', visited on ' + enDate(clean(d.access).replace(/\s*(?:最后)?访问$/, ''));
    if (clean(d.date) && clean(d.access)) ctx.info('已有上传日期，一般不要求注明访问日期', '第100条');
    if (!clean(d.date) && !clean(d.access)) ctx.warn('没有上传日期的，应标明访问日期（visited on）', '第100条');
    return s;
  },
});

def('en_case', {
  label: '英美法院案例', group: G_EN, lang: 'en', cat: 'case',
  rules: ['第112条：案例名称由原告v.被告构成，首字母大写，v.用斜体。',
    '第113条：英国案例：官方汇编如“Ridge v. Baldwin [1964] AC 40”；2001年后可用neutral citation，如“[2019] EWCA Civ 1599, para. 30”；必要时括注法官（per Laws J.）。',
    '第114条：美国联邦案例如“467 U.S. 837 (1984)”“685 F.2d 718 (D.C. Cir. 1982)”；可同时援引多个汇编；未宣判的标注案件号和法院。'],
  fields: withCommon('en', [f('name', '案例名称', { w: 'full', ph: '如：Chevron U.S.A., Inc. v. Natural Resources Defense Council, Inc.' }),
    f('cite', '汇编出处/案号', { w: 'full', ph: '美：467 U.S. 837 ；英：[1964] AC 40 / [2019] EWCA Civ 1599 / (1615) 11 Co. Rep. 93b' }),
    f('pin', '所引页码/段落', { w: 'third', ph: '如 842 / 30 / 581E' }), f('court', '法院（美国，可选）', { w: 'third', ph: '如 D.C. Cir.' }), F.year('判决年份（美国）'),
    f('judge', '撰写意见的法官（可选）', { w: 'third', ph: '如 Laws J.', adv: true })]),
  example: { name: 'Chevron U.S.A., Inc. v. Natural Resources Defense Council, Inc.', cite: '467 U.S. 837', year: '1984' },
  format(d, ctx) {
    const name = fixV(d.name);
    if (!clean(d.name)) ctx.err('缺少案例名称', '第112条');
    const cite = clean(d.cite);
    const uk = /^[\[(]/.test(cite) || /\b(UKSC|UKHL|UKPC|EWCA|EWHC|AC|QB|KB|Ch|Fam|WLR|All ER)\b/.test(cite);
    let pin = clean(d.pin).replace(/^(at|para\.?|p\.)\s*/i, '');
    if (uk) {
      let s = name + (cite ? ' ' + cite : '');
      if (pin) s += /\b(UKSC|UKHL|UKPC|EWCA|EWHC)\b/.test(cite) && /^\d+(-\d+)?$/.test(pin) ? ', para. ' + pin : ', at ' + pin;
      if (clean(d.judge)) s += ' (per ' + clean(d.judge).replace(/^per\s+/i, '') + ')';
      return s;
    }
    let s = name + (cite ? ', ' + cite : '') + (pin ? ', ' + pin : '');
    const y = yearOf(d.year);
    const court = clean(d.court).replace(/^\(|\)$/g, '');
    if (/\bU\.S\.\s/.test(cite) && court) ctx.info('引用U.S.汇编（联邦最高法院）时括号中无须写法院', '第114条');
    if (y || court) s += ' (' + [court, y].filter(Boolean).join(' ') + ')';
    else ctx.warn('美国案例应括注年份（及下级法院）', '第114条');
    return s;
  },
});

def('en_intlcase', {
  label: '国际法院/仲裁机构案例', group: G_EN, lang: 'en', cat: 'case',
  rules: ['第115条：有发布方推荐格式的采用推荐格式；否则：ICJ标明案名、文书性质、ICJ Reports年份或作出日期；WTO标明裁判机构与文书性质、案件编号、通过日期；ICSID标明案件编号、文书性质与日期；ECJ标明案件编号及ECR信息或文书日期。'],
  fields: withCommon('en', [f('sub', '机构', { kind: 'select', w: 'third', opts: [['icj', 'ICJ（已汇编）'], ['icj2', 'ICJ（未汇编）'], ['wto', 'WTO'], ['icsid', 'ICSID'], ['ecj', 'ECJ（已汇编）'], ['ecj2', 'ECJ（未汇编）']] }),
    f('name', '案例名称', { w: 'full' }), f('doc', '文书性质', { ph: '如 Judgment / Advisory Opinion / Appellate Body Report / Award' }), f('no', '案件编号', { w: 'third', ph: '如 ARB/07/5、WT/DS33/AB/R、294/83' }),
    f('report', '汇编信息', { w: 'third', ph: 'ICJ填年份如1995；ECJ如[1986] ECR 1339' }), f('date', '作出/通过日期', { w: 'third' }), f('loc', '段落/页码', { w: 'third', ph: '如 29-35' })]),
  example: { sub: 'icsid', name: 'Abaclat and Others v. Argentine Republic', doc: 'Decision on Jurisdiction and Admissibility', no: 'ARB/07/5', date: '2011-08-04', loc: '50' },
  format(d, ctx) {
    const n = fixV(d.name), doc = clean(d.doc), no = clean(d.no).replace(/^(ICSID Case No\.|Case|ECJ Case)\s*/i, ''), dt = clean(d.date) ? enDate(d.date) : '';
    let loc = clean(d.loc); if (/^\d+(\s*[-–]\s*\d+)?$/.test(loc)) loc = 'para. ' + U.normRange(loc);
    const parts = [n];
    switch (d.sub || 'icj') {
      case 'icj': parts.push(doc || 'Judgment', 'ICJ Reports ' + (yearOf(d.report) || yearOf(d.date))); break;
      case 'icj2': parts.push('ICJ ' + (doc || 'Judgment') + (dt ? ' of ' + dt : '')); break;
      case 'wto': parts.push('WTO ' + (doc || 'Appellate Body Report'), no, dt ? 'adopted on ' + dt : ''); break;
      case 'icsid': parts.push('ICSID Case No. ' + no, (doc || 'Award') + (dt ? ' of ' + dt : '')); break;
      case 'ecj': parts.push('ECJ Case ' + no, clean(d.report)); break;
      case 'ecj2': parts.push('ECJ Case ' + no, (doc || 'Judgment') + (dt ? ' of ' + dt : '')); break;
    }
    parts.push(loc);
    return parts.filter(Boolean).join(', ');
  },
});

def('en_statute', {
  label: '英美欧盟法律', group: G_EN, lang: 'en', cat: 'law',
  rules: ['第108条：英国法律标明名称（法定简称）和年份，年份与名称间不加逗号；条文用s.，编章用part、Chap.；枢密令、规章建议加编号（SI）。',
    '第109条：美国《法律大全》：名称, Pub. L. No., §, 80 Stat. 931 (1966)；《美国法典》：名称, 5 U.S.C. § 555 (2006)；名称省略开头的The。',
    '第110条：欧盟法律标明名称、颁布年份和编号；可提供《欧盟公报》信息或官网链接。', '第101条：再次引用可只写名称或首字母缩写。'],
  fields: withCommon('en', [f('sys', '法域', { kind: 'select', w: 'third', opts: [['uk', '英国'], ['us', '美国'], ['eu', '欧盟']] }), f('name', '法律名称', { w: 'full', ph: '如：Human Rights Act 1998' }),
    f('number', '编号', { w: 'third', ph: '英SI 2004/3166；欧盟(EU) 2016/679；美Pub. L. No. 89-670' }), f('section', '条款', { w: 'third', ph: '如 s. 3(2)(b) / § 9 / Art. 60' }),
    f('source', '汇编出处（美国）', { w: 'third', ph: '如 80 Stat. 931, 944-947 / 5 U.S.C. § 555' }), F.year('版本年份（美国）'), F.url()]),
  example: { sys: 'uk', name: 'Human Rights Act 1998', section: 's. 3(2)(b)' },
  format(d, ctx) {
    let name = clean(d.name).replace(/^The\s+/, '');
    if (/^The\s/.test(clean(d.name))) ctx.info('英文法律名称省略开头的定冠词The', '第109条');
    let sec = clean(d.section).replace(/^(?:section|sec\.?)\s*/i, (d.sys === 'uk' ? 's. ' : '§ ')).replace(/^s\.\s*/i, 's. ').replace(/^§\s*/, '§ ').replace(/^art(?:icle)?\.?\s*/i, 'Art. ');
    const num = clean(d.number);
    const parts = [name];
    if ((d.sys || 'uk') === 'us') {
      if (num) parts.push(/^Pub/.test(num) ? num : 'Pub. L. No. ' + num);
      parts.push(sec);
      let src = clean(d.source); const y = yearOf(d.year);
      if (src) parts.push(src + (y ? ' (' + y + ')' : ''));
      else if (y) parts[parts.length - 1] += ' (' + y + ')';
    } else {
      if (num) { if (/^\[/.test(num)) parts[0] += ' ' + num; else parts.push(num); }
      parts.push(sec);
    }
    if (clean(d.url)) parts.push(T.cleanUrl(d.url));
    return parts.filter(Boolean).join(', ');
  },
});

def('en_undoc', {
  label: '联合国文件（英文）', group: G_EN, lang: 'en', cat: 'law',
  rules: ['第111条：一般只需引用中文版本；确需英文版本时，标明机构、文件名称、文件编号、通过日期。'],
  fields: withCommon('en', [f('organ', '机构', { ph: '如：General Assembly Resolution' }), F.title('文件名称'), f('symbol', '文件编号', { w: 'third' }), f('date', '日期', { w: 'third' })]),
  example: { organ: 'General Assembly Resolution', title: 'Universal Declaration of Human Rights', symbol: '217A (Ⅲ)', date: '1948-12-10' },
  format(d, ctx) { return [clean(d.organ), clean(d.title), clean(d.symbol), clean(d.date) ? enDate(d.date) : ''].filter(Boolean).join(', '); },
});

/* =================== 法文 =================== */
const G_OT = '法 · 德 · 意 · 俄 · 日';
const frEd = s => edFR(s);
def('fr_book', {
  label: '法文图书', group: G_OT, lang: 'fr', cat: 'book', lit: 'book',
  rules: ['第116条：作者全称，名在前姓在后；书名斜体；不写出版城市；两位作者用et，三位用逗号和et，超过三位用et a.；编者用dir.；版次写作4e éd.。', '第122条：再次引用以op. cit.表示“见前引”。'],
  fields: withCommon('fr', [F.authors('Auteur 作者'), f('role', '编者（dir.）', { kind: 'check', w: 'third' }), F.title('Titre 书名'), f('edition', '版次', { w: 'third' }), f('publisher', '出版社'), F.year(), F.page('页码', '如 16-29 / 197 s.')]),
  example: { authors: 'Jacques Chevallier', title: "L'État de droit", edition: '4', publisher: 'Montchrestien', year: '2003', page: '16-29' },
  format(d, ctx) {
    const a = enAuthors(Object.assign({}, d, { role: d.role ? 'dir.' : '' }), ctx, 'fr');
    return [a, ital(clean(d.title)), frEd(d.edition), clean(d.publisher), yearOf(d.year), pagesEN(d.page)].filter(Boolean).join(', ');
  },
});
def('fr_article', {
  label: '法文论文', group: G_OT, lang: 'fr', cat: 'article', lit: 'article',
  rules: ['第117条：论文题目加« »，期刊名斜体；有惯用缩写的可用缩写；文集中的文章用in标示。'],
  fields: withCommon('fr', [F.authors('Auteur 作者'), F.title('Titre 题目'), f('journal', '期刊（或文集）名称', { ph: '如 RTD civ. / Mélanges C. Larroumet' }), f('inBook', '载于文集（in）', { kind: 'check', w: 'third' }), F.year(), F.page('页码', '如 305 s.')]),
  example: { authors: 'Frédéric Zenati', title: 'Pour une rénovation de la théorie de la propriété', journal: 'RTD civ.', year: '1993', page: '305 s.' },
  format(d, ctx) {
    const a = enAuthors(d, ctx, 'fr');
    const t = '«' + stripQuote(clean(d.title).replace(/^«\s*|\s*»$/g, '')) + '»';
    const j = ital(clean(d.journal)), y = yearOf(d.year), pg = pagesEN(d.page);
    if (d.inBook) return [a, t, 'in ' + j, y, pg].filter(Boolean).join(', ');
    return [a, t, j + (y ? ' ' + y : ''), pg].filter(Boolean).join(', ');
  },
});
def('fr_case', {
  label: '法国法院案例', group: G_OT, lang: 'fr', cat: 'case',
  rules: ['第120条：写明法院、审判庭、日期、案件名称和案件号；法院可缩写（CE、Cass.、CA），审判庭缩写（ass. plén.、ch. mixte、1re civ.、com.、soc.、crim.）。'],
  fields: withCommon('fr', [f('court', '法院', { w: 'third', ph: '如 CE / Cass.' }), f('chamber', '审判庭', { w: 'third', ph: '如 crim.' }), f('date', '日期', { w: 'third' }), f('name', '案件名称', { ph: '可留空' }), f('no', '案件号', { w: 'third', ph: '如 13-86.267 / req. n° 279045' }), F.url()]),
  example: { court: 'Cass.', chamber: 'crim.', date: '2015-07-08', no: '13-86.267' },
  format(d, ctx) {
    const head = clean(d.court) + (clean(d.chamber) ? (/^Cour d/.test(clean(d.court)) || /^(?:CJUE|CEDH|CIJ)$/.test(clean(d.court)) ? ', ' : ' ') + clean(d.chamber) : '');
    let no = clean(d.no); if (no && !/n°/.test(no)) no = 'n° ' + no;
    return [head, clean(d.date) ? frDate(d.date) : '', clean(d.name), no, clean(d.url) ? T.cleanUrl(d.url) : ''].filter(Boolean).join(', ');
  },
});

/* =================== 德文 =================== */
const locDE = s => { s = clean(s); if (!s) return ''; if (/^\d+(\s*f{1,2}\.)?$|^\d+\s*[-–]\s*\d+$/.test(s)) return 'S. ' + U.normRange(s); return s; };
const bandDE = s => { s = clean(s); if (!s) return ''; return /^(Band|Bd\.)/.test(s) ? s : 'Band ' + s; };
def('de_book', {
  label: '德文图书/汇编文章', group: G_OT, lang: 'de', cat: 'book', lit: 'book',
  rules: ['第123条：作者全称，名在前姓在后，不用斜体；两三位作者用/连接，超过三位加u.a.；编者括注Hrsg.；版次写“4. Aufl.”；章节用§，页边码用Rn.，无页边码以S.标注页码。',
    '汇编作品中的文章用in；祝贺文集缩写FS、纪念文集缩写GS，后用für连接被祝贺者姓氏。', '第128条：再次引用写作者姓氏，括号中用Fn.标明首次引用的脚注序号。'],
  fields: withCommon('de', [F.authors('Autor 作者'), f('role', '编者（Hrsg.）', { kind: 'check', w: 'third' }), F.title('Titel 书名/文章名'),
    f('editors', '所载文集编者（in）', { ph: '如 Jürgen Baumann' }), f('book', '所载文集名称', { ph: '如 Das Abtreibungsverbot des § 218 StGB / FS für Steindorff' }),
    f('band', 'Band', { w: 'third', ph: '如 I' }), f('edition', '版次', { w: 'third' }), f('publisher', '出版社'), F.year(), F.page('所引位置', '如 § 15 Rn. 19 / 181')]),
  example: { authors: 'Claus Roxin', title: 'Strafrecht Allgemeiner Teil', band: 'I', edition: '4', publisher: 'C.H.Beck', year: '2006', page: '§ 15 Rn. 19' },
  format(d, ctx) {
    const a = enAuthors(Object.assign({}, d, { role: d.role ? 'Hrsg.' : '' }), ctx, 'de');
    const parts = [a, clean(d.title)];
    if (clean(d.book)) {
      const ep = P.parseWesternPeople(d.editors);
      const eds = P.fmtWesternPeople(ep, 'de', ctx, ctx.opts);
      parts.push((/^(FS|GS)\b/.test(clean(d.book)) || !eds ? '' : 'in ' + eds + ' (Hrsg.), ') + clean(d.book));
      if (!eds && !/^(FS|GS)\b/.test(clean(d.book))) parts[parts.length - 1] = 'in ' + parts[parts.length - 1];
    }
    parts.push(bandDE(d.band), edDE(d.edition), clean(d.publisher) || (clean(d.year) ? 's.n.' : ''), yearOf(d.year), locDE(d.page));
    return parts.filter(Boolean).join(', ');
  },
});
def('de_commentary', {
  label: '德国法律评注', group: G_OT, lang: 'de', cat: 'book', lit: 'book',
  rules: ['第123条：作者名称后用in表示“载于”；原则上标注页边码（Rn.）；网络评注不写版次，标出版日期。'],
  fields: withCommon('de', [F.authors('Bearbeiter 评注者'), f('work', '评注名称', { w: 'full', ph: '如 Münchener Kommentar BGB' }), f('band', 'Band', { w: 'third' }), f('edition', '版次', { w: 'third' }),
    f('publisher', '出版社', { w: 'third' }), f('year', '年份/出版日期', { w: 'third', ph: '网络评注填日期如 2024-08-01' }), F.page('所引位置', '如 § 817 Rn. 9')]),
  example: { authors: 'Martin Schwab', work: 'Münchener Kommentar BGB', band: '5', edition: '6', publisher: 'C.H.Beck', year: '2013', page: '§ 817 Rn. 9' },
  format(d, ctx) {
    const a = enAuthors(d, ctx, 'de');
    const y = /\d{4}[-.\/]\d/.test(clean(d.year)) ? dotDate(d.year) : yearOf(d.year);
    return [a, 'in ' + clean(d.work), bandDE(d.band), edDE(d.edition), clean(d.publisher), y, clean(d.page)].filter(Boolean).join(', ').replace(/^, /, '');
  },
});
def('de_article', {
  label: '德文期刊/报刊文章', group: G_OT, lang: 'de', cat: 'article', lit: 'article',
  rules: ['第124条：文章名不加引号、不用斜体；期刊有惯用缩写的可用（NJW、JZ、ZStW）；只有年份的直接写在刊名后，有卷册的括注年份；相邻两页加f.，两页以上加ff.。', '报纸杂志文章用in，日期按日、月、年顺序。'],
  fields: withCommon('de', [F.authors('Autor 作者'), F.title('Titel 文章名'), f('journal', '期刊名称', { ph: '如 ZStW / JuS / Die Zeit' }), f('volume', '卷册', { w: 'third' }), F.year(),
    f('date', '日期（报纸）', { w: 'third', ph: '如 2015-09-29' }), F.page('页码', '如 630 / 238 f.')]),
  example: { authors: 'Benjamin Vogel', title: 'Rechtsgüterschutz und Normgeltung', journal: 'ZStW', volume: '129', year: '2017', page: '630' },
  format(d, ctx) {
    const a = enAuthors(d, ctx, 'de');
    if (clean(d.date)) {
      const dd = U.parseDate(d.date);
      const ds = dd && dd.d ? dd.d + '. ' + dd.m + '. ' + dd.y : clean(d.date);
      return [a, clean(d.title), 'in ' + clean(d.journal) + ' v. ' + ds].filter(Boolean).join(', ');
    }
    const y = yearOf(d.year), v = clean(d.volume);
    const src = clean(d.journal) + ' ' + (v ? v + (y ? ' (' + y + ')' : '') : y);
    return [a, clean(d.title), src.trim(), locDE(d.page)].filter(Boolean).join(', ');
  },
});
def('de_law', {
  label: '德国法律', group: G_OT, lang: 'de', cat: 'law',
  rules: ['第125条：先写条款、后写法律名称；条用§（基本法等用Art.），款用罗马数字，项用Nr.；常用法律可用惯用缩写（GG、BGB、StGB、HGB）；修改过的用“i.d.F.v.+生效日期”，旧版用a.F.。'],
  fields: withCommon('de', [f('article', '条款', { ph: '如 § 58a Abs. 1 Nr. 2（Abs. 自动改为罗马数字）' }), f('law', '法律名称/缩写', { ph: '如 StPO / BGB' }), f('version', '版本', { w: 'third', ph: '如 i.d.F.v. 28.08.1969 / a.F.' })]),
  example: { article: '§ 58a Abs. 1 Nr. 2', law: 'StPO' },
  format(d, ctx) {
    let art = clean(d.article).replace(/Abs\.\s*(\d+)/g, (m, n) => U.toRoman(+n)).replace(/§\s*/, '§ ').replace(/^Art\.?\s*/, 'Art. ');
    return [art, clean(d.law), clean(d.version)].filter(Boolean).join(' ');
  },
});
def('de_case', {
  label: '德国法院案例', group: G_OT, lang: 'de', cat: 'case',
  rules: ['第126条：判例集标明名称、卷号、首页页码，括号注明所引页码，如“BGH NJW 2000, 1560 (1562)”“BVerfGE 75, 369 (380)”；两个判例集用=连接。'],
  fields: withCommon('de', [f('court', '法院', { w: 'third', ph: '如 BGH（BVerfGE时留空）' }), f('rep', '判例集/期刊', { w: 'third', ph: '如 NJW / BVerfGE' }), f('vol', '卷号/年份', { w: 'third' }),
    f('first', '首页', { w: 'third' }), f('pin', '所引页码', { w: 'third' }), f('also', '另一判例集（=）', { ph: '如 BGHZ 132, 119 ff.', adv: true })]),
  example: { court: 'BGH', rep: 'NJW', vol: '2000', first: '1560', pin: '1562' },
  format(d, ctx) {
    let s = [clean(d.court), clean(d.rep), clean(d.vol)].filter(Boolean).join(' ') + (clean(d.first) ? ', ' + clean(d.first) : '') + (clean(d.pin) ? ' (' + clean(d.pin) + ')' : '');
    if (clean(d.also)) s += ' = ' + clean(d.also);
    return s;
  },
});

/* =================== 意大利文 =================== */
def('it_book', {
  label: '意大利文图书/文章', group: G_OT, lang: 'it', cat: 'book', lit: 'book',
  rules: ['第129条：先名后姓；书名斜体，第一个单词首字母大写，其余小写；版次在书名后；页码前加p.，多页可在首页后加s或ss；编者括注a cura di；多卷本以罗马数字标明卷次。', '文集中的文章、报刊文章用in，文章名与刊物名均斜体。', '第134条：再次引用用cit.表示“前引注”。'],
  fields: withCommon('it', [F.authors('Autore 作者'), f('role', '编者（a cura di）', { kind: 'check', w: 'third' }), F.title('Titolo 书名/文章名'), f('inWork', '所载文集/期刊/报纸（in）', { ph: '如 Rivista del diritto commerciale' }),
    f('vol', '卷（罗马数字）及卷名', { w: 'third', ph: '如 Ⅲ, Il contratto' }), f('edition', '版次', { w: 'third' }), f('publisher', '出版社', { w: 'third' }), F.year('年份/日期'), f('issue', '期数（期刊）', { w: 'third' }), F.page('页码', '如 34 s.')]),
  example: { authors: 'Angelo Falzea', title: "L'offerta reale e la liberazione coattiva del debitore", publisher: 'Giuffrè', year: '1947', page: '34 s.' },
  format(d, ctx) {
    const a = enAuthors(Object.assign({}, d, { role: d.role ? 'a cura di' : '' }), ctx, 'it');
    const yr = /\d{4}[-\/.]\d/.test(clean(d.year)) ? itDate(d.year) : yearOf(d.year);
    const vol = clean(d.vol).replace(/^(\d+)/, (m, n) => U.toRoman(+n));
    const parts = [a, ital(clean(d.title))];
    if (clean(d.inWork)) parts.push('in ' + ital(clean(d.inWork)));
    parts.push(vol, edIT(d.edition), clean(d.publisher), yr, clean(d.issue), pagesEN(d.page));
    return parts.filter(Boolean).join(', ');
  },
});

/* =================== 俄文 =================== */
def('ru_book', {
  label: '俄文图书', group: G_OT, lang: 'ru', cat: 'book', lit: 'book',
  rules: ['第135条：书名斜体，不加书名号或引号；再版版次括注；出版社和年份之间用逗号，其他各项之间用句点；页码前加c.；编者标明ред.；两位作者用и，超过三位加и др.。'],
  fields: withCommon('ru', [F.authors('Автор 作者'), f('role', '编者（ред.）', { kind: 'check', w: 'third' }), F.title('Название 书名'), f('edition', '版次', { w: 'third' }), f('publisher', '出版社'), F.year(), F.page('页码')]),
  example: { authors: 'Елена А. Дубовицкая', title: 'Европейское корпоративное право', publisher: 'Вольтерс Клювер Россия', year: '2008', page: '6' },
  format(d, ctx) {
    const a = enAuthors(Object.assign({}, d, { role: d.role ? 'ред.' : '' }), ctx, 'ru');
    const ed = edRU(d.edition);
    let s = (a ? a + '. ' : '') + ital(clean(d.title)) + (ed ? ' ' + ed : '') + '. ' + [clean(d.publisher), yearOf(d.year)].filter(Boolean).join(', ');
    if (clean(d.page)) s += '. с. ' + U.normRange(clean(d.page).replace(/^[cсCС]\.\s*/, ''));
    return s;
  },
});
def('ru_article', {
  label: '俄文期刊/集刊/报纸文章', group: G_OT, lang: 'ru', cat: 'article', lit: 'article',
  rules: ['第136条：论文题目斜体，刊物名称后注明期数，题目与刊物之间用双斜线//连接。', '第137条：集刊文章同样用//连接，集刊名后注明年份。', '第138条：报刊文章题目斜体，附报纸名称和日期。'],
  fields: withCommon('ru', [F.authors('Автор 作者'), F.title('Название 题目'), f('journal', '刊物名称'), f('newspaper', '报纸（不用//）', { kind: 'check', w: 'third' }), F.year('年份/日期'), f('issue', '期（№）', { w: 'third' }), F.page('页码')]),
  example: { authors: 'Вадим А. Виноградов', title: 'Анализ феномена “культура отмены” как инструмента регулирования общественных отношений', journal: 'Журнал российского права', year: '2023', issue: '3', page: '17-30' },
  format(d, ctx) {
    const a = enAuthors(d, ctx, 'ru');
    if (d.newspaper) return (a ? a + '. ' : '') + ital(clean(d.title)) + '. ' + clean(d.journal) + ', ' + dotDate(d.year);
    let s = (a ? a + '. ' : '') + ital(clean(d.title)) + ' // ' + clean(d.journal) + ', ' + yearOf(d.year);
    if (clean(d.issue)) s += '. № ' + clean(d.issue).replace(/^№\s*/, '');
    if (clean(d.page)) s += '. с. ' + U.normRange(clean(d.page));
    return s;
  },
});

/* =================== 日文 =================== */
function jpAuthors(s) {
  const parts = clean(s).replace(/\s*(編|著)$/, '').split(/\s*[＝=、,，・]\s*/).filter(Boolean);
  return parts.join('＝');
}
const jpPage = s => { s = clean(s).replace(/頁$/, ''); if (!s) return ''; return U.normRange(s) + '頁'; };
function finishJA(body, d, ctx) {
  let s = clean(d.intro) + stripEnd(body);
  if (clean(d.transfer)) s += T.fromSep(d, ctx) + '转引自' + stripEnd(clean(d.transfer)).replace(/^转引自\s*/, '');
  if (d.lead === '参照') s += '参照';
  s += '。';
  if (clean(d.note)) s += clean(d.note);
  return s;
}
def('jp_book', {
  label: '日文图书', group: G_OT, lang: 'ja', cat: 'book', lit: 'book',
  rules: ['第143条：书名加『』；属于丛书的可在书名后用括号注明丛书名；出版信息加在『』之后、括号内，出版社与年份用逗号。', '多个作者之间加＝。', '第149条：需提炼、解读、引申的，在末尾写“参照”。', '日文体例中作者、杂志、法规、案例名称用全称，年份用公元纪年。'],
  fields: withCommon('ja', [F.authors('著者 作者', '多人用＝或顿号分隔'), F.title('書名'), f('series', '丛书名', { w: 'third' }), f('publisher', '出版社'), F.year(), F.page('页码', '如 50')]),
  example: { authors: '我妻栄', title: '新訂担保物権法', series: '民法講義Ⅲ', publisher: '有斐閣', year: '1971', page: '50' },
  format(d, ctx) {
    const s = jpAuthors(d.authors) + '『' + clean(d.title).replace(/^『|』$/g, '') + (clean(d.series) ? '（' + clean(d.series) + '）' : '') + '』（' + clean(d.publisher) + '，' + yearOf(d.year) + '年）' + jpPage(d.page);
    if (!/\d{4}/.test(clean(d.year)) && clean(d.year)) ctx.warn('年份应采用公元纪年', '第143条');
    return s;
  },
});
def('jp_article', {
  label: '日文论文（期刊/编著）', group: G_OT, lang: 'ja', cat: 'article', lit: 'article',
  rules: ['第144条：论文名加「」；期刊名称不加符号、不用简称；期刊名后接卷号，刊登年份写在括号内。', '第143条：编辑作品中的文章，编者后加“編”，编辑作品名称加『』。'],
  fields: withCommon('ja', [F.authors('著者 作者'), F.title('論文名'), f('journal', '期刊名（期刊论文）', { ph: '如 民商法雑誌' }), f('vol', '巻', { w: 'third' }), f('no', '号', { w: 'third' }),
    f('editors', '编者（编辑作品）', { ph: '如 金子宏ほか' }), f('book', '编辑作品名称', { ph: '如 租税法と市場' }), f('publisher', '出版社（编辑作品）', { w: 'third' }), F.year(), F.page('页码'), f('ika', '“以下”', { kind: 'check', w: 'third' })]),
  example: { authors: '於保不二雄', title: '付加物及び従物と抵当権', journal: '民商法雑誌', vol: '29', no: '5', year: '1954', page: '1', ika: true },
  format(d, ctx) {
    let s = jpAuthors(d.authors) + '「' + clean(d.title).replace(/^「|」$/g, '') + '」';
    if (clean(d.book)) s += clean(d.editors).replace(/編$/, '') + '編『' + clean(d.book).replace(/^『|』$/g, '') + '』（' + clean(d.publisher) + '，' + yearOf(d.year) + '年）';
    else s += clean(d.journal) + (clean(d.vol) ? clean(d.vol) + '巻' : '') + (clean(d.no) ? clean(d.no) + '号' : '') + (yearOf(d.year) ? '（' + yearOf(d.year) + '年）' : '');
    s += jpPage(d.page) + (d.ika && clean(d.page) ? '以下' : '');
    return s;
  },
});
/* 日本案例：自动展开“最判昭57·7·15民集36·6·1113” */
const ERAS = { '明': 1867, '明治': 1867, '大': 1911, '大正': 1911, '昭': 1925, '昭和': 1925, '平': 1988, '平成': 1988, '令': 2018, '令和': 2018, 'M': 1867, 'T': 1911, 'S': 1925, 'H': 1988, 'R': 2018 };
const JP_COURT = { '大判': ['大審院', '判決'], '大決': ['大審院', '決定'], '大連判': ['大審院', '連合部判決'], '最判': ['最高裁判所', '判決'], '最決': ['最高裁判所', '決定'], '最大判': ['最高裁判所', '大法廷判決'], '最大決': ['最高裁判所', '大法廷決定'] };
const JP_REP = { '民録': ['大審院民事判決録', '輯'], '刑録': ['大審院刑事判決録', '輯'], '民集': [null, '巻'], '刑集': [null, '巻'], '判時': ['判例時報', '号'], '判タ': ['判例タイムズ', '号'], '集民': ['最高裁判所裁判集民事', '号'], '高民集': ['高等裁判所民事判例集', '巻'] };
function parseJPCase(s) {
  s = clean(s).replace(/[・.．]/g, '·');
  const m = s.match(/^(大連判|大判|大決|最大判|最大決|最判|最決|(.+?)(高|地|家|簡)(判|決))\s*(明治|大正|昭和|平成|令和|明|大|昭|平|令|[MTSHR])\s*(\d+|元)\s*·\s*(\d+)\s*·\s*(\d+)\s*(民録|刑録|民集|刑集|判時|判タ|集民|高民集)?\s*([\d·]+)?/);
  if (!m) return null;
  const y = ERAS[m[5]] + (m[6] === '元' ? 1 : +m[6]);
  let court, type;
  if (JP_COURT[m[1]]) [court, type] = JP_COURT[m[1]];
  else { court = m[2] + { '高': '高等裁判所', '地': '地方裁判所', '家': '家庭裁判所', '簡': '簡易裁判所' }[m[3]]; type = m[4] === '判' ? '判決' : '決定'; }
  const out = { court, date: y + '-' + m[7] + '-' + m[8], dtype: type };
  if (m[9]) {
    const rep = JP_REP[m[9]]; const nums = (m[10] || '').split('·').filter(Boolean);
    let full = rep[0];
    if (!full) full = (court === '大審院' ? '大審院' : '最高裁判所') + (m[9] === '民集' ? '民事判例集' : '刑事判例集');
    out.reporter = full;
    if (rep[1] === '輯') { out.vol = nums[0] || ''; out.unit = '輯'; out.page = nums[1] || ''; }
    else if (rep[1] === '巻') { out.vol = nums[0] || ''; out.no = nums.length > 2 ? nums[1] : ''; out.page = nums[nums.length - 1] || ''; out.unit = '巻'; }
    else { out.no = nums[0] || ''; out.page = nums[1] || ''; out.unit = '号'; }
  }
  return out;
}
def('jp_case', {
  label: '日本法院案例', group: G_OT, lang: 'ja', cat: 'case',
  rules: ['第146条：案例名称使用全称并用公元纪年，如“最判昭57·7·15民集36·6·1113”写作“最高裁判所1982年7月15日判決，最高裁判所民事判例集36巻6号1113頁”。'],
  fields: withCommon('ja', [f('abbr', '简写（自动展开）', { w: 'full', ph: '如：最判昭57·7·15民集36·6·1113 / 大判大8·3·3民録25·356' }),
    f('court', '法院', { w: 'third' }), f('date', '日期', { w: 'third' }), f('dtype', '判決/決定', { kind: 'combo', w: 'third', opts: ['判決', '決定', '大法廷判決'] }),
    f('reporter', '判例集', { ph: '如 最高裁判所民事判例集' }), f('vol', '巻/輯', { w: 'third' }), f('no', '号', { w: 'third' }), F.page('页码')]),
  example: { abbr: '最判昭57·7·15民集36·6·1113' },
  format(d, ctx) {
    let x = Object.assign({}, d);
    if (clean(d.abbr)) {
      const p = parseJPCase(d.abbr);
      if (p) { for (const k in p) if (!clean(x[k])) x[k] = p[k]; ctx.info('已将日本年号与简称展开为全称、公元纪年', '第146条'); }
      else ctx.warn('未能识别该简写，请在下方逐项填写', '第146条');
    }
    const unit = x.unit || (/判決録/.test(x.reporter || '') ? '輯' : '巻');
    let s = clean(x.court) + (clean(x.date) ? U.jpDate(x.date) : '') + (clean(x.dtype) || '判決');
    if (clean(x.reporter)) s += '，' + clean(x.reporter) + (clean(x.vol) ? clean(x.vol) + unit : '') + (clean(x.no) ? clean(x.no) + '号' : '') + jpPage(x.page);
    return s;
  },
});

/* ---------- 统一出口：格式化一条引注 ---------- */
const DEFAULT_OPTS = { surnameCase: 'upper', cnTruncate: true, cnKeep: 2, enTruncate: true, enKeep: 1, titleCase: true, expandAbbr: true, stripPRC: true, enJournalStyle: '1', transferSep: '。' };
function makeCtx(opts) {
  const warns = [];
  const push = lv => (m, r) => { if (!warns.some(w => w.m === m)) warns.push({ lv, m, r }); };
  return { opts: Object.assign({}, DEFAULT_OPTS, opts || {}), warns, err: push('error'), warn: push('warn'), info: push('info') };
}
/** 外文文献中误用的全角标点改为半角；人名之间的顿号、全角逗号改为逗号（AI 与手动输入都会出现） */
const FULL = { '，': ', ', '、': ', ', '；': '; ', '：': ': ', '（': ' (', '）': ') ', '！': '! ', '？': '? ' };
function latinPunct(d, t) {
  for (const f of t.fields) {
    const v = d[f.k]; if (typeof v !== 'string' || !v || U.hasCJK(v.replace(/[，、；：（）！？]/g, ''))) continue;
    if (/[，、；：（）！？]/.test(v)) d[f.k] = v.replace(/\s*([，、；：（）！？])\s*/g, (m, c) => FULL[c]).replace(/\s+/g, ' ').replace(/\(\s+/g, '(').replace(/\s+([),;:.!?])/g, '$1').trim();
  }
}
/** 图书、论文没有所引页码时提示（第48条；英文期刊为第105、107条） */
function pageHint(t, d, ctx) {
  if (!/^(book|article)$/.test(t.lit || '') || t.cat === 'web' || ctx.opts.bib) return;
  const k = t.fields.some(f => f.k === 'pin') ? 'pin' : t.fields.some(f => f.k === 'page') ? 'page' : null;
  if (!k || clean(d[k])) return;
  if (k === 'pin' && clean(d.first)) {
    const fp = U.normRange(clean(d.first)), style = clean(d.style) || ctx.opts.enJournalStyle || '1', range = /-/.test(fp) && style === '1';
    ctx.warn((range ? `“${fp}”是文章的起止页，按第105条第一种写法只写首页“${fp.split('-')[0]}”${clean(d.issue) ? '，期号不写' : ''}；如需写出起止页，可在设置中改用第二种写法。` : '') + '没有所引页码：引用文章特定内容时，在首页后写所引页码' + (d.lead ? '；概括引用的可不标' : ''), '第105、107条');
  }
  else ctx.warn(d.lead ? '未标页码：概括引用可不标；引用具体内容时请补充' : '未标页码：引用特定内容须标明页码', t.lang === 'en' ? '第107条' : '第48条');
}
function formatCitation(type, data, opts) {
  const t = T.TYPES[type];
  const ctx = makeCtx(opts);
  if (!t) return { text: '', warns: [{ lv: 'error', m: '未知的文献类型' }] };
  const d = Object.assign({}, data);
  if (t.lang !== 'zh' && t.lang !== 'ja') latinPunct(d, t);
  let body = '';
  try { body = t.format(d, ctx) || ''; } catch (e) { ctx.err('格式化出错：' + e.message); }
  let text;
  if (t.lang === 'zh') text = T.finishZH(body, d, ctx);
  else if (t.lang === 'ja') text = finishJA(body, d, ctx);
  else text = finishLatin(body, d, t.lang, ctx);
  text = text.replace(/，{2,}/g, '，').replace(/,\s*,/g, ',');
  pageHint(t, data, ctx);
  const order = { error: 0, warn: 1, info: 2 };
  ctx.warns.sort((a, b) => order[a.lv] - order[b.lv]);
  return { text, plain: U.toPlain(text), html: U.toHTML(text), warns: ctx.warns, lang: t.lang };
}

Object.assign(T, { formatCitation, makeCtx, DEFAULT_OPTS, parseJPCase, fixV });
})(typeof globalThis !== 'undefined' ? globalThis : this);
