/* ==========================================================
 * 核心模块（三）：文献类型与格式化——中文（第25—94条）
 * ========================================================== */
(function (root) {
'use strict';
const U = root.CiteUtil, P = root.CitePeople;
const { clean, cnText, cnTitle, stripBook, stripQuote, stripEnd, pagesCN, edCN, volCN, cnDate, yearOf, cnToInt } = U;

const TYPES = {};
const ORDER = [];
function def(id, d) { d.id = id; TYPES[id] = d; ORDER.push(id); }

/* ---------- 字段构造 ---------- */
const LEADS = {
  zh: ['', '参见', '见', '又见', '另见'],
  en: ['', 'See', 'Also see'],
  de: ['', 'Vgl.', 'Siehe auch'],
  ru: ['', 'См.'],
  ja: ['', '参照'],
  fr: [''], it: [''],
};
const f = (k, l, x) => Object.assign({ k, l, kind: 'text', w: 'half' }, x || {});
const F = {
  lead: (lang = 'zh') => f('lead', lang === 'ja' ? '末尾提示词' : '引领词', { kind: 'select', opts: LEADS[lang], w: 'third', hint: lang === 'zh' ? '概括引用用“参见”，直接引用原文不加（第8条）' : '' }),
  authors: (l = '作者', ph) => f('authors', l, { w: 'full', ph: ph || '多人用顿号分隔；外籍作者可写 [美]富勒，自动规范为［美］' }),
  role: () => f('role', '著作方式', { kind: 'combo', opts: ['', '主编', '编', '编著', '编译', '整理', '口述', '译注', '修订'], w: 'third', ph: '原创作品留空', hint: '原创作品不写“著”（第27条）' }),
  title: (l = '文献名称', ph) => f('title', l, { w: 'full', ph: ph || '不必加书名号' }),
  translators: () => f('translators', '译者', { ph: '如：郑戈' }),
  page: (l = '页码/章节', ph) => f('page', l, { w: 'third', ph: ph || '如 18、73-75、55,64-68 或 第二章“…”', hint: '概括引用可不标页码（第48条）' }),
  publisher: () => f('publisher', '出版社', { ph: '多家用顿号；不写出版地' }),
  year: (l = '出版年份') => f('year', l, { w: 'third', ph: '如 2020' }),
  url: () => f('url', '网页链接', { w: 'full', ph: 'https://…' }),
  note: () => f('note', '补充说明', { w: 'full', ph: '置于引注之后的说明，如：该章系应松年撰写。', adv: true }),
  transferSep: () => f('transferSep', '“转引自”前的标点', { kind: 'select', w: 'third', opts: [['', '跟随设置'], ['。', '句号'], ['，', '逗号']], adv: true }),
  intro: () => f('intro', '前置说明', { w: 'full', ph: '置于引注之前的说明，如：对前述观点的批评，', adv: true }),
  transfer: () => f('transfer', '转引自', { w: 'full', ph: '无法查阅原文献时，填写二手文献的完整信息（第8条）', adv: true }),
};
const withCommon = (lang, fields) => [F.lead(lang), ...fields, F.transfer(), F.transferSep(), F.intro(), F.note(), ...(lang === 'en' ? [f('also', '网络版（also see）', { w: 'full', ph: '读者不易查找的纸质文献，可同时提供链接', adv: true })] : [])];

/* ---------- 共用片段 ---------- */
function cnAuthors(d, ctx, key = 'authors', roleKey = 'role') {
  const p = P.parseCNPeople(d[key]);
  let role = clean(d[roleKey]) || p.role;
  if (role === '著' || role === '撰') { if (p.role === role) ctx.info('原创作品，作者姓名后省略“著”字', '第27条'); role = ''; }
  else if (p.role && !clean(d[roleKey])) ctx.info(`已将“${p.role}”识别为著作方式`, '第27—28条');
  const names = P.fmtCNPeople(p, ctx, ctx.opts);
  return names ? names + role : '';
}
function joinRole(str, role) {
  str = cnText(str); if (!str) return '';
  return new RegExp(role + '$').test(str) ? str : str + role;
}
function contribCN(d, ctx) {
  let s = '';
  if (clean(d.translators)) {
    const t = clean(d.translators).replace(/\s*译$/, '');
    s += '，' + P.fmtCNPeople(P.parseCNPeople(t), null, { cnTruncate: false }) + '译';
  }
  if (clean(d.proof)) s += '，' + joinRole(clean(d.proof).replace(/\s*校$/, ''), '校');
  if (clean(d.others)) {
    const o = cnText(d.others);
    if (!P.ROLE_RE.test(o)) ctx.warn('“其他贡献者”应以著作方式结尾，如“点校”“整理”“勘校”', '第29—31条');
    s += '，' + o;
  }
  return s;
}
function stripCity(x, ctx) {
  const m = clean(x).match(/^([一-鿿]{2,5}|[A-Z][A-Za-z .]+)\s*[:：]\s*(.+)$/);
  if (m) { ctx && ctx.info(`已删除出版地“${m[1]}”`, '第41条'); return m[2]; }
  return clean(x);
}
function pubCN(d, ctx, suffix) {
  suffix = suffix || '版';
  const p = clean(d.publisher).split(/\s*[、，,；;\/]\s*/).map(x => stripCity(x, ctx)).filter(Boolean).map(cnText).join('、');
  const y = clean(d.year);
  const yr = yearOf(y);
  if (y && !yr) ctx.warn('出版年份应写四位公元纪年', '第41、47条');
  const mon = clean(d.month).match(/\d{1,2}/);
  if (!p && !yr) return '';
  if (!p) ctx.warn('缺少出版社', '第41条');
  if (!yr) ctx.warn('缺少出版年份', '第41条');
  if (/自版$/.test(p)) return yr + '年' + p;
  if (/[“”"]?国立|中央/.test(p)) ctx.warn('台湾地区机构名称不使用“国立”“中央”等表述，无法变通的加引号', '第47条');
  return (p || '〔出版社〕') + (yr ? yr + '年' + (mon ? +mon[0] + '月' : '') + suffix : '');
}
function journalCN(j, ctx) {
  let s = cnText(stripBook(j));
  const X = root.CiteParse;
  if (X && X.canonJournal && s) {
    const c = X.canonJournal(s);
    if (c.known && c.name !== s) { ctx.info(`期刊名称已规范为“${c.name}”`, '第43条'); return c.name; }
    if (!c.known && /学报$/.test(s) && root.CiteJournals && Object.keys(root.CiteJournals.JOURNALS).some(k => k.startsWith(s + '（'))) ctx.warn(`“${s}”有多个版别，期刊名称应注明版别，如“（哲学社会科学版）”`, '第43条');
  }
  const m = s.match(/^(.+?)（([^（）]*?(?:大学|学院|学校)学报)）$/);
  if (m && !/学报/.test(m[1])) { ctx.info(`期刊“${s}”有别名，只写主要名称“${m[1]}”`, '第43条'); s = m[1]; }
  if (/国立/.test(s)) {
    const fix = { '国立台湾大学法学论丛': '台大法学论丛', '国立政治大学法学评论': '政大法学评论', '国立中正大学法学集刊': '中正大学法学集刊' };
    if (fix[s]) { ctx.info(`“${s}”按惯例写作“${fix[s]}”`, '第47条'); s = fix[s]; }
    else ctx.warn('台湾地区期刊名称不使用“国立”，无法变通的加引号', '第47条');
  }
  return s;
}
const issueNum = s => {
  s = clean(s).replace(/^第\s*/, '').replace(/\s*期$/, '');
  if (/^\d+$/.test(s)) return String(+s);
  const n = cnToInt(s); return isNaN(n) ? s : String(n);
};
const verNum = s => { s = clean(s).replace(/^第\s*/, '').replace(/\s*版$/, ''); return /^0*\d+$/.test(s) ? String(+s) : s; };

/** “转引自”前的标点：条目中指定的优先，其次按设置，默认句号 */
const fromSep = (d, ctx) => clean(d.transferSep) || (ctx && ctx.opts && ctx.opts.transferSep) || '。';
function finishZH(body, d, ctx) {
  let s = stripEnd(body);
  if (clean(d.transfer)) s += fromSep(d, ctx) + '转引自' + stripEnd(U.hasCJK(d.transfer) ? cnText(d.transfer) : clean(d.transfer)).replace(/^转引自\s*/, '');
  if (d.lead && d.lead !== '参照') s = d.lead + s;
  if (clean(d.intro)) s = clean(d.intro) + s;
  s += '。';
  if (clean(d.note)) { const n = cnText(d.note); s += /[。？！]$/.test(n) ? n : n + '。'; }
  return s;
}

/* =================== 中文 · 著作与论文 =================== */
def('cn_book', {
  label: '图书（专著/编著/译著）', group: '中文 · 著作与论文', lang: 'zh', cat: 'book', lit: 'book',
  rules: ['第25条：主要作者与作品之间用冒号，其他要素用逗号，同一要素多个信息用顿号。',
    '第27—28条：原创作品不写“著”；主编、编、编著等须写明著作方式。',
    '第29条：译者位于书名之后、出版信息之前；可写校对者。',
    '第33条：外籍作者用［ ］注明国籍，同一国籍只在第一位前标注。',
    '第39—40条：初版不标版次；再版在书名后括注“第×版”；版、卷、册依次排列，不加标点。',
    '第41条：出版社不写所在城市；出版时间只写年份。',
    '第44条：集刊（连续出版物）的卷、辑不加括号。'],
  fields: withCommon('zh', [F.authors(), F.role(), F.title('书名'), f('edition', '版次', { w: 'third', ph: '如 5 或 修订版；初版留空' }),
    f('volume', '卷/册', { w: 'third', ph: '如 第1卷、上册、上卷第1分册' }), f('jikan', '集刊/连续出版物（卷辑不加括号）', { kind: 'check', w: 'third' }),
    F.translators(), f('proof', '校对者', { ph: '如：宋华琳' }), f('others', '其他贡献者', { w: 'full', ph: '如：邓经元、骈宇骞点校 / 陈夏红整理 / 邹荣勘校', adv: true }),
    F.publisher(), F.year(), f('month', '出版月份', { w: 'third', ph: '同年多版时填写', adv: true }), F.page()]),
  example: { authors: '[美]富勒', title: '法律的道德性', translators: '郑戈', publisher: '商务印书馆', year: '2005' },
  format(d, ctx) {
    const a = cnAuthors(d, ctx);
    let t = cnTitle(d.title);
    const em = t.match(/^(.+?)（(第[\d一二三四五六七八九十]+版|修订版|增订版|重排版)）$/) || t.match(/^(.+?)\s*：\s*(第[\d一二三四五六七八九十]+版|修订版|增订版|重排版)$/);
    if (em) { t = em[1]; if (!clean(d.edition)) d.edition = em[2]; ctx.info('版次不属于书名，已移至书名号之后括注', '第26、40条'); }
    if (!t) ctx.err('缺少书名', '第37条');
    let s = (a ? a + '：' : '') + '《' + t + '》';
    const ev = edCN(d.edition) + volCN(d.volume);
    U.volHint(d, ctx);
    if (clean(d.edition) && !edCN(d.edition)) ctx.info('初版图书无须标明“初版”“第1版”', '第40条');
    if (ev) s += d.jikan ? ev : '（' + ev + '）';
    s += contribCN(d, ctx);
    const pub = pubCN(d, ctx);
    if (pub) s += '，' + pub; else ctx.warn('缺少出版信息（出版社与出版年份）', '第41条');
    const pg = pagesCN(d.page); if (pg) s += '，' + pg;
    return s;
  },
});

def('cn_article', {
  label: '期刊论文', group: '中文 · 著作与论文', lang: 'zh', cat: 'article', lit: 'article',
  rules: ['第8条：文章来源于期刊，来源前标注“载”。',
    '第43条：期刊出版信息一般为“××年第×期”；“法学版”“社会科学版”等用括号置于书名号内；期刊更名的写发表当时的名称。',
    '第45条：新闻周刊等杂志注明期次，可括注刊发时间。',
    '第47条：台湾地区期刊卷期从各期刊，年份用公元纪年。',
    '第48条：引用特定内容须标页码。'],
  fields: withCommon('zh', [F.authors(), F.title('论文标题'), F.translators(), f('journal', '期刊名称', { ph: '如：中国社会科学；清华大学学报（哲学社会科学版）' }),
    f('style', '卷期样式', { kind: 'select', w: 'third', opts: [['yq', '××年第×期'], ['vq', '第×卷第×期（××年）'], ['qd', '××年第×期（刊发日期）']] }),
    F.year('年份'), f('volume', '卷', { w: 'third', ph: '卷期样式为“卷”时填写' }), f('issue', '期', { w: 'third', ph: '如 1' }),
    f('date', '刊发日期', { w: 'third', ph: '如 2009-06-22（新闻杂志）', adv: true }), F.page('页码', '如 91')]),
  example: { authors: '季卫东', title: '法律程序的意义——对中国法制建设的另一种思考', journal: '中国社会科学', year: '1993', issue: '1', page: '91' },
  format(d, ctx) {
    const a = cnAuthors(d, ctx);
    const t = cnTitle(d.title);
    if (!t) ctx.err('缺少论文标题', '第37条');
    let s = (a ? a + '：' : '') + '《' + t + '》';
    s += contribCN(d, ctx);
    const j = journalCN(d.journal, ctx);
    if (!j) ctx.err('缺少期刊名称', '第43条');
    const y = yearOf(d.year), n = issueNum(d.issue), v = issueNum(d.volume);
    let info = '';
    const st = d.style || 'yq';
    if (st === 'vq') info = (v ? '第' + v + '卷' : '') + (n ? '第' + n + '期' : '') + (y ? '（' + y + '年）' : '');
    else {
      info = (y ? y + '年' : '') + (n ? (/[期号號辑刊]$/.test(n) ? n : '第' + n + '期') : '');
      if (st === 'qd' && clean(d.date)) info += '（' + cnDate(d.date) + '）';
    }
    if (!y) ctx.warn('缺少年份', '第43条');
    if (!n && st !== 'vq') ctx.warn('缺少期号', '第43条');
    s += '，载《' + (j || '〔期刊名称〕') + '》' + info;
    const pg = pagesCN(d.page); if (pg) s += '，' + pg;
    return s;
  },
});

def('cn_chapter', {
  label: '文集/集刊中的文章', group: '中文 · 著作与论文', lang: 'zh', cat: 'article', lit: 'article',
  rules: ['第9条：汇编作品（多篇独立文章合成的文集）以文章为被引文献，先写文章信息，再写文集信息。',
    '第42条：文集中的文章以“载”字开头，完整标注文集的编者、书名和出版信息。',
    '第44条：集刊书名后直接标注“第×卷”“第×辑”，不加括号；版权页未标主编的不标。',
    '第36条：书名包含作者姓名的个人文集，可省略文集作者。'],
  fields: withCommon('zh', [F.authors(), F.title('文章标题'), F.translators(),
    f('editors', '文集编者', { ph: '如：梁慧星' }), f('edRole', '编者著作方式', { kind: 'combo', w: 'third', opts: ['主编', '编', '编著', '编译', ''] }),
    f('book', '文集名称', { w: 'full', ph: '如：民商法论丛' }), f('edition', '版次', { w: 'third', ph: '如 2' }), f('volume', '卷/辑', { w: 'third', ph: '如 第1卷' }),
    f('bookTrans', '文集译者', { w: 'third', ph: '整本文集的译者', adv: true }), f('jikan', '集刊（卷辑不加括号）', { kind: 'check', w: 'third' }), F.publisher(), F.year(), F.page()]),
  example: { authors: '王保树', title: '股份有限公司机关构造中的董事和董事会', editors: '梁慧星', edRole: '主编', book: '民商法论丛', volume: '第1卷', jikan: true, publisher: '法律出版社', year: '1994', page: '110' },
  format(d, ctx) {
    const a = cnAuthors(d, ctx);
    let s = (a ? a + '：' : '') + '《' + cnTitle(d.title) + '》';
    if (!clean(d.title)) ctx.err('缺少文章标题', '第37条');
    s += contribCN(d, ctx);
    const ep = P.parseCNPeople(d.editors);
    let edRole = d.edRole == null ? (ep.role || '主编') : clean(d.edRole) || ep.role;
    if (edRole === '著') edRole = '';
    const eds = P.fmtCNPeople(ep, ctx, ctx.opts);
    const b = cnTitle(d.book);
    if (!b) ctx.err('缺少文集名称', '第42条');
    s += '，载' + (eds ? eds + edRole + '：' : '') + '《' + (b || '〔文集名称〕') + '》';
    const ev = edCN(d.edition) + volCN(d.volume);
    U.volHint(d, ctx);
    if (ev) s += d.jikan ? ev : '（' + ev + '）';
    if (clean(d.bookTrans)) s += '，' + P.fmtCNPeople(P.parseCNPeople(clean(d.bookTrans).replace(/\s*译$/, '')), null, { cnTruncate: false }) + '译';
    const pub = pubCN(d, ctx); if (pub) s += '，' + pub;
    const pg = pagesCN(d.page); if (pg) s += '，' + pg;
    return s;
  },
});

def('cn_newspaper', {
  label: '报纸文章', group: '中文 · 著作与论文', lang: 'zh', cat: 'article', lit: 'article',
  rules: ['第38条：报纸文章标题含两部分但无主从关系的，用一个字符的空格隔开；可省略引题和副题。',
    '第45条：报纸注明年、月、日和版面；版面序号前不加“0”，不写“第02版”。'],
  fields: withCommon('zh', [F.authors(), F.title('文章标题'), f('paper', '报纸名称', { ph: '如：法制日报' }),
    f('date', '出版日期', { w: 'third', ph: '如 2000-05-21' }), f('edition', '版面', { w: 'third', ph: '如 2' })]),
  example: { authors: '何海波', title: '判决书上网', paper: '法制日报', date: '2000-05-21', edition: '2' },
  format(d, ctx) {
    const a = cnAuthors(d, ctx);
    let s = (a ? a + '：' : '') + '《' + cnTitle(d.title) + '》';
    const p = cnText(stripBook(d.paper));
    if (!p) ctx.err('缺少报纸名称', '第45条');
    s += '，载《' + p + '》' + (clean(d.date) ? cnDate(d.date) : '');
    if (!clean(d.date)) ctx.warn('缺少出版日期', '第45条');
    const v = verNum(d.edition);
    if (/^0\d/.test(clean(d.edition).replace(/^第/, ''))) ctx.info('版面序号前不加“0”', '第45条');
    if (v) s += '，第' + v + '版';
    return s;
  },
});

def('cn_ancient', {
  label: '古籍', group: '中文 · 著作与论文', lang: 'zh', cat: 'book', lit: 'book',
  rules: ['第34条：古籍作者在姓名前用圆括号（）注明朝代；活动延续到民国的不标朝代。',
    '第36条：常用典籍和官修大型典籍可不标作者，如《论语》《资治通鉴》、二十四史。',
    '第39条：古籍的卷册可写在书名后，不加括号。',
    '第46条：刻本、抄本应标明版本信息；常用古籍不涉及内容争议的，可省略出版信息。',
    '第48条：古籍刻本页码有两面的，可用a、b标明。',
    '第14条：常见经典古籍可在正文中夹注书名和篇名，如（《尚书·皋陶谟》）。'],
  fields: withCommon('zh', [f('dynasty', '朝代', { w: 'third', ph: '如 清' }), F.authors('作者', '如：沈家本；常用典籍可留空'), F.title('书名（篇名用中圆点连接）', '如：论语·述而 / 唐会要'),
    f('juan', '卷/篇', { ph: '如：卷三十九《定格令》' }), f('juanInline', '卷次紧接书名（不加逗号）', { kind: 'check', w: 'third' }),
    f('others', '点校/整理者', { ph: '如：邓经元、骈宇骞点校' }), F.publisher(), F.year(),
    f('edType', '版本类型', { kind: 'combo', w: 'third', opts: ['版', '影印本', '活字本', '刻本', '抄本', '石印本'], ph: '默认“版”' }), F.page()]),
  example: { dynasty: '宋', authors: '王溥', title: '唐会要', juan: '卷三十九《定格令》', publisher: '上海古籍出版社', year: '2006', page: '825' },
  format(d, ctx) {
    const p = P.parseCNPeople(d.authors);
    const dyn = clean(d.dynasty).replace(/[（()）\[\]［］【】〔〕]/g, '');
    if (dyn && p.list.length && !p.list[0].dyn) p.list[0].dyn = dyn;
    if (dyn && !P.DYNASTIES.has(dyn)) ctx.warn(`“${dyn}”不是常见朝代名称，请核对`, '第34条');
    const a = P.fmtCNPeople(p, ctx, ctx.opts) + (clean(d.role) || (p.role && p.role !== '著' && p.role !== '撰' ? p.role : ''));
    let s = (a ? a + '：' : '') + '《' + cnTitle(d.title) + '》';
    if (clean(d.juan)) s += (d.juanInline ? '' : '，') + cnText(d.juan);
    s += contribCN(d, ctx);
    const pub = pubCN(d, ctx, clean(d.edType) || '版'); if (pub) s += '，' + pub;
    else if (!a) ctx.info('常用古籍不涉及内容争议的，可以省略出版信息', '第46条');
    const pg = pagesCN(d.page); if (pg) s += '，' + pg;
    return s;
  },
});

def('cn_thesis', {
  label: '学位论文', group: '中文 · 著作与论文', lang: 'zh', cat: 'article', lit: 'article',
  rules: ['第64条：标明学位授予单位、答辩年份和学位层级；引用特定部分应标明页码或章节。', '学位论文已经发表或修改后发表的，一般应引用发表后的文献。'],
  fields: withCommon('zh', [F.authors(), F.title('论文题目'), f('school', '学位授予单位', { ph: '如：中国政法大学' }), F.year('答辩年份'),
    f('degree', '学位层级', { kind: 'select', w: 'third', opts: ['博士', '硕士', '学士'] }), F.page()]),
  example: { authors: '李松锋', title: '游走在上帝与凯撒之间——美国宪法第一修正案中的政教关系研究', school: '中国政法大学', year: '2013', degree: '博士', page: '30' },
  format(d, ctx) {
    const a = cnAuthors(d, ctx);
    let s = (a ? a + '：' : '') + '《' + cnTitle(d.title) + '》';
    const sc = cnText(d.school); if (!sc) ctx.err('缺少学位授予单位', '第64条');
    const y = yearOf(d.year); if (!y) ctx.warn('缺少答辩年份', '第64条');
    s += '，' + (sc || '〔学位授予单位〕') + (y ? y + '年' : '') + (d.degree || '博士') + '学位论文';
    const pg = pagesCN(d.page); if (pg) s += '，' + pg;
    return s;
  },
});

def('cn_conf', {
  label: '会议论文', group: '中文 · 著作与论文', lang: 'zh', cat: 'article', lit: 'article',
  rules: ['第63条：注明会议名称、举办单位、时间、地点；学术团体持续举行的年会，时间、地点可以从略。',
    '会议论文已发表的，原则上应引用发表的版本；明确“请勿援引”的不应援引。'],
  fields: withCommon('zh', [F.authors(), F.title('论文题目'), f('organizer', '举办单位', { ph: '多家用顿号' }),
    f('conf', '会议名称', { ph: '如：“迈向数据法学”研讨会 / 2018年年会' }), f('date', '会议时间', { w: 'third', ph: '如 2017-12-23' }),
    f('place', '会议地点', { w: 'third', ph: '如：北京' }), f('proceedings', '会议论文集名称（如载于论文集）', { w: 'full', ph: '如：第五届中国宪法学青年论坛会议论文集' }), F.page()]),
  example: { authors: '习超', title: '证券监管有偏私吗？', organizer: '清华大学法学院、社会科学学院、数据科学研究院', conf: '“迈向数据法学”研讨会', date: '2017-12-23', place: '北京' },
  format(d, ctx) {
    const a = cnAuthors(d, ctx);
    let s = (a ? a + '：' : '') + '《' + cnTitle(d.title) + '》';
    const dt = clean(d.date) ? cnDate(d.date) : '', pl = cnText(d.place);
    const when = dt + (pl ? (dt ? '于' : '') + pl : '');
    if (clean(d.proceedings)) {
      s += '，载《' + cnTitle(d.proceedings) + '》' + (when ? '，' + when : '');
    } else {
      const org = cnText(d.organizer).split(/\s*[、，,]\s*/).filter(Boolean).join('、');
      const conf = cnText(d.conf);
      if (!conf) ctx.err('缺少会议名称', '第63条');
      s += '，' + org + conf + (/年会$|会议$/.test(conf) ? '论文' : '会议论文') + (when ? '，' + when : '');
      if (!when && !/年会$/.test(conf)) ctx.warn('缺少会议时间、地点（年会可从略）', '第63条');
    }
    const pg = pagesCN(d.page); if (pg) s += '，' + pg;
    return s;
  },
});

def('cn_archive', {
  label: '档案文献', group: '中文 · 著作与论文', lang: 'zh', cat: 'other', lit: 'article',
  rules: ['第65条：标明作者、文献名称、形成时间、保管机构、档案编号。'],
  fields: withCommon('zh', [F.authors(), F.title('文献名称'), f('date', '形成时间', { w: 'third', ph: '如 1943-09-03' }),
    f('holder', '保管机构及全宗', { w: 'full', ph: '如：陕西省档案馆陕甘宁边区高等法院档案' }), f('num', '档案号', { w: 'third', ph: '如 15/149' })]),
  example: { authors: '雷经天', title: '关于边区司法工作检查情形', date: '1943-09-03', holder: '陕西省档案馆陕甘宁边区高等法院档案', num: '15/149' },
  format(d, ctx) {
    const a = cnAuthors(d, ctx);
    let s = (a ? a + '：' : '') + '《' + cnTitle(d.title) + '》';
    if (clean(d.date)) s += '（' + cnDate(d.date) + '）';
    if (clean(d.holder)) s += '，' + cnText(d.holder); else ctx.warn('缺少保管机构', '第65条');
    if (clean(d.num)) s += '，档案号' + clean(d.num).replace(/^档案号[:：]?/, ''); else ctx.warn('缺少档案编号', '第65条');
    return s;
  },
});

def('cn_unpub', {
  label: '访谈/私人通讯/内部资料', group: '中文 · 著作与论文', lang: 'zh', cat: 'other',
  rules: ['第59条：引用未发表文献应特别谨慎，考虑文献私密程度和当事人处境。',
    '第60条：访谈应事先征得被访谈人同意，标明时间、地点或方式。',
    '第61条：私人通讯应征得对方同意，标明通讯方式和时间。',
    '第62条：内部资料原则上应征得同意；涉及国家秘密的不得引用。'],
  fields: withCommon('zh', [f('sub', '类型', { kind: 'select', w: 'third', opts: [['interview', '访谈'], ['phone', '电话访谈'], ['letter', '私人通讯'], ['internal', '内部资料'], ['meeting', '座谈会/会议']] }),
    f('person', '对象（被访谈人/通讯人）', { ph: '如：×××；王名扬教授' }), f('method', '通讯方式', { w: 'third', ph: '如：电子邮件' }),
    f('authors', '作者/单位（内部资料）', { ph: '如：上海市浦东新区人民法院行政审判庭' }), f('title', '名称（内部资料/会议）', { w: 'full', ph: '如：2001年行政庭工作总结' }),
    f('date', '时间', { w: 'third', ph: '如 2000-03-22' }), f('place', '地点', { w: 'half', ph: '如：《最高人民法院公报》编辑部' })]),
  example: { sub: 'letter', person: '王名扬教授', method: '电子邮件', date: '2002-03-08' },
  format(d, ctx) {
    const dt = clean(d.date) ? cnDate(d.date) : '', pl = cnText(d.place), who = cnText(d.person);
    switch (d.sub || 'interview') {
      case 'phone': return '笔者' + (who ? '与' + who : '') + '电话访谈' + (dt ? '，' + dt : '');
      case 'letter': if (!clean(d.method)) ctx.warn('应标明通讯方式', '第61条'); return (who || '×××') + '给笔者的' + (cnText(d.method) || '信件') + (dt ? '，' + dt : '');
      case 'internal': { const a = cnAuthors(d, ctx); return (a ? a + '：' : '') + '《' + cnTitle(d.title) + '》' + (dt ? '，' + dt : '') + (pl ? '，' + pl : ''); }
      case 'meeting': return cnText(d.title) + (dt ? '，' + dt : '') + (pl ? '，' + pl : '');
      default: if (!dt) ctx.warn('应标明访谈时间', '第60条'); return '笔者与' + (who || '×××') + '访谈' + (dt ? '，' + dt : '') + (pl ? '，' + pl : '');
    }
  },
});

/* =================== 中文 · 网络与媒体 =================== */
function urlDateHint(url, ctx) {
  if (/\/(19|20)\d{2}[-\/]?\d{2}[-\/]?\d{2}\b|\/(19|20)\d{2}-\d{2}\//.test(url || '')) ctx.info('网页链接中已含上传日期，可以不重复标明上传日期', '第53条');
}
function cleanUrl(u) { return clean(u).replace(/[。，；,;]+$/, ''); }
def('cn_web', {
  label: '网络文献', group: '中文 · 网络与媒体', lang: 'zh', cat: 'web', lit: 'article',
  rules: ['第50条：有纸质出版物的，原则上引用纸质版；多个网站均有的，引用首发网站。',
    '第51条：作者和文章名之后标明网站名称和上传日期，用“载”字引领；网站名称与上传日期之间不加逗号，上传日期与链接之间加逗号。',
    '第52条：来源信息没有作者的，不写作者；网名照写，必要时括注真名。',
    '第53—54条：网页无上传日期或系动态页面的，标注访问日期，格式为“×年×月×日访问”，不写“最后访问”。',
    '第55条：链接过长的，可不标注。'],
  fields: withCommon('zh', [F.authors('作者', '无作者留空'), F.title('文章标题', '整个网站/栏目可留空'), f('site', '网站名称', { ph: '如：人民网；法国最高行政法院网站' }),
    f('date', '上传日期', { w: 'third', ph: '如 2024-10-12' }), F.url(), f('access', '访问日期', { w: 'third', ph: '仅在无上传日期或动态页面时填写' })]),
  example: { authors: '梁秋坪、郝萍', title: '全国打击治理农村赌博工作现场会召开', site: '人民网', date: '2024-10-12', url: 'http://society.people.com.cn/n1/2024/1012/c1008-40337761.html' },
  format(d, ctx) {
    const a = cnAuthors(d, ctx);
    const t = cnTitle(d.title), site = cnText(d.site), dt = clean(d.date) ? cnDate(d.date) : '', url = cleanUrl(d.url);
    const acc = clean(d.access) ? cnDate(clean(d.access).replace(/\s*(?:最后)?(?:访问)?$/, '')) + '访问' : '';
    let s;
    if (!t && !a) {
      s = site || '';
      if (dt) s += dt;
    } else {
      s = (a ? a + '：' : '') + (t ? '《' + t + '》' : '');
      if (site || dt) s += '，载' + site + dt;
    }
    if (url) s += (s ? '，' : '') + url;
    if (acc) s += '，' + acc;
    if (!site && !url) ctx.warn('应标明网站名称或网页链接', '第51条');
    if (!dt && !acc) ctx.warn('网页没有上传日期的，应标注访问日期', '第53—54条');
    if (dt && acc) ctx.info('已有上传日期，一般不要求注明访问日期', '第54条');
    if (url && url.length > 160) ctx.info('网页链接过长的，可以不标注', '第55条');
    if (url && !/^https?:\/\//.test(url)) ctx.warn('网页链接一般采用 http:// 或 https:// 格式', '第55条');
    urlDateHint(url, ctx);
    return s;
  },
});

def('cn_wechat', {
  label: '微信公众号文章', group: '中文 · 网络与媒体', lang: 'zh', cat: 'web', lit: 'article',
  rules: ['第56条：标明作者、文章名、公众号名称和上传日期，不要求标注网页链接；引用原则上限于原创文章，宜截屏保存。'],
  fields: withCommon('zh', [F.authors(), F.title('文章标题'), f('account', '公众号名称', { ph: '如：中国法律评论' }),
    f('date', '上传日期', { w: 'third', ph: '如 2019-11-19' }), f('url', '链接（可选）', { w: 'full', adv: true })]),
  example: { authors: '刘松山', title: '失信惩戒立法的三大问题', account: '中国法律评论', date: '2019-11-19' },
  format(d, ctx) {
    const a = cnAuthors(d, ctx);
    let s = (a ? a + '：' : '') + '《' + cnTitle(d.title) + '》';
    const acc = stripQuote(d.account).replace(/^微信公众号/, '').replace(/^[“"]|[”"]$/g, '');
    if (!acc) ctx.err('缺少公众号名称', '第56条');
    s += '，载微信公众号“' + cnText(acc) + '”' + (clean(d.date) ? cnDate(d.date) : '');
    if (!clean(d.date)) ctx.warn('缺少上传日期', '第56条');
    const url = cleanUrl(d.url);
    if (url) { s += '，' + url; if (url.length > 160) ctx.info('链接过长，微信公众号文章不要求标注链接', '第55—56条'); }
    return s;
  },
});

def('cn_weibo', {
  label: '微博', group: '中文 · 网络与媒体', lang: 'zh', cat: 'web',
  rules: ['第56条：标明微博账号、上传日期和网页链接，三者之间用逗号隔开。'],
  fields: withCommon('zh', [f('platform', '平台', { kind: 'combo', w: 'third', opts: ['新浪微博', '腾讯微博'], ph: '默认新浪微博' }), f('account', '微博账号', { ph: '如：xiaolwl' }),
    f('date', '上传日期', { w: 'third' }), F.url()]),
  example: { platform: '新浪微博', account: 'xiaolwl', date: '2020-01-31', url: 'https://weibo.com/1139098205/4466768535861595' },
  format(d, ctx) {
    const s = (clean(d.platform) || '新浪微博') + clean(d.account);
    if (!clean(d.url)) ctx.warn('缺少网页链接', '第56条');
    return [s, clean(d.date) ? cnDate(d.date) : '', cleanUrl(d.url)].filter(Boolean).join('，');
  },
});

def('cn_app', {
  label: 'App 文章', group: '中文 · 网络与媒体', lang: 'zh', cat: 'web', lit: 'article',
  rules: ['第56条：标明App名称和上传日期。'],
  fields: withCommon('zh', [F.authors(), F.title('文章标题'), f('app', 'App名称', { ph: '如：学习强国' }), f('date', '上传日期', { w: 'third' })]),
  example: { authors: '莫纪宏', title: '论“中国式现代化”的法治保障', app: '学习强国', date: '2024-06-21' },
  format(d, ctx) {
    const a = cnAuthors(d, ctx);
    const app = stripQuote(clean(d.app).replace(/\s*App$/i, '')).replace(/^[“"]|[”"]$/g, '');
    return (a ? a + '：' : '') + '《' + cnTitle(d.title) + '》，载“' + app + '”App' + (clean(d.date) ? ' ' + cnDate(d.date) : '');
  },
});

def('cn_tv', {
  label: '广播电视节目/音像制品', group: '中文 · 网络与媒体', lang: 'zh', cat: 'web',
  rules: ['第57条：标明电台、电视台和栏目名称、播出时间；必要时标明主持人；可能的话标明网络链接。', '第58条：音像制品标明名称、制作单位和出版时间。'],
  fields: withCommon('zh', [f('host', '主持人', { w: 'third' }), F.title('节目标题'), f('station', '电台/电视台', { ph: '如：中央电视台' }),
    f('program', '栏目名称', { ph: '如：新闻1+1' }), f('date', '播出时间', { w: 'third' }), F.url()]),
  example: { host: '白岩松', title: '新型冠状病毒肺炎，情况如何？', station: '中央电视台', program: '新闻1+1', date: '2020-01-20', url: 'http://tv.cctv.com/2020/01/20/VIDECRZF7PWXb80z86QyB0db200120.shtml' },
  format(d, ctx) {
    let s = (clean(d.host) ? joinRole(d.host, '主持') + '：' : '') + '《' + cnTitle(d.title) + '》';
    const prog = stripQuote(d.program);
    s += '，' + cnText(d.station) + (prog ? '“' + cnText(prog) + '”栏目' : '') + (clean(d.date) ? cnDate(d.date) + '播出' : '');
    if (clean(d.url)) s += '，' + cleanUrl(d.url);
    return s;
  },
});

/* =================== 中文 · 法律与官方文件 =================== */
/** 法律文件名称规范化（第67条） */
function lawName(name, ctx, strip) {
  let n = stripBook(name);
  n = cnText(n).replace(/《/g, '〈').replace(/》/g, '〉');
  if (strip !== false && /^中华人民共和国/.test(n) && n.length > 8 && !/^中华人民共和国(国民经济|政府|主席|国务院)/.test(n)) {
    n = n.replace(/^中华人民共和国/, '');
    ctx && ctx.info('法律名称中的“中华人民共和国”已省略（可在设置中关闭）', '第67条');
  }
  return n;
}
/** 条款项目序数改为阿拉伯数字（第70条） */
function normArticle(s) {
  s = clean(s); if (!s) return '';
  s = s.replace(/\s+/g, '');
  if (/^\d+$/.test(s)) return '第' + s + '条';
  const NUM = '[' + U.CNNUM + '\\d]+';
  s = s.replace(new RegExp('第[（(]?(' + NUM + ')[）)]?(条|款|项|目)', 'g'), (m, n, u) => { const v = cnToInt(n); return isNaN(v) ? m : '第' + v + u; });
  s = s.replace(new RegExp('[（(](' + NUM + ')[）)]项', 'g'), (m, n) => '第' + cnToInt(n) + '项');
  for (const u of ['条', '款']) {
    const re = new RegExp('第([\\d、]+)' + u + '[、，,和及与]第(\\d+)' + u, 'g');
    let prev; do { prev = s; s = s.replace(re, '第$1、$2' + u); } while (s !== prev);
  }
  return s;
}
def('cn_law', {
  label: '法律、法规、规章（含草案）', group: '中文 · 法律与官方文件', lang: 'zh', cat: 'law',
  rules: ['第67条：名称加书名号；“试行”“草案”及刑法修正案序号括注于书名号内；可省略“中华人民共和国”。',
    '第67条：使用业内通行简称的，首次出现时括注“以下简称《×××》”。',
    '第68条：援引法律只需名称和条文序数；法规规章必要时可标制定机关和年份，机关与名称之间不加冒号。',
    '第69条：引用修改过的法律应注明修改年份；已失效的应予注明；草案应标注起草审议的阶段和时间。',
    '第70条：条、款、项、目序数用阿拉伯数字，省略括号；“之一”不改；名称中的序数从原文。'],
  fields: withCommon('zh', [f('organ', '制定机关（法规规章可选）', { ph: '如：公安部' }), f('name', '法律文件名称', { w: 'full', ph: '如：中华人民共和国民法典；行政复议法（修订草案）' }),
    f('version', '版本', { w: 'third', ph: '如 2005年修订 / 2013年修正 / 1989' }), f('repealed', '已失效', { kind: 'check', w: 'third' }),
    f('article', '条款项目', { ph: '如：第一千二百二十四条第一款第（二）项' }), f('alias', '以下简称', { w: 'third', ph: '如：九民纪要', adv: true }),
    f('info', '通过/发布/审议信息', { w: 'full', ph: '如：1984年9月18日国务院发布；2022年10月27日全国人大常委会第一次审议稿' })]),
  example: { name: '中华人民共和国民法典', article: '第一千二百二十四条第一款第（二）项' },
  format(d, ctx) {
    const n = lawName(d.name, ctx, ctx.opts.stripPRC);
    if (!n) ctx.err('缺少法律文件名称', '第67条');
    let organ = cnText(d.organ);
    let s = (organ && !n.includes(organ) ? organ : '') + '《' + n + '》';
    let ver = clean(d.version);
    if (/^\d{4}$/.test(ver)) ver += '年';
    else if (ver) ver = cnText(ver);
    const par = [ver, d.repealed ? '已废止' : '', clean(d.alias) ? '以下简称《' + stripBook(d.alias) + '》' : ''].filter(Boolean).join('，');
    if (par) s += '（' + par + '）';
    const art = normArticle(d.article);
    if (clean(d.article) && art !== clean(d.article).replace(/\s+/g, '')) ctx.info('条款项序数已改为阿拉伯数字', '第70条');
    s += art;
    if (clean(d.info)) s += '，' + stripEnd(cnText(d.info));
    if (/草案/.test(n) && !clean(d.info)) ctx.warn('引用法律草案，应标注起草审议的阶段和时间', '第69条');
    return s;
  },
});

def('cn_decision', {
  label: '法律性质决定/会议决议', group: '中文 · 法律与官方文件', lang: 'zh', cat: 'law',
  rules: ['第68条：全国人大及其常委会法律性质的决定，标明决定机关、名称、时间和会议届次。',
    '第78条：党的全国代表大会、中央委员会及全国人大的决议，写明名称、作出时间和决议机关；有单行本或公报的以其为准。'],
  fields: withCommon('zh', [f('name', '决定/决议名称', { w: 'full' }), f('date', '通过日期', { w: 'third' }),
    f('meeting', '会议', { w: 'half', ph: '如：中国共产党第十八届中央委员会第四次全体会议' }), f('action', '动作', { kind: 'combo', w: 'third', opts: ['通过', '批准', '修正', '修订'] })]),
  example: { name: '中共中央关于全面推进依法治国若干重大问题的决定', date: '2014-10-23', meeting: '中国共产党第十八届中央委员会第四次全体会议', action: '通过' },
  format(d, ctx) {
    const n = lawName(d.name, null, false);
    let s = '《' + n + '》';
    const tail = (clean(d.date) ? cnDate(d.date) : '') + cnText(d.meeting).replace(/^在/, '').replace(/上$/, '') + (clean(d.action) || '通过');
    if (!clean(d.date) || !clean(d.meeting)) ctx.warn('应写明作出时间和决议机关（会议）', '第78条');
    return s + '，' + tail;
  },
});

function normWenhao(s) { return clean(s).replace(/\s+/g, '').replace(/[\[\(（【［〔]\s*(\d{2,4})\s*[\]\)）】］〕]/g, '〔$1〕'); }
def('cn_normdoc', {
  label: '规范性文件/司法解释', group: '中文 · 法律与官方文件', lang: 'zh', cat: 'law',
  rules: ['第72条：标明制定机关、文件名称和文号；没有文号或有其他必要时标明发布日期。',
    '第73条：名称包括制定机关的，机关放在书名号内，否则放在书名号前；联合发文的机关之间用顿号，可只写牵头机关加“等×部委/部门”。',
    '第74条：发文字号中的年份用六角括号〔〕；文号可用逗号分隔，也可用圆括号括注。',
    '第75条：分条款的写“第×条第×款”；原文写“一、”“（一）”的，建议写“第×节第×小节”。',
    '第76条：较早期文件可进一步标明载体；官网发布的可标明链接。'],
  fields: withCommon('zh', [f('organ', '制定机关（名称中不含时填写）', { ph: '如：国务院发布的 / 商务部等九部委联合发布的' }), f('name', '文件名称', { w: 'full', ph: '如：最高人民法院关于适用《中华人民共和国行政诉讼法》的解释' }),
    f('docno', '文号', { w: 'third', ph: '如 法释[2018]1号' }), f('numStyle', '文号样式', { kind: 'select', w: 'third', opts: [['paren', '括注（ ）'], ['comma', '逗号分隔']] }),
    f('date', '发布日期', { w: 'third' }), f('dateStyle', '日期写法', { kind: 'select', w: 'third', adv: true, opts: [['', '……发布'], ['bare', '只写日期'], ['paren', '括注（ ）']] }), f('repealed', '已废止', { kind: 'check', w: 'third' }), f('alias', '以下简称', { w: 'third', adv: true }),
    f('section', '所引位置', { w: 'third', ph: '如：第100条 / 第四节第一小节' }), f('source', '出处/链接', { w: 'full', ph: '如：载……汇编 / https://www.gov.cn/…', adv: true })]),
  example: { name: '最高人民法院关于适用《中华人民共和国行政诉讼法》的解释', docno: '法释[2018]1号', section: '第一百条' },
  format(d, ctx) {
    let n = lawName(d.name, null, false);
    const mm = n.match(/^(.+?)关于/);
    if (mm && /\s/.test(mm[1])) { n = n.replace(mm[1], mm[1].replace(/\s+/g, '、')); ctx.info('联合发文机关之间的空格已改为顿号', '第73条'); }
    const organ = cnText(d.organ);
    let s = (organ && !n.includes(organ.replace(/(等.*|发布的|联合发布的|印发的)$/, '')) ? organ : '') + '《' + n + '》';
    const no = normWenhao(d.docno);
    if (clean(d.docno) && no !== clean(d.docno).replace(/\s+/g, '')) ctx.info('发文字号中的年份已统一为六角括号〔〕', '第74条');
    const extra = [d.repealed ? '已废止' : '', clean(d.alias) ? '以下简称《' + stripBook(d.alias) + '》' : ''].filter(Boolean);
    if ((d.numStyle || 'paren') === 'paren') {
      const par = [no, d.dateStyle === 'paren' && clean(d.date) ? cnDate(d.date) : '', ...extra].filter(Boolean).join('，');
      if (par) s += '（' + par + '）';
    } else {
      if (no) s += '，' + no;
      if (extra.length) s += '（' + extra.join('，') + '）';
    }
    if (clean(d.date) && d.dateStyle !== 'paren') s += '，' + cnDate(d.date) + (d.dateStyle === 'bare' ? '' : '发布');
    if (!no && !clean(d.date)) ctx.warn('没有公布文号的，应标明发布日期', '第72条');
    if (clean(d.section)) { const sec = normArticle(d.section); s += (!no && !clean(d.date) && /^第[\d、]+条/.test(sec) && (d.numStyle || 'paren') === 'paren' && !extra.length ? '' : '，') + sec; }
    if (clean(d.source)) { const src = clean(d.source); s += '，' + (/^https?:/.test(src) ? cleanUrl(src) : stripEnd(cnText(src))); }
    return s;
  },
});

def('cn_standard', {
  label: '国家标准', group: '中文 · 法律与官方文件', lang: 'zh', cat: 'law',
  rules: ['第77条：写明发布机关、标准名称和标准号；必要时注明发布时间。'],
  fields: withCommon('zh', [f('organ', '发布机关', { w: 'full', ph: '多家用顿号' }), f('name', '标准名称', { w: 'full' }), f('num', '标准号', { w: 'third', ph: '如 GB/T 7714-2015' }), f('date', '发布时间', { w: 'third', adv: true })]),
  example: { organ: '国家质量监督检验检疫总局、中国国家标准化管理委员会', name: '信息与文献 参考文献著录规则', num: 'GB/T 7714-2015' },
  format(d, ctx) {
    const organ = cnText(d.organ).split(/\s*[、，,]\s*|\s+/).filter(Boolean).join('、');
    let num = clean(d.num).replace(/(\d)\s*[-–－—]\s*(\d{4})$/, '$1—$2');
    let s = organ + '《' + cnText(stripBook(d.name)) + '》';
    if (num) s += '，' + num; else ctx.warn('缺少标准号', '第77条');
    if (clean(d.date)) s += '，' + cnDate(d.date) + '发布';
    return s;
  },
});

def('cn_report', {
  label: '会议报告/讲话/说明', group: '中文 · 法律与官方文件', lang: 'zh', cat: 'law', lit: 'report',
  rules: ['第79条：写明报告人、报告标题、报告日期和会议名称；报告人与标题之间用冒号。',
    '需要强调报告人身份时用括号标明；题注中的会议名称不放在书名号内。',
    '必要时可注明出版信息、官方公报、官方网站链接。'],
  fields: withCommon('zh', [f('reporter', '报告人', { w: 'third' }), f('identity', '报告人身份（可选）', { w: 'third', ph: '如：最高人民法院院长', adv: true }), F.title('报告标题'),
    f('date', '报告日期', { w: 'third' }), f('meeting', '会议名称', { w: 'half', ph: '如：第十四届全国人民代表大会第一次会议' }),
    f('ending', '结尾', { kind: 'select', w: 'third', opts: [['上', '……上'], ['上的报告', '……上的报告'], ['上的讲话', '……上的讲话']] }),
    f('source', '出处/链接（可选）', { w: 'full', ph: '如：载《国务院公报》2023年第8号 / http://…' })]),
  example: { reporter: '李克强', title: '政府工作报告', date: '2023-03-05', meeting: '第十四届全国人民代表大会第一次会议', ending: '上', source: '载《国务院公报》2023年第8号' },
  format(d, ctx) {
    const rep = cnText(d.reporter) + (clean(d.identity) ? '（' + cnText(d.identity) + '）' : '');
    let s = (rep ? rep + '：' : '') + '《' + cnTitle(d.title) + '》';
    const mt = cnText(d.meeting).replace(/^在/, '').replace(/上(的报告|的讲话)?$/, '');
    if (!clean(d.date) || !mt) ctx.warn('应写明报告日期和会议名称', '第79条');
    s += '，' + (clean(d.date) ? cnDate(d.date) : '') + (mt ? '在' + mt + (d.ending || '上') : '');
    if (clean(d.source)) s += '，' + (/^https?:/.test(clean(d.source)) ? cleanUrl(d.source) : stripEnd(cnText(d.source)));
    return s;
  },
});

def('cn_whitepaper', {
  label: '白皮书', group: '中文 · 法律与官方文件', lang: 'zh', cat: 'law',
  rules: ['第80条：标明发布机关、白皮书名称、发布日期及官方网站链接；正式出版的可提供出版信息。'],
  fields: withCommon('zh', [f('organ', '发布机关'), F.title('白皮书名称'), f('date', '发布日期', { w: 'third' }), f('source', '链接或出版信息', { w: 'full', ph: '如：https://www.gov.cn/… / 人民法院出版社2023年版' })]),
  example: { organ: '国务院新闻办公室', title: '新时代的中国网络法治建设', date: '2023-03-16', source: 'https://www.gov.cn/zhengce/2023-03/16/content_5747005.htm' },
  format(d, ctx) {
    let s = (cnText(d.organ) ? cnText(d.organ) + '：' : '') + '《' + cnTitle(d.title) + '》';
    if (clean(d.date)) s += '，' + cnDate(d.date) + '发布'; else ctx.warn('缺少发布日期', '第80条');
    if (clean(d.source)) s += '，' + (/^https?:/.test(clean(d.source)) ? cleanUrl(d.source) : stripEnd(cnText(d.source)));
    else ctx.warn('应标明官方网站链接或出版信息', '第80条');
    return s;
  },
});

def('cn_foreignlaw', {
  label: '港澳台、外国法律与国际公约（中文）', group: '中文 · 法律与官方文件', lang: 'zh', cat: 'law',
  rules: ['第81—82条：港澳法律文件名称用简体中文加书名号，可标章号、法律公告号、编号及官网链接。',
    '第83条：台湾地区法律文件应注明“我国台湾地区”或“台湾地区”，无法变通处理的名称加引号。',
    '第84条：外国法律视情况标明国别和年份，国别一般置于书名号前；必要时括注外文；特定译本应注明译者和出版信息。',
    '第85条：国际公约名称加书名号，国际组织名称一般置于书名号前；无须注明译者和出版信息。'],
  fields: withCommon('zh', [f('prefix', '国别/地区/国际组织', { ph: '如：英国 / 联合国 / 我国台湾地区' }), f('name', '法律/公约名称', { w: 'full', ph: '如：1996年仲裁法；刑事上诉规则；民法' }),
    f('paren', '括注信息', { ph: '如：Arbitration Act 1996 / 香港法例第221A章 / 1906年' }), f('article', '条款', { w: 'third', ph: '如：第42(3)条' }), F.url()]),
  example: { prefix: '英国', name: '1996年仲裁法', paren: 'Arbitration Act 1996' },
  format(d, ctx) {
    const pre = cnText(d.prefix);
    const tw = /台湾/.test(pre);
    const name = cnText(stripBook(stripQuote(d.name)));
    let s = pre + (tw ? '“' + name + '”' : '《' + name + '》');
    if (tw && !/台湾地区/.test(pre)) ctx.warn('应注明“我国台湾地区”或“台湾地区”', '第83条');
    if (/^中国香港|^香港|^澳门/.test(pre)) ctx.info('港澳法律文件可直接以名称开头，并括注章号或编号', '第81—82条');
    if (clean(d.paren)) s += '（' + clean(d.paren) + '）';
    if (clean(d.article)) s += (tw ? '' : '，') + normArticle(d.article);
    if (clean(d.url)) s += '，' + cleanUrl(d.url);
    return s;
  },
});

def('cn_undoc', {
  label: '联合国文件（中文）', group: '中文 · 法律与官方文件', lang: 'zh', cat: 'law',
  rules: ['第86条：标明文件名称、通过或发布机构、文件编号和时间；必要时提供联合国网页链接。', '第111条：中文是联合国工作语言，一般只需引用中文版本。'],
  fields: withCommon('zh', [F.title('文件名称'), f('organ', '机构与文件性质', { ph: '如：联合国大会决议 / 联合国秘书长报告' }), f('symbol', '文件编号', { w: 'third', ph: '如 A/47/277' }),
    f('date', '日期', { w: 'third' }), f('action', '动作', { kind: 'combo', w: 'third', opts: ['通过', '发布', ''] }), f('loc', '所引位置/其他信息', { ph: '如：第184页 / 出售品编号E.81.IV.3' }), F.url()]),
  example: { title: '世界人权宣言', organ: '联合国大会决议', symbol: '217A(Ⅲ)', date: '1948-12-10', action: '通过' },
  format(d, ctx) {
    const parts = [];
    if (clean(d.title)) parts.push('《' + cnTitle(d.title) + '》');
    parts.push(cnText(d.organ), clean(d.symbol));
    if (clean(d.date)) parts.push(cnDate(d.date) + (d.action == null ? '' : clean(d.action)));
    if (clean(d.loc)) parts.push(/^\d+(\s*[-–—]\s*\d+)?$/.test(clean(d.loc)) ? pagesCN(d.loc) : cnText(d.loc));
    if (clean(d.url)) parts.push(cleanUrl(d.url));
    if (!clean(d.symbol)) ctx.warn('应标明文件编号', '第86条');
    return parts.filter(Boolean).join('，');
  },
});

/* =================== 中文 · 司法案例 =================== */
function caseName(d, ctx) {
  let n = cnText(d.caseName);
  if (!n && (clean(d.plaintiff) || clean(d.defendant))) {
    if (d.criminal) n = cnText(d.defendant) + cnText(d.cause) + '案';
    else n = cnText(d.plaintiff) + '诉' + cnText(d.defendant) + cnText(d.cause) + '案';
  }
  if (!n) return '';
  if (/^[“"《].*[”"》]$/.test(n)) { n = n.replace(/^[“"《]|[”"》]$/g, ''); ctx.info('正式案例名称一般不加引号', '第88条'); }
  if (/(一审|二审|再审|终审)/.test(n)) ctx.info('案例名称一般不写审级', '第88条');
  if (/第三人/.test(n)) ctx.warn('案例名称不写第三人', '第88条');
  if (/纠纷案$/.test(n)) ctx.info('案由从简，一般不写“××纠纷”（官方公布的名称可从原文）', '第88条');
  if (!/案$/.test(n)) n += '案';
  return n;
}
function courtName(c, ctx) {
  let s = cnText(c);
  const m = s.match(/^(.+?)(高院|中院)$/);
  if (m) { s = m[1] + (m[2] === '高院' ? '高级人民法院' : '中级人民法院'); ctx.warn('审判法院应用全称，已将简称展开，请核对', '第89条'); }
  if (/^最高法院?$/.test(s)) { s = '最高人民法院'; ctx.info('审判法院应用全称', '第89条'); }
  return s;
}
function normCaseNo(no, isCourt) {
  let s = clean(no).replace(/\s+/g, '');
  if (isCourt) s = s.replace(/^[\[\(（【［〔](\d{4})[\]\)）】］〕]/, '（$1）');
  else s = s.replace(/^[\[\(（【［〔](\d{4})[\]\)）】］〕]/, '〔$1〕');
  s = s.replace(/([一-鿿])0+(\d+号)$/, '$1$2');
  return s;
}
const caseNameField = () => f('caseName', '案例名称', { w: 'full', ph: '如：苏嘉鸿诉中国证监会行政处罚案（正文已提及可留空）' });
const caseBuilder = () => [
  f('plaintiff', '原告（辅助生成案名）', { w: 'third', adv: true }), f('defendant', '被告/被告人', { w: 'third', adv: true }),
  f('cause', '案由/罪名', { w: 'third', adv: true }), f('criminal', '刑事案件', { kind: 'check', w: 'third', adv: true })];

def('cn_judgment', {
  label: '裁判文书（含复议、处罚、仲裁决定）', group: '中文 · 司法案例', lang: 'zh', cat: 'case',
  rules: ['第87条：优先援引裁判文书，标明案例名称（正文未提及时）、裁判机关、案号、文书类型；行政复议、处罚、仲裁案例参照。',
    '第88条：民事、行政案件“原告诉被告案由案”；刑事案件“被告人罪名案”；可只写第一个当事人加“等”；不写第三人；一般不写审级；不加引号。',
    '第89条：审判法院用全称，案号年份用圆括号（ ）；2016年后案号不带“字”“第”；法院代码开头的“0”不能省略，案件编号开头的“0”可不写。',
    '第91条：裁判时间一般无须标明，必要时以落款时间为准。'],
  fields: withCommon('zh', [caseNameField(), ...caseBuilder(), f('court', '裁判机关', { ph: '如：北京市高级人民法院 / 中国证监会' }), f('caseNo', '案号/文号', { ph: '如：(2018)京行终445号' }),
    f('docType', '文书类型', { kind: 'combo', w: 'third', opts: ['民事判决书', '民事裁定书', '民事调解书', '行政判决书', '行政裁定书', '刑事判决书', '刑事裁定书', '刑事附带民事判决书', '国家赔偿决定书', '行政复议决定书', '行政处罚决定书', '仲裁裁决书'] }),
    f('date', '裁判时间（可选）', { w: 'third', adv: true }), f('source', '其他来源（可选）', { w: 'full', ph: '一般读者不易找到时，可同时提供方便查找的来源', adv: true })]),
  example: { caseName: '苏嘉鸿诉中国证监会行政处罚案', court: '北京市高级人民法院', caseNo: '(2018)京行终445号', docType: '行政判决书' },
  format(d, ctx) {
    const n = caseName(d, ctx);
    const court = courtName(d.court, ctx);
    const isCourt = /法院/.test(court) || (!court && /^[（(〔\[]\s*\d{4}\s*[）)〕\]]\s*(?:最高法|[京津沪渝冀豫云辽黑湘皖鲁新苏浙赣鄂桂甘晋蒙陕吉闽贵粤青藏川宁琼兵军]|[^号]{0,8}[民刑行执赔商知破海][初终再申监提]?|[^号]{0,10}字第)/.test(clean(d.caseNo)));
    const no = normCaseNo(d.caseNo, isCourt);
    if (clean(d.caseNo) && no !== clean(d.caseNo).replace(/\s+/g, '')) ctx.info(isCourt ? '案号年份已统一为圆括号（ ），并去除案件编号前多余的“0”' : '决定书文号年份已统一为六角括号〔〕', isCourt ? '第89条' : '第74、87条');
    const yy = (no.match(/^[（〔](\d{4})[）〕]/) || [])[1];
    if (isCourt && yy && +yy >= 2016 && /字|第\d+号$/.test(no)) ctx.warn('2016年起启用新案号，现行案号不带“字”“第”，请按裁判文书原文核对', '第89条');
    if (!court) ctx.err('缺少裁判机关', '第87条');
    if (!no) ctx.warn('缺少案号', '第89条');
    let dt = clean(d.docType);
    if (!dt) ctx.warn('缺少文书类型', '第89条');
    let s = (n ? n + '，' : '') + court + no + dt;
    if (clean(d.date)) s += '，' + cnDate(d.date);
    if (clean(d.source)) s += '，' + stripEnd(cnText(d.source));
    if (!n) ctx.info('正文已经说明案例名称的，脚注不再重复', '第88条');
    return s;
  },
});

def('cn_guiding', {
  label: '指导性案例', group: '中文 · 司法案例', lang: 'zh', cat: 'case',
  rules: ['第90条：指导性案例一般只标注发布机关、指导性案例序号，并用括号标注发布年份。'],
  fields: withCommon('zh', [caseNameField(), f('organ', '发布机关', { kind: 'select', w: 'third', opts: ['最高人民法院', '最高人民检察院'] }), f('num', '序号', { w: 'third', ph: '如 24' }), f('year', '发布年份', { w: 'third' })]),
  example: { caseName: '荣宝英诉王阳、永诚财产保险股份有限公司江阴支公司机动车交通事故责任纠纷案', organ: '最高人民法院', num: '24', year: '2014' },
  format(d, ctx) {
    const n = caseName(d, ctx);
    const num = clean(d.num).replace(/^第|号$/g, '').replace(/^检例第?/, '');
    const y = yearOf(d.year);
    if (!y) ctx.warn('应括注发布年份', '第90条');
    const organ = d.organ || '最高人民法院';
    const core = organ === '最高人民检察院' ? organ + '指导性案例检例第' + num + '号' : organ + '指导案例' + num + '号';
    if (organ === '最高人民检察院') ctx.info('手册仅给出法院指导案例示例，检察院指导性案例为参照写法', '第90条');
    return (n ? n + '，' : '') + core + (y ? '（' + y + '年）' : '');
  },
});

def('cn_gazette', {
  label: '公报案例', group: '中文 · 司法案例', lang: 'zh', cat: 'case',
  rules: ['第90条：《最高人民法院公报》上的案例，可以只援引公报，不再援引裁判文书（除非需要文本比较）。'],
  fields: withCommon('zh', [caseNameField(), f('gazette', '公报', { kind: 'combo', w: 'half', opts: ['最高人民法院公报', '最高人民检察院公报'] }), F.year('年份'), f('issue', '期', { w: 'third' })]),
  example: { caseName: '陆红霞诉南通市发展和改革委员会政府信息公开答复案', gazette: '最高人民法院公报', year: '2015', issue: '11' },
  format(d, ctx) {
    const n = caseName(d, ctx);
    const g = stripBook(d.gazette) || '最高人民法院公报';
    return (n ? n + '，' : '') + '载《' + cnText(g).replace(/^中华人民共和国/, '') + '》' + (yearOf(d.year) ? yearOf(d.year) + '年' : '') + (clean(d.issue) ? '第' + issueNum(d.issue) + '期' : '');
  },
});

def('cn_casebase', {
  label: '人民法院案例库', group: '中文 · 司法案例', lang: 'zh', cat: 'case',
  rules: ['第90条：引用“人民法院案例库”中的案例，标明案例名称和入库编号。', '第88条：当事人隐名处理的，参考案例库入库案例隐名规则。'],
  fields: withCommon('zh', [caseNameField(), f('code', '入库编号', { ph: '如 2024-18-2-053-001' })]),
  example: { caseName: '车某玲诉朱某芳相邻关系纠纷案', code: '2024-18-2-053-001' },
  format(d, ctx) {
    const n = caseName(d, ctx);
    const code = clean(d.code).replace(/\s+/g, '').replace(/^入库编号[:：]?/, '').replace(/[—–－]/g, '-');
    if (code && !/^\d{4}-\d{2}-\d-\d{3}-\d{3}$/.test(code)) ctx.warn('入库编号格式通常为“2024-18-2-053-001”，请核对', '第90条');
    return (n ? n + '，' : '') + '人民法院案例库' + code;
  },
});

def('cn_casebook', {
  label: '案例选编/媒体报道的案例', group: '中文 · 司法案例', lang: 'zh', cat: 'case',
  rules: ['第90条：找不到裁判文书的，可援引媒体报道、案例选编等来源。', '媒体报道应标明报道信息；案例选编应标明选编的出版信息。'],
  fields: withCommon('zh', [f('sub', '来源', { kind: 'select', w: 'third', opts: [['book', '案例选编'], ['media', '媒体报道']] }), caseNameField(),
    f('editors', '选编编者', { ph: '如：最高人民法院中国应用法学研究所' }), f('edRole', '编者著作方式', { kind: 'combo', w: 'third', opts: ['编', '主编', '编著'] }),
    f('book', '选编书名', { w: 'full', ph: '如：人民法院案例选（1992—1999年合订本）·行政卷' }), F.publisher(), F.year(), f('loc', '位置', { w: 'third', ph: '如：案例51 / 第12页' }),
    f('report', '媒体报道（完整引注）', { w: 'full', kind: 'textarea', ph: '可先用“报纸文章”或“网络文献”类型生成后粘贴到此处' })]),
  example: { sub: 'book', caseName: '宁德市大众影院诉宁德地区工商行政管理局行政处罚案', editors: '最高人民法院中国应用法学研究所', edRole: '编', book: '人民法院案例选（1992—1999年合订本）·行政卷', publisher: '中国法制出版社', year: '2000', loc: '案例51' },
  format(d, ctx) {
    const n = caseName(d, ctx);
    if ((d.sub || 'book') === 'media') {
      const r = stripEnd(cnText(d.report).replace(/^参见/, ''));
      if (!r) ctx.err('缺少媒体报道信息', '第90条');
      return (n ? n + '，' : '') + '参见' + r;
    }
    const ep = P.parseCNPeople(d.editors);
    const role = clean(d.edRole) || ep.role || '编';
    const eds = P.fmtCNPeople(ep, ctx, ctx.opts);
    let s = (n ? n + '，' : '') + '载' + (eds ? eds + role + '：' : '') + '《' + cnTitle(d.book) + '》';
    const pub = pubCN(d, ctx); if (pub) s += '，' + pub;
    if (clean(d.loc)) s += '，' + pagesCN(d.loc);
    return s;
  },
});

root.CiteTypes = { TYPES, ORDER, def, f, F, LEADS, withCommon, fromSep, finishZH, lawName, normArticle, normWenhao, normCaseNo, cleanUrl, issueNum };
})(typeof globalThis !== 'undefined' ? globalThis : this);
