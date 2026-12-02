/* ==========================================================
 * 核心模块（五·补五）：按手册各类格式逐类识别
 * 每一类都由“格式化规则”反推；外文与官方文件类的结果须与原文一致
 *（字母、数字不多不少）才采用，拿不准的不改动原文
 * ========================================================== */
(function (root) {
'use strict';
const U = root.CiteUtil, X = root.CiteParse, T = root.CiteTypes;
const { clean, hasCJK } = U;
const norm = s => String(s || '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
const trimEnd = s => clean(s).replace(/[。.]\s*$/, '');
const out = (type, data) => { try { return U.toPlain(T.formatCitation(type, data, Object.assign({}, T.DEFAULT_OPTS, { cnTruncate: false, enTruncate: false, titleCase: false, expandAbbr: false })).text); } catch (e) { return ''; } };
/** 输出与原文的字母、数字完全一致才采用；via 为识别方式 */
function exact(type, data, s, via, notes) {
  for (const k of Object.keys(data)) { if (typeof data[k] === 'string') data[k] = data[k].trim().replace(/^\*+|\*+$/g, ''); if (data[k] == null || data[k] === '') delete data[k]; }
  return norm(out(type, data)) === norm(s) ? { type, data, conf: 'high', via, notes: notes || [] } : null;
}

/* ---------- 拉丁字母文献的语种 ---------- */
const WORDS = {
  en: 'the of and on for to an by with from at as is its between',
  fr: 'le la les des du de et dans sur au aux un une en pour par ou relatif portant sous contre',
  it: 'il lo la gli le di del della dei delle dello degli nel nella e ed per con un una sul sulla dal dalla al alla',
  de: 'der die das und des im zur zum für von vom dem den ein eine einer als bei über nach aus',
};
const SETS = Object.fromEntries(Object.entries(WORDS).map(([k, v]) => [k, new Set(v.split(' '))]));
const STRONG = {
  fr: /«|»|\b\d+\s?(?:e|er|re)\s+éd\.|\bdir\.,|\bn°\s?\d|\b(?:janvier|février|avril|juin|juillet|août|septembre|octobre|novembre|décembre)\b|\b[Ll]oi n°|\b[Dd]écret|\bThèse\b|\bop\. cit\.|\bMélanges\b/,
  it: /\ba cura di\b|\btrad\. it\b|\b(?:gennaio|febbraio|aprile|maggio|giugno|luglio|agosto|settembre|ottobre|dicembre)\b|\bD\.Lgs\.|\bD\.P\.R\.|\bCass\. civ\.|\bdiretto da\b/,
  de: /\d\.\s*Aufl\.|\bHrsg\.|\bRn\.\s*\d|(?<![.A-Z])S\.\s*\d|\bi\.d\.F\.|\bBand\s+[IVXLC\d]|\bBd\.\s*[IVXLC\d]/,
};
function latinLang(text) {
  const s = String(text || '').replace(/https?:\/\/\S+/g, ' ');
  if (/[Ѐ-ӿ]{3,}/.test(s)) return 'ru';
  for (const k of ['fr', 'it', 'de']) if (STRONG[k].test(s)) return k;
  const n = { en: 0, fr: 0, it: 0, de: 0 };
  for (const w of s.toLowerCase().replace(/\b([ldnscjmt]|qu|dell|nell|sull|all)['’](?=\p{L})/gu, (m, a) => { if (/^(?:dell|nell|sull|all)$/.test(a)) n.it++; else n.fr += 0.5, n.it += 0.4; return ''; }).match(/[\p{L}]+/gu) || []) for (const k in SETS) if (SETS[k].has(w)) n[k]++;
  let best = 'en'; for (const k of ['fr', 'it', 'de']) if (n[k] > n[best]) best = k;
  // 虚词太少时看词尾：意大利文的词绝大多数以元音结尾
  const ws = (s.match(/(?<![\p{L}.])[\p{L}]{4,}(?![\p{L}.])/gu) || []);
  if (n.en === 0 && n.it >= 1 && ws.length >= 4 && ws.filter(w => /[aeioàèéìòù]$/i.test(w)).length / ws.length >= 0.75) return 'it';
  if (best !== 'en' && n[best] < 2) return 'en';
  if (best === 'fr' && n.it > n.fr - 1 && /\b(?:della|delle|dello|degli|nella|gli|diritto|e)\b/.test(s)) return 'it';
  return best;
}

/* ---------- 英文：法律、国际案例、联合国文件 ---------- */
const DATE_EN = '\\d{1,2} [A-Z][a-z]+ \\d{4}|[A-Z][a-z]+ \\d{1,2}, \\d{4}';
function parseENForms(s0) {
  const s = trimEnd(s0); let m;
  const LOC = '(?:,\\s*((?:paras?\\.|p\\.|at)\\s*[\\d\\-–, ]+))?';
  const R = (re, fn) => { const k = s.match(new RegExp(re)); return k ? fn(k) : null; };
  const L = x => clean(x).replace(/^paras?\.\s*/, '').replace(/–/g, '-');
  const via = '国际案例';
  return R('^(.+?),\\s+(Judgment|Advisory Opinion|Order|Merits, Judgment|Preliminary Objections, Judgment),\\s+I\\.?C\\.?J\\.? Reports (\\d{4})' + LOC + '$', k => exact('en_intlcase', { sub: 'icj', name: k[1], doc: k[2], report: k[3], loc: L(k[4]) }, s, via))
    || R('^(.+?),\\s+ICJ (Judgment|Advisory Opinion|Order) of (' + DATE_EN + ')' + LOC + '$', k => exact('en_intlcase', { sub: 'icj2', name: k[1], doc: k[2], date: k[3], loc: L(k[4]) }, s, via))
    || R('^(.+?),\\s+WTO ([A-Z][A-Za-z ]+?),\\s+(WT/[A-Z]+\\d+/[\\w/]+),\\s+adopted on (' + DATE_EN + ')' + LOC + '$', k => exact('en_intlcase', { sub: 'wto', name: k[1], doc: k[2], no: k[3], date: k[4], loc: L(k[5]) }, s, via))
    || R('^(.+?),\\s+ICSID Case No\\. (\\S+?),\\s+(.+?) of (' + DATE_EN + ')' + LOC + '$', k => exact('en_intlcase', { sub: 'icsid', name: k[1], no: k[2], doc: k[3], date: k[4], loc: L(k[5]) }, s, via))
    || R('^(.+?),\\s+(?:ECJ )?Case ([A-Z\\-]*\\d+/\\d+),\\s+(\\[\\d{4}\\] ECR [\\w\\-]+)' + LOC + '$', k => exact('en_intlcase', { sub: 'ecj', name: k[1], no: k[2], report: k[3], loc: L(k[4]) }, s, via))
    || R('^(.+?),\\s+(?:ECJ )?Case ([A-Z\\-]*\\d+/\\d+),\\s+(Judgment|Order|Opinion) of (' + DATE_EN + ')' + LOC + '$', k => exact('en_intlcase', { sub: 'ecj2', name: k[1], no: k[2], doc: k[3], date: k[4], loc: L(k[5]) }, s, via))
    // 联合国文件（第111条）
    || R('^((?:General Assembly|Security Council|Economic and Social Council|Human Rights Council)(?: Resolutions?| Decisions?)?|U\\.?N\\.? Secretary-General|U\\.?N\\.? [A-Z][A-Za-z \\-]+?),\\s+(?:(.+),\\s+)?(No\\. \\d+(?: \\(\\d{4}\\))?|[A-Z]{1,4}/[\\w/.()\\-]+|\\d+[A-Z]? \\([ⅠⅡⅢⅣⅤⅥⅦⅧⅨⅩIVX]+\\)),\\s+(' + DATE_EN + ')$', k => exact('en_undoc', { organ: k[1], title: k[2], symbol: k[3], date: k[4] }, s, '联合国文件'))
    // 美国法律（第109条）
    || R('^(.+?),\\s+(?:(Pub\\. L\\. No\\. [\\d\\-–]+),\\s+)?(?:(§+ ?[^,]+?),\\s+)?(\\d+ (?:Stat\\.|U\\.S\\.C\\.(?:A\\.)?) .+?)(?: \\((\\d{4})\\))?$', k => exact('en_statute', { sys: 'us', name: k[1], number: k[2], section: k[3], source: k[4], year: k[5] }, s, '英文法律'))
    // 欧盟法律（第110条）
    || R('^(.+?),\\s+(\\((?:EU|EC|EEC|EU, Euratom)\\) (?:No )?\\d+/\\d+|\\d{4}/\\d+/(?:EU|EC|EEC))(?:,\\s+([Aa]rt(?:icle)?s?\\.? .+?))?(?:,\\s+(https?:\\S+))?$', k => exact('en_statute', { sys: 'eu', name: k[1], number: k[2], section: k[3], url: k[4] }, s, '英文法律'))
    || R('^((?:Regulation|Directive|Decision) \\((?:EU|EC|EEC)\\) (?:No )?\\d+/\\d+)(?:,\\s+([Aa]rt(?:icle)?s?\\.? .+?))?(?:,\\s+(https?:\\S+))?$', k => exact('en_statute', { sys: 'eu', name: k[1], section: k[2], url: k[3] }, s, '英文法律'))
    || R('^(.+?) (\\[\\d{4}\\] OJ [A-Z] ?\\d+/\\d+)$', k => exact('en_statute', { sys: 'eu', name: k[1], number: k[2] }, s, '英文法律'))
    // 英国法律（第108条）
    || R('^((?:[^,]|,(?= \\())+?\\b(?:Act|Acts|Rules|Regulations?|Order|Ordinance|Measure|Code|Bill|Statute) (?:\\d{4}))(?:,\\s+((?:SI|Ord\\.|Cap\\.)[^,]+))?(?:,\\s+((?:s\\.|ss\\.|§|art\\.|Art\\.|r\\.|reg\\.|part|Part|Chap\\.|Sch\\.).+?))?(?:,\\s+(https?:\\S+))?$', k => exact('en_statute', { sys: 'uk', name: k[1], number: k[2], section: k[3], url: k[4] }, s, '英文法律'));
}

/* ---------- 法文 ---------- */
const DATE_FR = '\\d{1,2}(?:er)? (?:janvier|février|mars|avril|mai|juin|juillet|août|septembre|octobre|novembre|décembre) \\d{4}';
function parseFR(s0) {
  const s = trimEnd(s0); let m;
  if ((m = s.match(new RegExp("^(CE|CC|CA [^,]+|Cass\\.|T\\. confl\\.|Cons\\. const\\.|CEDH|CJUE|Cour d['’]appel [^,]+)(?:,? ((?:ass\\. plén|ch\\. mixte|\\d(?:re|e) civ|com|soc|crim)\\.|ass\\. plén\\.|[A-Z][^,\\d]*?[Cc]h[^,\\d]*|Chambre [^,]+))?, (" + DATE_FR + ')(?:, (?!req|n°|Aff)([^,]+(?:, (?!req|n°|Aff)[^,]+)*))?(?:, ((?:req\\. )?n°\\s?\\S.*|Aff\\. .+))?$')))) {
    const r = exact('fr_case', { court: m[1], chamber: m[2], date: m[3], name: m[4], no: m[5] }, s, '法国案例'); if (r) return r;
  }
  if ((m = s.match(/^(.+?), «\s*(.+?)\s*», (in )?(.+?),? (\d{4})(?:, (p\. .+))?$/))) {
    const r = exact('fr_article', { authors: m[1], title: m[2], inBook: !!m[3], journal: m[4].replace(/,$/, ''), year: m[5], page: (m[6] || '').replace(/^p\. /, '') }, s, '法文论文'); if (r) return r;
  }
  if ((m = s.match(/^(.+?)( dir\.)?, (.+?)(?:, (\d+)\s?e éd\.)?, ([^,]+), (\d{4})(?:, p\. (.+))?$/))) {
    const r = exact('fr_book', { authors: m[1], role: !!m[2], title: m[3], edition: m[4], publisher: m[5], year: m[6], page: m[7] }, s, '法文图书'); if (r) return r;
  }
  return null;
}
/* ---------- 意大利文 ---------- */
function parseIT(s0) {
  const s = trimEnd(s0); let m;
  if ((m = s.match(/^(.+?)( \(a cura di\))?, (.+?)(?:, in ([^,]+(?:, [A-Z][^,\d]+)?))?(?:, ([ⅠⅡⅢⅣⅤⅥⅦⅧⅨⅩIVX]+(?:, [^,\d]+)?))?(?:, (\d+) ed\.)?, ([^,]+), (\d{4})(?:, p\. (.+))?$/))) {
    const r = exact('it_book', { authors: m[1], role: !!m[2], title: m[3], inWork: m[4], vol: m[5], edition: m[6], publisher: m[7], year: m[8], page: m[9] }, s, '意大利文图书'); if (r) return r;
  }
  if ((m = s.match(/^(.+?), (.+?), in ([^,]+), (\d{1,2} [a-z]+ \d{4}|\d{4})(?:, ([ⅠⅡⅢⅣⅤⅥⅦⅧⅨⅩIVX]+))?(?:, (\d+))?(?:, p\. (.+))?$/))) {
    const r = exact('it_book', { authors: m[1], title: m[2], inWork: m[3], year: m[4], issue: [m[5], m[6]].filter(Boolean).join(', '), page: m[7] }, s, '意大利文文章'); if (r) return r;
  }
  return null;
}
/* ---------- 俄文 ---------- */
const RU_N = '(?:[А-ЯЁ][а-яё\\-]+|[А-ЯЁ]\\.)(?:\\s+(?:[А-ЯЁ][а-яё\\-]+|[А-ЯЁ]\\.))+', RU_A = '(' + RU_N + '(?:(?:,| и)\\s+' + RU_N + ')*(?: и др)?(?:, ред)?)';
function parseRU(s0) {
  const s = trimEnd(String(s0).replace(/（注：[^）]*）/g, '')); let m;
  if ((m = s.match(new RegExp('^' + RU_A + '\\.\\s+(.+?) // (.+?),? (\\d{4})(?:\\. № ?(\\S+?))?(?:\\. [сcСC]\\. ?([\\d\\-–]+))?$')))) { const r = exact('ru_article', { authors: m[1], title: m[2], journal: m[3], year: m[4], issue: m[5], page: m[6] }, s, '俄文文章'); if (r) return r; }
  if ((m = s.match(new RegExp('^' + RU_A + '\\.\\s+(.+?)(?: \\((\\d+)-е издание\\))?\\. ([^.]+(?:\\. ?: ?[^.]+)?), (\\d{4})(?:\\. [сcСC]\\. ?([\\d\\-–]+))?$')))) { const r = exact('ru_book', { authors: m[1].replace(/, ред$/, ''), role: /, ред$/.test(m[1]), title: m[2], edition: m[3], publisher: m[4], year: m[5], page: m[6] }, s, '俄文图书'); if (r) return r; }
  if ((m = s.match(new RegExp('^' + RU_A + '\\.\\s+(.+?)\\. ([^.]+?), (\\d{2}\\.\\d{2}\\.\\d{4})$')))) { const r = exact('ru_article', { authors: m[1], title: m[2], journal: m[3], newspaper: true, year: m[4] }, s, '俄文报刊'); if (r) return r; }
  return null;
}
/* ---------- 德文：评注、法律、案例 ---------- */
function parseDEForms(s0) {
  const s = trimEnd(s0); let m;
  if ((m = s.match(/^([^,]+), in (.+?)(?:, (?:Band|Bd\.) ([IVXLC\d]+))?(?:, (\d+)\. Aufl\.)?, ([^,]+), (\d{4}|\d{2}\.\d{2}\.\d{4}), ((?:§|Art\.).+)$/))) { const r = exact('de_commentary', { authors: m[1], work: m[2], band: m[3], edition: m[4], publisher: m[5], year: m[6].replace(/^(\d{2})\.(\d{2})\.(\d{4})$/, '$3-$2-$1'), page: m[7] }, s, '德国法律评注'); if (r) return r; }
  if ((m = s.match(/^((?:§§?|Art\.)\s*\d+\w*(?:\s+(?:Abs\.\s*\d+|[ⅠⅡⅢⅣⅤⅥⅦⅧⅨⅩIVX]+|S\.\s*\d+|Nr\.\s*\d+|Alt\.\s*\d+|Hs\.\s*\d+))*)\s+([A-ZÄÖÜ][\wÄÖÜäöüß]*(?:[ \w()ÄÖÜäöüß\-]*\w\)?)?)(?:\s+(i\.d\.F\.v\. .+|a\.F\.|n\.F\.))?$/))) { const r = exact('de_law', { article: m[1], law: m[2], version: m[3] }, s, '德国法律'); if (r) return r; }
  if ((m = s.match(/^(?:(BGH|BVerfG|BVerwG|BAG|BFH|BSG|RG|KG|EuGH|(?:OLG|LG|AG|VG|OVG|VGH) [A-ZÄÖÜ][\wäöüß\-]+) )?([A-Z][A-Za-zÄÖÜäöüß\-]*(?:-RR)?) (\d{1,4}), (\d+)(?: \((\d+)\))?(?: = (.+))?$/)) && (m[1] || /^(?:BVerfGE|BGHZ|BGHSt|RGZ|RGSt|BVerwGE|BAGE|BFHE|BSGE)$/.test(m[2]))) { const r = exact('de_case', { court: m[1], rep: m[2], vol: m[3], first: m[4], pin: m[5], also: m[6] }, s, '德国案例'); if (r) return r; }
  return null;
}
/* ---------- 日文判例（全称） ---------- */
function parseJPCaseFull(s0) {
  const s = clean(s0).replace(/。$/, '');
  const m = s.match(/^(大審院|最高裁判所|[一-鿿]{2,8}(?:高等|地方|家庭|簡易)裁判所)\s*(\d{4}年\d{1,2}月\d{1,2}日)(大法廷判決|判決|決定)[，,、](.+?)(\d+)(巻|輯)(?:(\d+)号)?(\d+(?:-\d+)?)頁$/);
  if (!m) return null;
  return exact('jp_case', { court: m[1], date: m[2], dtype: m[3], reporter: m[4], vol: m[5], no: m[7], page: m[8] }, s, '日本判例');
}

/* ---------- 中文：档案、访谈、微博、节目、报告、白皮书、案例选编、古籍、会议论文集 ---------- */
const D = '(\\d{4}年\\d{1,2}月(?:\\d{1,2}日)?)', URLRE = '(https?:\\/\\/\\S+?)';
function parseCNForms(s0) {
  const s = clean(s0).replace(/[。.]\s*$/, ''); let m;
  const R = (re, fn) => { const k = s.match(new RegExp(re)); return k ? fn(k) : null; };
  // 出处：公报、出版信息或链接
  const srcOK = x => !x || /^(?:载《[^》]+》.*|https?:\S+|[一-鿿（）]+(?:出版社|印书馆|书局)\d{4}年版(?:，第[\d\-、]+页)?)$/.test(x);
  return R('^(?:([^：《]{2,30})：)?《(.+)》（' + D + '）[，,](.+?档案)[，,]档案号[:：]?(.+)$', k => exact('cn_archive', { authors: k[1], title: k[2], date: k[3], holder: k[4], num: k[5] }, s, '档案文献'))
    || R('^笔者(?:与([^，]{2,20}))?(电话)?访谈[，,]' + D + '(?:[，,](.{2,40}))?$', k => exact('cn_unpub', { sub: k[2] ? 'phone' : 'interview', person: k[1], date: k[3], place: k[4] }, s, '访谈'))
    || R('^([^，：《]{2,20})给笔者的([^，]{2,10})[，,]' + D + '$', k => exact('cn_unpub', { sub: 'letter', person: k[1], method: k[2], date: k[3] }, s, '私人通讯'))
    || R('^([^，：《]{4,40}(?:座谈会|研讨会|论证会|会议))[，,]' + D + '[，,]([^，]{2,30})$', k => exact('cn_unpub', { sub: 'meeting', title: k[1], date: k[2], place: k[3] }, s, '座谈会'))
    || R('^(新浪微博|腾讯微博|微博)[“"「]?([^，”"」]{2,30})[”"」]?[，,]' + D + '[，,]' + URLRE + '$', k => exact('cn_weibo', { platform: k[1], account: k[2], date: k[3], url: k[4] }, s, '微博'))
    || R('^(?:([^：《]{2,20})主持：)?《(.+)》[，,]([^“，]+?)“([^”]+)”(?:栏目|节目)' + D + '播出(?:[，,]' + URLRE + ')?$', k => exact('cn_tv', { host: k[1], title: k[2], station: k[3], program: k[4], date: k[5], url: k[6] }, s, '广播电视节目'))
    || R('^([^：《（]{2,20})(?:（([^）]+)）)?：《(.+?)》[，,]' + D + '在(.+?)(上的报告|上的讲话|上)(?:[，,](.+))?$', k => (srcOK(k[7]) ? exact('cn_report', { reporter: k[1], identity: k[2], title: k[3], date: k[4], meeting: k[5], ending: k[6], source: k[7] }, s, '会议报告') : null))
    || R('^([^：《]{4,30}(?:办公室|法院|检察院|部|委员会|总局|局|署))：《(.+)》[，,]' + D + '发布(?:[，,](.+))?$', k => (srcOK(k[4]) ? exact('cn_whitepaper', { organ: k[1], title: k[2], date: k[3], source: k[4] }, s, '白皮书') : null))
    || R('^([^《]{4,80}案)[，,]载([^：《]{2,40}?)(编|主编|编著)：《(.+)》[，,](.{2,30}?)(\\d{4})年版(?:[，,](.+))?$', k => exact('cn_casebook', { sub: 'book', caseName: k[1], editors: k[2], edRole: k[3], book: k[4], publisher: k[5], year: k[6], loc: k[7] }, s, '案例选编'))
    || R('^([^：《]{2,30})：《(.+?)》[，,]载《([^》]*论文集)》[，,]' + D + '于([^，]+)(?:[，,](第.+页))?$', k => exact('cn_conf', { authors: k[1], title: k[2], proceedings: k[3], date: k[4], place: k[5], page: k[6] }, s, '会议论文'))
    || R('^[（(\\[［〔【]([一-鿿]{1,4})[）)\\]］〕】]([^：《]{2,20}?)：《([^》]+)》([，,]?)(卷[^，,《]*(?:《[^》]+》)?)?(?:[，,]([^，,]*?(?:点校|整理|校注|校点|校)))?[，,]([^，,]{2,30}?)(\\d{4})年(版|影印本|活字本|刻本|抄本|石印本)(（[^）]+）)?(?:[，,](第.+))?$', k => {
      const d = { dynasty: k[1], authors: k[2], title: k[3], juan: k[5], juanInline: !!k[5] && !k[4], others: k[6], publisher: k[7], year: k[8], edType: k[9] === '版' ? '' : k[9] + (k[10] || ''), page: k[11] };
      return exact('cn_ancient', d, s, '古籍');
    })
    // 香港法例：《×××》（香港法例第×章），第×条
    || R('^《([^》]+)》（(香港法例第[^）]+章)）(?:[，,](第.+条))?$', k => exact('cn_foreignlaw', { name: k[1], paren: k[2], article: k[3] }, s, '香港法律'));
}

/* ---------- 通用的核对：自由填写的字段里不应是评论、残句 ---------- */
const FREE = ['site', 'source', 'info', 'school', 'organ', 'court', 'publisher', 'journal', 'paper', 'station', 'holder', 'conf', 'meeting', 'account', 'num'];
const BAD = /^[、，。；：和及与]|(?:认为|指出|主张|观点|也持|均持|同样|规定[：:]|要求[，,]|即《|例如|但是|因此|笔者)/;
function fieldsSane(type, data) {
  for (const k of FREE) {
    const v = clean((data || {})[k]); if (!v) continue;
    if (BAD.test(v)) return false;
    if (!/^https?:/.test(v) && !/https?:/.test(v) && v.length > 70) return false;
  }
  return true;
}
/** 拉丁字母文献：原文中的词（4 个字母以上）、数字是否都写进了结果 */
const SKIP = new Set('https http visited accessed last available online retrieved edition also edited translated press eds see'.split(' '));
function lostLatin(raw, type, data, notes) {   // notes 中已说明去掉的不算
  const fold = s => String(s || '').normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
  const strip = s => fold(String(s).replace(/https?:\/\/\S+/g, ' ').replace(/[\[(]?\b(?:last )?(?:visited|accessed)(?: on)?\b[^,;]*$/i, ' ').replace(/\bdoi\S*\s*10\.\S+/gi, ' '));
  let o = ''; try { o = U.toPlain(T.formatCitation(type, data, T.DEFAULT_OPTS).text); } catch (e) { /* 只看字段 */ }
  const hay = fold((notes || []).join(' ') + ' ' + o + ' ' + Object.values(data || {}).filter(v => typeof v === 'string').join(' ')), s = strip(X.stripNumber(raw).body);
  const words = [...new Set(s.match(/[\p{L}]{4,}/gu) || [])].filter(w => !SKIP.has(w) && !hay.includes(w));
  const have = new Set((hay.match(/\d+/g) || []).map(Number)), nums = [...new Set((s.match(/\d+/g) || []).map(Number))].filter(n => !have.has(n) && ![...have].some(h => h > 99 && String(h).endsWith(String(n))));
  return { words, nums };
}

Object.assign(X, { latinLang, parseENForms, parseFR, parseIT, parseRU, parseDEForms, parseJPCaseFull, parseCNForms, fieldsSane, lostLatin });
})(typeof globalThis !== 'undefined' ? globalThis : this);
