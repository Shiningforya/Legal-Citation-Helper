/* ==========================================================
 * 核心模块（六·续）：文献文件元信息识别（3.3 重写）
 *   每个字段从多个来源收集候选：文件元数据、文中引用格式、标注字段、首页版面、
 *   页眉页脚、文件名……按来源可靠程度、文字是否干净、是否在正文中出现、
 *   各来源是否互相印证打分，取得分最高者；彼此印证时保留更完整的写法（如带副标题、标点）
 * ========================================================== */
(function (root) {
'use strict';
const U = root.CiteUtil, X = root.CiteParse;
const { clean, hasCJK, cnToInt } = U;

/* ---------- 文字规整 ---------- */
// 全角数字、字母转半角（不动中文标点）；去掉无法显示的字形、私用区字符、零宽字符；去掉汉字之间的空格
const GARBAGE = /[�□■▯-\u0000-\u0008\u000B\u000C\u000E-\u001F​-‏⁠﻿]/g;
const halfWidth = s => String(s || '').replace(/[０-９Ａ-Ｚａ-ｚ．／－]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0)).replace(/　/g, ' ');
const CJ = '\\u3400-\\u9fff\\uf900-\\ufaff（）《》〈〉“”‘’：；，。、？！——…·';
const SQUEEZE = new RegExp(`(?<=[${CJ}])[ \\t]+(?=[${CJ}])`, 'g');
function normLine(s) {
  return halfWidth(s).replace(GARBAGE, '').replace(/(?<=\d)\s*[〇○]\s*(?=\d)/g, '0').replace(SQUEEZE, '').replace(/(?<=\d)\s+(?=\d)/g, '').replace(/[ \t]+/g, ' ').trim();
}
/** 标题标点整理：<<>> → 《》，-- / ——— → ——，汉字之间的半角括号 → 全角 */
function tidyTitle(t) {
  return String(t || '').replace(/<<\s*/g, '《').replace(/\s*>>/g, '》').replace(/\s*(?:-{2,}|－{2,}|—{3,}|(?<![\d—])—(?![\d—]))\s*/g, '——')
    .replace(/(?<=[\u4e00-\u9fff》”])\s*\(\s*(?=[\u4e00-\u9fff《“])/g, '（').replace(/(?<=[\u4e00-\u9fff》”])\s*\)/g, '）')
    .replace(/[*＊]+$/, '').replace(/\s+(?=——)|(?<=——)\s+/g, '').trim();
}
const normT = s => halfWidth(s).normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{S}]/gu, '');
const garbageRatio = s => { const t = String(s || ''); if (!t) return 1; const bad = (t.match(/[�□-?？]/g) || []).length; return bad / t.length; };

/* ---------- 文件名 ---------- */
const NAME_TOKEN = /^(?:[\u4e00-\u9fff]{2,4}|[\u4e00-\u9fff]{1,6}(?:[·‧][\u4e00-\u9fff]{1,10})+)$/;
// 常见姓氏（含复姓与常见繁体写法），用于判断“像不像人名”
const SURNAME1 = new Set([...'王李张刘陈杨黄赵吴周徐孙马朱胡郭何高林罗郑梁谢宋唐许韩冯邓曹彭曾肖田董袁潘于蒋蔡余杜叶程苏魏吕丁任沈姚卢姜崔钟谭陆汪范金石廖贾夏韦付方白邹孟熊秦邱江尹薛闫段雷侯龙史陶黎贺顾毛郝龚邵万钱严覃武戴莫孔向汤常温康施文牛樊葛邢安齐易乔伍庞颜倪庄聂章鲁岳翟殷詹申欧耿关兰焦俞左柳甘祝包宁尚符舒阮柯纪梅童凌毕单季裴霍涂成苗谷盛曲翁冉骆蓝路游辛靳管柴蒙鲍华喻祁蒲房滕屈饶解牟艾尤阳时穆农司卓古吉缪简车项连芦麦褚娄窦戚岑景党宫费卜冷晏席卫米柏宗瞿桂全佟应臧闵苟邬边卞姬师和仇栾隋商刁沙荣巫寇桑郎甄丛仲虞敖巩明佘池查麻苑迟邝官封谈匡鞠惠荆乐冀郁胥南班储原栗燕楚鄢劳谌奚皮粟冼蔺楼盘满闻位厉伊仝区郜海阚花权强帅屠豆朴盖练廉禹井祖漆巴丰支卿国狄平计索宣晋相初门云容敬来扈晁芮都普阙浦戈伏鹿薄邸雍辜羊阿乌母裘亓修邰赫杭况那宿鲜印逯隆茹诸战慕危玉银亢嵇公哈湛宾戎勾茅利於呼居揭干但尉冶斯元束檀衣信展阴昝智幸奉植衡富尧闭由陳張劉黃趙吳鄭譚鄧馮蔣葉蘇呂盧錢嚴龔湯賀顧溫閻聶鄒孫楊許韓謝羅陸鍾洪傅萧蕭阎赖賴丘莊萬範關鄔紀駱藍饒陽時農簡車項連麥婁竇費衛畢單戴習庫闕謀甯']);
const SURNAME2 = /^(欧阳|司马|上官|诸葛|东方|皇甫|尉迟|公孙|慕容|长孙|宇文|司徒|夏侯|轩辕|令狐|端木|百里|呼延|南宫|西门|独孤|万俟|闻人|赫连|澹台|申屠|钟离|太史|公羊|濮阳|歐陽|司馬|諸葛)/;
const looksCNName = n => NAME_TOKEN.test(n) && (/[·‧]/.test(n) || SURNAME2.test(n) || SURNAME1.has(n[0]));
/** 标题是否“像标题”：中文至少 4 个汉字且以文字为主；外文至少几个完整单词 */
// 数据库与下载站在首页加印的名称、水印，不能当作标题
const BANNER = /(国家哲学社会科学学术期刊数据库|国家哲学社会科学文献中心|中国知网|CNKI|中国学术期刊|万方数据|维普资讯|维普网|超星|读秀|北大法宝|北大法意|法信|National Social Sciences Database|下载自|本文献由|仅供个人学习|版权所有)/i;
function plausibleTitle(v, zhDoc) {
  if (/^\s*(doi\b|10\.\d{4,9}\/|https?:)/i.test(String(v || ''))) return false;
  const t = String(v || ''); if (!t || BANNER.test(t)) return false;
  const cjk = (t.match(/[\u4e00-\u9fff]/g) || []).length, letters = (t.match(/[A-Za-z]/g) || []).length, digits = (t.match(/\d/g) || []).length;
  // 乱码：同一个字反复出现（如“一一一一”）
  const freq = {}; let top = 0; for (const ch of t.replace(/[\s\p{P}]/gu, '')) top = Math.max(top, (freq[ch] = (freq[ch] || 0) + 1));
  if (/(.)\1{3,}/.test(t) || (t.length >= 8 && top / t.length > 0.3)) return false;
  if (zhDoc) return cjk >= 4 && cjk / t.length >= 0.5 && digits / t.length < 0.3;
  const words = t.split(/\s+/).filter(w => /^[A-Za-z][a-z'’-]{2,}/.test(w)).length;
  return words >= 2 && letters / t.length >= 0.6;
}
const bigramSim = (a, b) => { a = normT(a); b = normT(b); if (!a || !b) return 0; const g = s => { const m = new Map(); for (let i = 0; i < s.length - 1; i++) { const k = s.slice(i, i + 2); m.set(k, (m.get(k) || 0) + 1); } return m; }; const A = g(a), B = g(b); let n = 0; for (const [k, v] of A) n += Math.min(v, B.get(k) || 0); return (2 * n) / Math.max(1, a.length + b.length - 2); };
const ORG_AUTHOR = /^[\u4e00-\u9fff]{2,24}(课题组|研究组|编写组|调研组|委员会|人民法院|人民检察院|法院|检察院|研究院|研究中心|中心|办公室|研究所)$/;
/** Zotero 文件名中“ _ ”“ - 年份 - ”前的作者：只要像人名（不查姓氏表）或机构名即可 */
function splitNamesLoose(s) {
  const raw = clean(s).replace(/\s*等$/, '');
  let list = raw.split(/\s*(?:[、,，;；]|\s+)\s*/).filter(Boolean);
  if (list.length === 1) { const m = raw.match(/^([\u4e00-\u9fff]{2,4})[和与及]([\u4e00-\u9fff]{2,4})$/); if (m) list = [m[1], m[2]]; }
  return list.length && list.length <= 8 && list.every(x => NAME_TOKEN.test(x) || ORG_AUTHOR.test(x) || /^[A-Za-z][A-Za-z.\- ]{2,40}$/.test(x)) ? list : null;
}
function splitNames(s) {
  const raw = clean(s).replace(/(等|著|编著|主编|编|译)$/, '');
  let list = raw.split(/\s*(?:[、,，;；]|\s+)\s*/).filter(Boolean);
  // “于海涌和郭嵘”“张三与李四”
  if (list.length === 1) { const m = raw.match(/^([一-鿿]{2,4})[和与及]([一-鿿]{2,4})$/); if (m) list = [m[1], m[2]]; }
  return list.length && list.length <= 8 && list.every(looksCNName) ? list : null;
}
const JUNK_NAME = /^(download|untitled|document|scan(?:ned)?|new|file|image|img|paper|article|fulltext|full text|未命名|下载|文档|新建|论文|文件|扫描件?)\b/i;
/** 从文件名推断标题、作者、年份。返回 { title, authors[], year, how } 或 null */
function parseFileName(name) {
  let base = halfWidth(String(name || '')).replace(/\.[a-z0-9]{2,5}$/i, '').replace(GARBAGE, '');
  base = base.replace(/\s*[（(]\s*\d{1,2}\s*[)）]\s*$/, '').replace(/[_\s-]*(副本|copy|全文|cnki|知网|caj|pdf)$/i, '').replace(/^\s*\d{1,3}[._\-、\s]+(?=[一-鿿《])/, '').trim();
  if (!base || JUNK_NAME.test(base) || (!hasCJK(base) && !/[a-z]{4}/i.test(base))) return null;
  let m;
  // Zotero 默认：作者 - 年份 - 标题
  if ((m = base.match(/^(.+?)\s+-\s+((?:19|20)\d{2})\s+-\s+(.+)$/))) { const a = splitNamesLoose(m[1]); if (a) return { title: m[3], authors: a, year: m[2], how: '作者 - 年份 - 标题' }; }
  // 作者 _ 标题_年份
  if ((m = base.match(/^(.+?)\s+_\s+(.+?)_((?:19|20)\d{2})?$/))) { const a = splitNamesLoose(m[1]); if (a) return { title: m[2], authors: a, year: m[3], how: '作者 _ 标题_年份' }; }
  // 作者 - 标题 / 作者：标题 / 【作者】标题
  if ((m = base.match(/^(.+?)\s*(?:\s-\s|：|:|】)\s*(.+)$/))) { const a = splitNames(m[1].replace(/^【/, '')); if (a && m[2].length >= 4) return { title: m[2], authors: a, year: '', how: '作者 - 标题' }; }
  // 知网：标题_作者（可能多位，用 _ 或 ; 分隔），末尾可带年份
  const parts = base.split(/_+/).map(s => s.trim()).filter(Boolean);
  let year = '';
  if (parts.length > 1 && /^(19|20)\d{2}$/.test(parts[parts.length - 1])) year = parts.pop();
  if (parts.length >= 2) {
    const names = [];
    while (parts.length > 1) { const a = splitNames(parts[parts.length - 1].replace(/[;；]/g, '、')); if (!a) break; names.unshift(...a); parts.pop(); }
    if (names.length) return { title: parts.join('_'), authors: names, year, how: '标题_作者' };
  }
  return { title: parts.join('_') || base, authors: [], year, how: '文件名' };
}

/* ---------- 首页版面：标题块（含字号较小的副标题行） ---------- */
const HEADERISH = /(citation\s*:|cite as|provided by|第\s*\d+\s*卷|第\s*\d+\s*期|\d{4}\s*年\s*\d*\s*第|\d{4}\s*年\s*\d+\s*期|vol\.|no\.|issn|cn\s*\d{2}-|doi|网络首发|©|copyright|http|www\.|收稿日期|文章编号|中图分类号|文献标识码|^\s*\d{1,4}\s*$|^[-—\s]*\d+[-—\s]*$|学\s*报$|journal of|review$|总第\s*\d+\s*期)/i;
const LABEL_STOP = /^(摘\s*要|内容提要|提\s*要|关键词|关\s*键\s*词|abstract|key\s*words|中图分类号|文献标识码|文章编号|收稿日期|基金项目|作者简介|网络首发|DOI|引言|一、|Ⅰ\.)/i;
const SUBTITLE_HINT = /^(——|—|-{1,2}|－)|^(兼论|兼评|兼谈|兼析|以.{1,30}为(中心|例|视角|对象|切入点|线索|基础|主线)|基于|从.{1,20}(出发|切入|谈起|展开)|对.{2,30}的(分析|考察|反思|检讨|评析))/;
function layoutTitle(lines, journals) {
  const L = lines.map(l => Object.assign({}, l, { str: normLine(l.str) })).filter(l => l.str);
  const cand = L.filter(l => (l.ry == null || l.ry < 0.62) && l.str.length >= 2 && !HEADERISH.test(l.str) && !LABEL_STOP.test(l.str) && !journals.some(j => l.str.startsWith(j)) && garbageRatio(l.str) < 0.3);
  if (!cand.length) return null;
  const max = Math.max(...cand.map(l => l.size));
  const sizes = cand.map(l => l.size).sort((a, b) => a - b), body = sizes[Math.floor(sizes.length / 2)];
  if (max < body * 1.12 && cand.length > 3) return null;
  let i = L.indexOf(cand.find(l => l.size >= max - 0.6));
  const parts = [];
  while (i < L.length && L[i].size >= max - 1.2 && parts.length < 4 && !LABEL_STOP.test(L[i].str) && !(parts.length && X.namesFromLine(L[i].str.replace(/[*＊]+/g, ' ')))) { parts.push(L[i].str); i++; }
  let sub = '';
  // 副标题：字号不小于主标题的 55%，以破折号或“兼论”“以……为中心”等开头
  while (i < L.length && L[i].size >= max * 0.55 && L[i].size < max - 1.2 && SUBTITLE_HINT.test(L[i].str) && !LABEL_STOP.test(L[i].str) && sub.length < 80) { sub += L[i].str; i++; }
  const zh = hasCJK(parts.join(''));
  let title = parts.join(zh ? '' : ' ').replace(/[*＊①-⑳]+$/, '').replace(/\s*\d+$/, '').replace(/^[—–-]+/, '').trim();
  if (sub) title += (/^(——|—|-|－)/.test(sub) ? '' : zh ? '——' : ': ') + sub.replace(/^(--|－)/, '——').replace(/^—(?!—)/, '——');
  return { title: title.replace(/-{2}/g, '——'), size: max, after: i, lines: L };
}

/* ---------- 页眉页脚：期刊、年份、期号 ---------- */
const CN_NUM_RE = '[〇○零一二三四五六七八九十]';
function cnYear(s) { return String(s).replace(new RegExp(`(${CN_NUM_RE}{4})\\s*年`, 'g'), (m, y) => String(cnToInt(y)) + '年').replace(new RegExp(`第\\s*(${CN_NUM_RE}{1,3})\\s*期`, 'g'), (m, n) => '第' + cnToInt(n) + '期'); }
function yearIssue(s) {
  s = cnYear(s);
  let m;
  if ((m = s.match(/((?:19|20)\d{2})\s*年\s*(?:第\s*)?(\d{1,2})\s*期/))) return { year: m[1], issue: m[2] };
  if ((m = s.match(/((?:19|20)\d{2})\s*[,，]\s*(?:Vol\.?\s*)?(\d{1,3})\s*[(（]\s*(\d{1,2})\s*[)）]/i))) return { year: m[1], volume: m[2], issue: m[3] };
  if ((m = s.match(/((?:19|20)\d{2})\s*[,，]?\s*(?:No\.|NO\.|no\.)\s*(\d{1,2})\b/))) return { year: m[1], issue: m[2] };
  if ((m = s.match(/第\s*(\d{1,3})\s*卷\s*第\s*(\d{1,2})\s*期/))) { const y = (s.match(/((?:19|20)\d{2})\s*年/) || [])[1]; return { volume: m[1], issue: m[2], year: y || '' }; }
  if ((m = s.match(/Vol\.?\s*(\d{1,3})\s*[,，]?\s*No\.?\s*(\d{1,2})/i))) { const y = (s.match(/\b((?:19|20)\d{2})\b/) || [])[1]; return { volume: m[1], issue: m[2], year: y || '' }; }
  if ((m = s.match(/((?:19|20)\d{2})\s*年\s*(\d{1,2})\s*月/))) return { year: m[1], month: m[2] };
  return null;
}
// 部分期刊首页只印英文刊名
const EN_JOURNALS = [[/Tribune of Political Science and Law/i, '政法论坛'], [/Chinese Journal of Law/i, '法学研究'], [/China Legal Science/i, '中国法学'], [/Peking University Law Journal/i, '中外法学'],
  [/Global Law Review/i, '环球法律评论'], [/Tsinghua University Law Journal/i, '清华法学'], [/\bThe Jurist\b/i, '法学家'], [/Modern Law Science/i, '现代法学'], [/Contemporary Law Review/i, '当代法学'],
  [/Oriental Law\b/i, '东方法学'], [/Journal of Comparative Law/i, '比较法研究'], [/Law and Social Development/i, '法制与社会发展'], [/Northern Legal Science/i, '北方法学'], [/China Law Review/i, '中国法律评论'],
  [/SJTU Law Review/i, '交大法学'], [/Nanjing University Law Journal/i, '南大法学'], [/ECUPL Journal/i, '华东政法大学学报'], [/Political Science and Law\b(?!.*Tribune)/i, '政治与法律'], [/Science of Law/i, '法律科学（西北政法大学学报）'],
  [/Hebei Law Science/i, '河北法学'], [/Law Science Magazine/i, '法学杂志'], [/Studies in Law and Business/i, '法商研究'], [/Journal of Law Application/i, '法律适用']];
const FOOTNOTE = /^(〔\d+〕|\[\d+\]|［\d+］|[①-⑳⑴-⒇]|\(\d+\)|（\d+）|\d+\s*[.、)）]|注\s*\d|参见|又见|See\b|Vgl\.|Id\.|Ibid)/;
const CITATIONISH = /载于?《|出版社|书局|第\s*\d+\s*页|\bpp?\.\s*\d|判决书|裁定书|\bv\.\s/;
const JSUFFIX = /(法学|法律|研究|评论|学报|论坛|科学|杂志|学刊|论丛|丛刊|季刊|月刊|学林|学报[（(].+[)）]|法治|法制|司法|检察|审判|政法|社会科学|论衡|法苑|法论|法商评论)$/;
/** 页眉（页面最上方）与页脚（页码附近的短行）：期刊名、年份、期号，以及偶数页页眉中的文章标题 */
function edgeInfo(pageLines) {
  const edges = [];
  pageLines.slice(0, 6).forEach((ls, p) => {
    const withPos = ls.some(l => l.ry != null);
    const top = withPos ? ls.filter(l => l.ry < 0.125).slice(0, 3) : ls.slice(0, 1);
    const bottom = withPos ? ls.filter(l => l.ry > 0.885).slice(-3) : [];
    top.forEach(l => edges.push({ p, s: normLine(l.str), top: true }));
    bottom.forEach(l => { const t = normLine(l.str); if (t.length <= 30 && !/[。；;，,]$/.test(t) && !/》\s*[，,、]|[，,]\s*《/.test(t) && !FOOTNOTE.test(t) && !CITATIONISH.test(t)) edges.push({ p, s: t, top: false }); });
    // 同一页的页眉各行合起来看（卷期与年份常分在两行）
    if (top.length > 1) edges.push({ p, s: top.map(l => normLine(l.str)).join(' '), top: true, joined: true });
  });
  const journals = new Map(), generic = new Map(), heads = new Map();
  const bump = (m, k, p, extra) => { const v = m.get(k) || { pages: new Set(), n: 0 }; v.pages.add(p); v.n++; Object.assign(v, extra || {}); m.set(k, v); };
  let yi = null, yiScore = 0;
  for (const e of edges) {
    if (!e.s) continue;
    let off = 0, jm, hit = false;
    const r = yearIssue(e.s);
    if (e.joined) { if (r && r.year) { const sc = (r.issue ? 2 : 0) + (e.p === 0 ? 1 : 0) + 1; if (sc > yiScore) { yi = r; yiScore = sc; } } continue; }
    const sj = e.s.replace(/·\s*\d+\s*·/g, ' ').replace(/^\d{1,4}(?=[\u4e00-\u9fff《])/, '').replace(/(?<=[\u4e00-\u9fff》])\d{1,4}$/, '');
    for (const [en, zh] of EN_JOURNALS) if (en.test(sj)) { const c = X.canonJournal(zh); bump(journals, c.name, e.p, { tw: c.tw }); if (r && r.year) journals.get(c.name).withYI = true; hit = true; }
    while ((jm = X.findJournal && X.findJournal(sj, off))) { bump(journals, jm.name, e.p, { tw: jm.tw }); if (r && r.year) journals.get(jm.name).withYI = true; off = jm.end; hit = true; }
    if (r && r.year) { const sc = (r.issue ? 2 : 0) + (e.p === 0 ? 1 : 0) + (hit ? 1 : 0) + (e.top ? 1 : 0); if (sc > yiScore) { yi = r; yiScore = sc; } }
    // 名录以外的期刊：去掉页码、年期与书名号后剩下的名称
    const bare = e.s.replace(/·\s*\d+\s*·/g, '').replace(/^\d+\s*|\s*\d+$/g, '').replace(/((?:19|20)\d{2})\s*年.*$/, '').replace(/[《》]/g, '').replace(/\s*(?:第\s*\d+\s*卷|Vol\..*|No\..*)$/i, '').trim();
    if (!hit && /^[\u4e00-\u9fff（）()·]{2,20}$/.test(bare) && (JSUFFIX.test(bare) || r)) bump(generic, bare, e.p, { withYI: !!r });
    const head = e.s.replace(/·\s*\d+\s*·/g, '').replace(/^\d+\s*|\s*\d+$/g, '').trim();
    // 栏目名（专题研究、特稿等）也会出现在页眉，不能当作标题
    if (e.top && e.p > 0 && hasCJK(head) && head.length >= 6 && !r && !hit && !/^(专题|特稿|专论|主题研讨|学术前沿|理论前沿|热点|争鸣|评论与|论文|实务|视点|前沿|名家|笔谈|本期)/.test(head)) bump(heads, head, e.p);
  }
  const js = [...journals.entries()].map(([name, v]) => ({ name, tw: v.tw, pages: v.pages.size, withYI: !!v.withYI, known: true, score: 0.6 + Math.min(0.3, 0.1 * (v.pages.size - 1)) + (v.pages.has(0) ? 0.05 : 0) + (v.withYI ? 0.1 : 0) }));
  for (const [name, v] of generic) if (v.pages.size >= 2 || v.withYI) js.push({ name, tw: false, pages: v.pages.size, withYI: !!v.withYI, known: false, score: 0.45 + Math.min(0.2, 0.1 * (v.pages.size - 1)) + (v.withYI ? 0.1 : 0) });
  js.sort((a, b) => b.score - a.score);
  const runHeads = [...heads.entries()].filter(([, v]) => v.pages.size >= 2).map(([t]) => t);   // 真正的页眉会在多页重复
  return { journals: js, yi, runHeads };
}

/* ---------- 作者 ---------- */
function authorsAfter(L, from) {
  for (const l of L.slice(from, from + 5)) {
    if (LABEL_STOP.test(l.str)) break;
    const n = X.namesFromLine(l.str.replace(/[*＊]+/g, ' '));
    if (n) return n.split('、');
  }
  return null;
}
function authorsFromBio(text) {   // 作者简介：张三，……；李四，……  或脚注“＊张三，清华大学……”
  let m = text.match(/作者简介\s*[:：]\s*([\s\S]{2,300}?)(?:\n\n|\f|$)/);
  if (m) { const names = m[1].split(/[；;]/).map(x => (x.match(/^\s*([一-鿿·]{2,10})\s*[（(，,]/) || [])[1]).filter(Boolean); if (names.length) return names; }
  return null;
}

/* ---------- 候选与打分 ---------- */
function pick(cands, hay) {
  const list = cands.filter(c => c && c.v && clean(c.v));
  for (const c of list) {
    c.n = normT(c.v);
    c.score = c.w - garbageRatio(c.v) * 2;
    if (hay && c.n.length >= 4 && (hay.includes(c.n) || hay.includes(c.n.slice(0, 12)))) { c.score += 0.3; c.inText = true; }
  }
  for (const a of list) for (const b of list) {
    if (a === b || a.src === b.src || !a.n || !b.n) continue;
    if (a.n === b.n || (Math.min(a.n.length, b.n.length) >= 6 && (a.n.startsWith(b.n) || b.n.startsWith(a.n)))) { a.score += 0.25; a.agree = (a.agree || []).concat(b.src); }
  }
  list.sort((a, b) => b.score - a.score);
  return list;
}
/** 选标题：得分最高者；若有互相印证、且更完整（多出副标题）或更干净（标点齐全）的候选，用它的写法 */
function chooseTitle(list) {
  if (!list.length) return null;
  let best = list[0];
  // 文字层或 OCR 漏掉外文字母、数字时（如“中国对的保留”），采用保留了它们的写法
  const cjkOnly = x => normT(x).replace(/[a-z0-9]/g, '');
  const fuller = list.find(c => c !== best && c.n.length > best.n.length && cjkOnly(c.v) === cjkOnly(best.v) && garbageRatio(c.v) <= garbageRatio(best.v));
  if (fuller) best = Object.assign({}, best, { v: fuller.v, n: fuller.n, src: best.src + '+' + fuller.src });
  for (const c of list.slice(1)) {
    if (!c.agree || !c.agree.includes(best.src) || garbageRatio(c.v) > garbageRatio(best.v)) continue;
    // 更长的写法只在多出的部分像副标题时采用（避免把作者名、页码接在标题后面）
    const tail = c.v.slice(Math.max(0, c.v.indexOf(best.v.slice(-4)) + 4));
    const longer = c.n.length > best.n.length + 1 && c.n.startsWith(best.n) && (/^\s*(——|—|：|:)/.test(tail) || SUBTITLE_HINT.test(tail.replace(/^\s*(——|—|：|:)\s*/, '')));
    const samePunct = c.n === best.n && (c.v.match(/[——：《》“”（）]/g) || []).length > (best.v.match(/[——：《》“”（）]/g) || []).length;
    if (longer || samePunct) best = Object.assign({}, best, { v: c.v, n: c.n, src: best.src + '+' + c.src });
  }
  return best;
}
const SRC_NAME = { xmp: '文件元数据', info: '文件属性', label: '标注字段', layout: '首页版面', file: '文件名', firstline: '正文首行', edge: '页眉页脚', bio: '作者简介', text: '正文' };
const srcText = s => String(s).split('+').map(x => SRC_NAME[x] || x).join(' + ');

function metaFromDoc(doc) {
  if (doc.structured && doc.structured.length) return Object.assign({}, doc.structured[0], { via: doc.structured[0].via + ' 题录' });
  const hm = X.htmlMetaToData && X.htmlMetaToData(doc.htmlMeta);
  if (hm) return Object.assign(hm, { conf: 'high', via: '网页元数据', notes: ['根据网页内嵌的元数据识别'] });

  const rawText = String(doc.text || '').slice(0, 30000);
  const text = rawText.split('\n').map(normLine).join('\n');
  const pageLines = doc.pageLines || (doc.lines ? [doc.lines] : []);
  const pages = text.split('\f');
  const hay = normT(pages.slice(0, 2).join(' '));
  const readable = (pages.slice(0, 2).join('').match(/[一-鿿A-Za-z]/g) || []).length >= 40 && garbageRatio(pages[0]) < 0.2;
  const notes = [];

  // 1. 文件元数据与标注字段
  const pm = X.pdfMeta ? X.pdfMeta(Object.assign({}, doc, { text }), text) : null;
  const lab = X.labelledFields(text);
  if (pm && pm.doi && !lab.doi) lab.doi = pm.doi;
  const fn = parseFileName(doc.name);

  // 学位论文：封面、声明页
  const pmStrong = !!(pm && pm.titleOk && pm.journal && pm.year);
  const thesis = pmStrong || !X.thesisInfo ? null : X.thesisInfo(doc);
  if (thesis && thesis.data.title) return thesis;

  // 2. 文中自带的引用格式（知网“引用格式”等）最可靠；用文件名、元数据补齐缺项
  const emb = pmStrong ? null : X.embeddedCitation(text);
  if (emb) {
    if (lab.doi) emb.doi = lab.doi;
    if (emb.type === 'cn_article' && emb.data.page && /-/.test(emb.data.page)) emb.notes = (emb.notes || []).concat(`页码“${emb.data.page}”可能是文章起止页，引用特定内容时请改为所引的具体页码（第48条）`);
    if (pm && /article/.test(emb.type)) { const e = emb.data; ['journal', 'year', 'issue'].forEach(k => { if (!e[k] && pm[k]) e[k] = pm[k]; }); }
    return finalize(emb, { zhDoc: hasCJK(emb.data.title || ''), hay });
  }
  // 3. 图书 CIP、学位论文封面
  const cip = pmStrong ? null : X.fromCIP(text);
  if (cip) return finalize(cip, { zhDoc: hasCJK(cip.data.title || ''), hay });
  const th = pmStrong || hasCJK(text.slice(0, 1500)) ? null : X.fromThesis(text);   // 外文学位论文

  // 4. 页眉页脚
  const edge = edgeInfo(pageLines);
  const jNames = edge.journals.map(j => j.name);

  // 5. 标题候选
  const lay = readable ? layoutTitle(pageLines[0] || [], jNames) : null;
  const tc = [];
  if (lab.title) tc.push({ v: normLine(lab.title), src: 'label', w: 0.9 });
  if (pm && pm.title) tc.push({ v: normLine(pm.title), src: pm.titleOk ? 'xmp' : 'info', w: pm.titleOk ? 0.85 : 0.25 });
  if (lay && lay.title.length >= 4 && !/^(专题|特稿|专论|主题研讨|学术前沿|理论前沿)[^，。]{0,4}[：:]/.test(lay.title)) tc.push({ v: lay.title, src: 'layout', w: 0.6 });
  if (fn && fn.title && fn.title.length >= 4) tc.push({ v: normLine(fn.title), src: 'file', w: fn.authors.length ? 0.62 : 0.4 });
  edge.runHeads.forEach(h => tc.push({ v: h, src: 'edge', w: doc.ocr ? 0.2 : 0.35 }));   // 偶数页页眉常为文章标题
  // OCR 文字可能有错字：版面标题降权，与文件名不一致时以文件名为准（仍标为待确认）
  if (doc.ocr) tc.forEach(c => { if (c.src === 'layout') c.w = 0.42; });
  // OCR 有错字时，文件名中的标题与 OCR 标题大体一致（≥75%）即视为得到正文印证
  if (doc.ocr) {
    const ft = tc.find(c => c.src === 'file'), lt = tc.find(c => c.src === 'layout');
    const cjkOnly = x => normT(x).replace(/[a-z0-9]/g, '');   // OCR 常漏掉标题中的外文字母和数字
    if (ft && lt && (bigramSim(ft.v, lt.v) >= 0.75 || cjkOnly(ft.v) === cjkOnly(lt.v))) ft.w += 0.4;
  }
  tc.forEach(c => { c.v = tidyTitle(c.v); });
  const zhDoc = (fn && hasCJK(fn.title)) || (hay.match(/[\u4e00-\u9fff]/g) || []).length > 60;
  for (let i = tc.length - 1; i >= 0; i--) if (!plausibleTitle(tc[i].v, zhDoc)) tc.splice(i, 1);
  const fileT = tc.find(c => c.src === 'file');
  if (fileT && fn.authors.length) tc.forEach(c => { if (c !== fileT && bigramSim(c.v, fileT.v) < 0.3) c.w -= 0.35; });   // 与文件名明显不一致的标题降分
  if (!lay && readable) { const first = text.split('\n').find(l => l.length >= 6 && l.length <= 80 && !HEADERISH.test(l) && !LABEL_STOP.test(l)); if (first) tc.push({ v: first, src: 'firstline', w: 0.15 }); }
  const titles = pick(tc, hay);
  const T0 = chooseTitle(titles);
  if (!T0) return null;
  let title = tidyTitle(T0.v);
  if (T0.src === 'edge') notes.push('标题取自页眉，可能是简写，请核对');
  if (T0.src === 'firstline') notes.push('标题取自正文首行，可能不准确');
  if (T0.src === 'info') notes.push('标题取自文件属性，正文中未找到，请核对');

  if (th) {
    if (!th.data.title) th.data.title = title;
    if (!th.data.authors && fn && fn.authors.length) th.data.authors = fn.authors.join('、');
    th.unsure = th.conf === 'high' ? [] : ['school', 'year'].filter(k => th.data[k]).map(k => ({ k, why: '学位论文封面信息不完整，此项为推测' }));
    return finalize(th, { zhDoc: true, hay });
  }

  // 6. 作者候选
  const zh = hasCJK(title);
  const ac = [];
  if (lab.authors) ac.push({ v: lab.authors, list: lab.authors.split('、'), src: 'label', w: 0.85 });
  if (pm && pm.authorList) ac.push({ v: pm.authorList.join('、'), list: pm.authorList, src: pm.authorsOk ? 'xmp' : 'info', w: pm.authorsOk ? 0.8 : 0.2 });
  if (lay) { const a = authorsAfter(lay.lines, lay.after); if (a) ac.push({ v: a.join('、'), list: a, src: 'layout', w: 0.6 }); }
  const bio = readable ? authorsFromBio(text) : null; if (bio) ac.push({ v: bio.join('、'), list: bio, src: 'bio', w: 0.55 });
  if (fn && fn.authors.length) ac.push({ v: fn.authors.join('、'), list: fn.authors, src: 'file', w: 0.55 });
  ac.forEach(c => { if (hasCJK(c.v)) { c.list = c.list.map(x => clean(x).replace(/[*＊\d,，]+$/, '').replace(/^[口□]+/, '')).filter(x => !/[译譯校]$/.test(x)).map(x => x.replace(/[编著]$/, '')).filter(looksCNName); c.v = c.list.join('、'); } });
  const authorsC = pick(ac.filter(c => c.list && c.list.length), hay);
  const A0 = authorsC[0];
  let authors = A0 ? A0.list.join(zh ? '、' : '; ') : '';
  if (A0 && A0.src === 'info') notes.push('作者取自文件属性，请核对');

  // 7. 期刊、年份、期号
  const jc = [];
  if (pm && pm.journal) jc.push({ v: pm.journal, src: 'xmp', w: 0.95, tw: pm.tw });
  edge.journals.filter(j => !normT(title).includes(normT(j.name)) || X.canonJournal(j.name).known).forEach(j => jc.push({ v: j.name, src: 'edge', w: j.score, tw: j.tw, pages: j.pages, withYI: j.withYI, known: j.known }));
  if (!jc.length && readable) {   // 页眉页脚中没有时，才在首页正文开头找
    const jm = X.findJournal && X.findJournal(pages[0].slice(0, 1500).replace(/[\[［【]?关键词[\]］】]?.*/g, ''));   // 关键词中的“法律适用”等不是期刊名
    if (jm) jc.push({ v: jm.name, src: 'text', w: 0.35, tw: jm.tw });
  }
  jc.sort((a, b) => b.w - a.w);
  const J0 = jc[0] || null;
  const yc = [];
  if (pm && pm.year) yc.push({ v: pm.year, src: 'xmp', w: 0.9 });
  if (lab.year) yc.push({ v: lab.year, src: 'label', w: 0.85 });
  if (edge.yi && edge.yi.year) yc.push({ v: edge.yi.year, src: 'edge', w: 0.8 });
  if (readable) { const r = yearIssue(pages[0].slice(0, 2000)); if (r && r.year) yc.push({ v: r.year, src: 'text', w: 0.5, issue: r.issue }); }
  if (fn && fn.year) yc.push({ v: fn.year, src: 'file', w: 0.6 });
  if (lab.onlineYear) yc.push({ v: lab.onlineYear, src: 'label', w: 0.4 });
  const years = new Map(); yc.forEach(c => years.set(c.v, (years.get(c.v) || 0) + c.w));
  const year = [...years.entries()].sort((a, b) => b[1] - a[1]).map(x => x[0])[0] || '';
  let issue = (pm && pm.issue) || lab.issue || (edge.yi && edge.yi.year === year ? edge.yi.issue : '') || (yc.find(c => c.src === 'text' && c.v === year) || {}).issue || '';
  const volume = (pm && pm.volume) || (edge.yi && edge.yi.volume) || '';

  // 8. 类型与结果
  const d = { title, authors };
  let type;
  const P0 = pm || {};
  if (P0.book && !P0.journal) {
    type = zh ? 'cn_book' : 'en_book';
    if (P0.publisher) d.publisher = P0.publisher;
    if (year) d.year = year;
    const pmm = !d.publisher && text.match(/([一-鿿]{2,24}?(?:出版社|书局|印书馆|书店|出版公司|出版集团))/); if (pmm) d.publisher = pmm[1];
  } else if (zh && (J0 || issue)) {
    type = 'cn_article';
    Object.assign(d, { journal: J0 ? J0.v : '', year, issue: String(issue || '').replace(/^0+(?=\d)/, '') });
    if (J0 && J0.tw) { d.style = 'vq'; if (volume) d.volume = volume; }
  } else if (!zh && (J0 || P0.journal)) {
    type = 'en_article';
    Object.assign(d, { journal: J0 ? J0.v : '', volume: P0.volume || volume || '', issue: P0.issue || issue || '', first: P0.first || '', year });
  } else if (/ISBN/i.test(text) && /出版社|书局|印书馆/.test(text)) {
    type = zh ? 'cn_book' : 'en_book';
    const pmm = text.match(/([一-鿿]{2,24}?(?:出版社|书局|印书馆|书店|出版公司|出版集团))/); if (pmm) d.publisher = pmm[1];
    if (year) d.year = year;
  } else {
    type = zh ? 'cn_article' : 'en_article';
    if (year) d.year = year;
    notes.push('没有找到出处信息（期刊、出版社等），类型为推测');
  }
  if (doc.ocr) notes.unshift(`PDF 中没有可读取的文字，已用系统文字识别（OCR）读取前 ${doc.ocr} 页，识别结果可能有错字`);
  else if (!readable) notes.unshift('PDF 中没有可读取的文字（可能是扫描件或字体未嵌入编码），信息主要取自文件名，请核对' + (doc.ocrErr ? `；文字识别失败：${doc.ocrErr}` : ''));
  if (type === 'cn_article' && (!d.journal || !d.year || !d.issue)) notes.push('期刊名称、年份或期号不完整');
  if (!d.authors) notes.push('没有找到作者');
  if (pm && (pm.titleOk || pm.journal || pm.doi)) notes.unshift('已读取文件元数据' + (pm.titleOk ? '，并与正文核对一致' : ''));
  const via = [srcText(T0.src)];
  if (A0 && !String(T0.src).includes(A0.src)) via.push(srcText(A0.src));
  if (J0 && J0.src === 'edge') via.push('页眉页脚');
  const complete = d.title && d.authors && (type.endsWith('book') ? d.publisher && d.year : d.journal && d.year);
  // 9. 逐字段置信度：无法从两个以上来源印证、或只来自文件名 / 正文零星出现的，列为“待确认”，界面中须用户确认后才能使用
  const unsure = [];
  const flag = (k, why) => { if (d[k]) unsure.push({ k, why }); };
  if (!T0.inText && !['xmp', 'label'].includes(T0.src) && !(T0.agree || []).length) flag('title', readable ? '正文中没有找到这个标题' : 'PDF 中没有可读取的文字，标题只来自文件名');
  // 页眉常只印主标题，与页眉一致不算印证（可能缺副标题）
  else if (String(T0.src).split('+').every(x => x === 'layout' || x === 'firstline') && !(T0.agree || []).filter(x => x !== 'edge').length) flag('title', '标题只来自首页版面，没有文件名或页眉可以印证，可能缺副标题或取错行');
  else { const rival = titles.find(c => c !== T0 && c.src !== 'firstline' && c.src !== 'info' && c.src !== 'edge' && c.score > 0.35 && c.n !== T0.n && !T0.n.startsWith(c.n) && !c.n.startsWith(T0.n)); if (rival) flag('title', `不同来源的标题不一致（另见：${rival.v.slice(0, 30)}）`); }
  if (d.authors && hasCJK(d.authors)) {
    const names = d.authors.split('、'), inText = names.every(n => hay.includes(normT(n)));
    if (!inText && !(A0 && ['xmp', 'label'].includes(A0.src))) flag('authors', readable ? '正文中没有找到这位作者' : 'PDF 中没有可读取的文字，作者只来自文件名');
  } else if (d.authors && A0 && !A0.inText && !['xmp', 'label'].includes(A0.src)) flag('authors', '正文中没有找到作者姓名');
  if (d.journal && J0 && J0.src !== 'xmp') {
    const solid = J0.src === 'edge' && ((J0.known && (J0.pages >= 2 || J0.withYI)) || (!J0.known && J0.pages >= 2 && J0.withYI));
    if (!solid) flag('journal', J0.src === 'text' ? '期刊名只在正文中出现，不在页眉页脚中，可能是引用的其他期刊' : J0.known ? '期刊名只在一处页眉页脚中出现' : '期刊名不在 CSSCI 名录中，只在页眉页脚中出现');
  }
  if (d.year) {
    const srcs = yc.filter(c => c.v === d.year).map(c => c.src), others = [...years.entries()].filter(([y, w]) => y !== d.year && w >= 0.5).map(([y]) => y);
    const strong = srcs.some(x => ['xmp', 'label'].includes(x)) || (srcs.includes('edge') && edge.yi && edge.yi.issue) || new Set(srcs).size >= 2;
    if (others.length) flag('year', `不同来源的年份不一致（${[d.year, ...others].join(' / ')}）`);
    else if (!strong) flag('year', srcs.includes('file') && srcs.length === 1 ? '年份只来自文件名' : '年份只在一处找到，未能印证');
  }
  if (d.journal && J0 && J0.src === 'edge' && J0.withYI && unsure.some(u => u.k === 'year') && !unsure.some(u => u.k === 'journal')) flag('journal', '期刊名与一处年份不一致的年期写在同一行，可能取自引用的其他文献');
  // OCR 识别出的文字可能有错字：标题、作者、年份须与文件名一致，期刊、期号须与年份同在页眉中，否则一律待确认
  if (doc.ocr) {
    const fromFile = k => fn && (k === 'title' ? fn.title && normT(fn.title) === normT(d.title) : k === 'authors' ? fn.authors.length && normT(fn.authors.join('')) === normT(String(d.authors).replace(/[、;；]/g, '')) : fn.year === d.year);
    for (const k of ['title', 'authors', 'year']) if (d[k] && !fromFile(k) && !unsure.some(u => u.k === k)) flag(k, '文字由 OCR 识别，可能有错字，未能与文件名印证');
    if (d.journal && !(J0 && J0.known && J0.withYI) && !unsure.some(u => u.k === 'journal')) flag('journal', '期刊名由 OCR 识别，未能在页眉中与年期一并印证');
    if (d.issue && !(edge.yi && edge.yi.issue && J0 && J0.withYI) && !unsure.some(u => u.k === 'issue')) flag('issue', '期号由 OCR 识别，可能有错字');
  }
  if (d.issue && !((pm && pm.issue) || lab.issue || (edge.yi && edge.yi.year === year && edge.yi.issue === issue))) flag('issue', '期号只在正文中找到，未能在页眉页脚中印证');
  const r = { type, data: d, unsure, conf: complete && readable && !unsure.length ? 'high' : 'mid', via: [...new Set(via.join(' + ').split(' + '))].join(' + '), notes };
  if (lab.doi) { r.doi = lab.doi; notes.push('找到 DOI：' + lab.doi); }
  return finalize(r, { zhDoc, hay });
}
/** 所有识别结果的通用检查：标题像不像标题、是否像被截断、作者像不像人名 */
function finalize(r, ctx) {
  if (!r || !r.data) return r;
  const d = r.data, u = r.unsure = r.unsure || [];
  const add = (k, why) => { if (d[k] && !u.some(x => x.k === k)) u.push({ k, why }); };
  const zh = ctx.zhDoc || hasCJK(d.title);
  if (d.title && !plausibleTitle(d.title, zh)) add('title', '识别到的标题不像正常标题，可能是乱码');
  if (d.title && zh && /[的与和及之在对从向把被为]$/.test(d.title)) add('title', `标题以“${d.title.slice(-1)}”结尾，可能不完整`);
  if (d.authors && zh) {
    const list = String(d.authors).split(/[、,，;；]\s*/).filter(Boolean);
    if (list.some(n => !looksCNName(n) && !/[A-Za-z]{2,}\s+[A-Za-z]{2,}/.test(n))) add('authors', '作者不像常见人名，请核对');
  }
  if (u.length && r.conf === 'high') r.conf = 'mid';
  return r;
}

Object.assign(X, { looksCNName, plausibleTitle, tidyTitle, normT, finalizeMeta: finalize, metaFromDoc, parseFileName, normLine, layoutTitle2: layoutTitle, yearIssue, edgeInfo });
})(typeof globalThis !== 'undefined' ? globalThis : this);
