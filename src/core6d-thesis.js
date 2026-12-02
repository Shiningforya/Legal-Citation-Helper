/* ==========================================================
 * 核心模块（六·补三）：学位论文
 * 依据封面的各个项目（题目、姓名、学校、日期等，可以没有冒号、题目可以分行）、
 * 摘要页的题目、页眉，以及独创性声明 / 授权声明中的学校与签署日期
 * ========================================================== */
(function (root) {
'use strict';
const U = root.CiteUtil, X = root.CiteParse;
const { hasCJK, cnToInt } = U;

/* ---------- 封面项目 ---------- */
const LABELS = {
  title: '学位论文题目|毕业论文题目|论文中文题目|论文题目|论文标题|论文名称|中文题目|中文题名|題目|題名|题目|题名|标题|論文題目',
  authors: '学位申请人姓名|学位申请人|申请人姓名|论文作者姓名|论文作者|作者姓名|研究生姓名|學生姓名|学生姓名|博士研究生|硕士研究生|博士生|硕士生|研究生|申请人|申請人|姓名|作者|撰者',
  school: '学位授予单位名称|学位授予单位|授予学位单位|授予单位|培养单位|毕业院校|所在学校|学校名称|学校|院校',
  degree: '申请学位类别|申请学位级别|申请学位|学位类别|学位类型|学位级别|学位层次|学位名称|论文类别|论文类型',
  date: '论文答辩日期|论文答辩时间|答辩日期|答辩时间|学位授予日期|授予学位日期|论文提交日期|论文提交时间|论文完成日期|论文完成时间|提交日期|提交时间|完成日期|完成时间|定稿日期|申请日期|日期|时间',
  other: '英文题目|英文题名|外文题目|所在学院|培养学院|院系名称|院（系、所）|院（系）|学院（系）|学院|院系|系别|系所|学科专业|学科门类|专业名称|专业领域|专业方向|专业学位类别|专业|一级学科|二级学科|研究方向|研究领域|学号|學號|学籍号|校内导师|校外导师|指导教师姓名|指导教师|指导老师|指導教授|指导教授|合作导师|导师姓名及职称|导师姓名|导师组|导师|班级|年级|入学时间|入学年月|毕业时间|职称|分类号|中图分类号|密级|保密级别|保密期限|单位代码|学校代码|院校代码|UDC|U\\.D\\.C|编号|论文编号|答辩委员会主席|答辩委员会|评阅人|论文评阅人|学习方式|学历|类别',
};
const KIND = new Map();
for (const k in LABELS) for (const l of LABELS[k].split('|')) KIND.set(l.replace(/\\/g, ''), k);
const ALT = [...KIND.keys()].sort((a, b) => b.length - a.length).map(x => x.replace(/[.*+?^${}()|[\]\\（）、]/g, '\\$&')).join('|');
const LABEL_RE = new RegExp('^(' + ALT + ')\\s*([:：])?\\s*(.*)$');
const SPLIT_RE = new RegExp('(?:' + ALT + ')\\s*[:：]', 'g');
/** 同一行有几个项目时拆开：“分类号：D9 密级：公开” */
const splitLabels = s => s.replace(SPLIT_RE, (m, i) => (i > 0 ? '\n' : '') + m);
const NOT_LABEL = /^(?:作者签名|作者簡介|作者简介|作者声明|导师签名|时间与|题目来源|学校有关|研究生院|专业学位论文|研究生学位论文|研究生毕业|学位论文作者)/;
const DATE_RE = /((?:19|20)\d{2})\s*(?:年|[.．\/\-－]\s*\d{1,2}|届|$)/;
const CN_YEAR = /([〇○零一二三四五六七八九]{4})\s*年/;
const yearFrom = s => { let m; if ((m = String(s).match(/民[国國]\s*(\d{2,3}|[〇○零一二三四五六七八九十百]{2,5})\s*年/))) return String(1911 + cnToInt(m[1])); if ((m = String(s).match(CN_YEAR))) return String(cnToInt(m[1])); if ((m = String(s).match(DATE_RE))) return m[1]; return ''; };
/** 没有冒号时，看后面的内容像不像这一项的值 */
function valueFits(kind, label, v) {
  if (!v) return true;
  if (kind === 'authors') return X.looksCNName(v.replace(/\s+/g, '')) || /^[一-鿿]{2,4}\s*(?:（.{1,20}）|[A-Za-z ]{2,30})$/.test(v);
  if (kind === 'school') return /(大学|大學|学院|學院|研究院|研究所|党校|社科院|科学院)/.test(v) && v.length <= 30;
  if (kind === 'degree') return /(博士|硕士|碩士|学士|本科)/.test(v) && v.length <= 20;
  if (kind === 'date') return !!yearFrom(v) && v.length <= 24;
  if (kind === 'title') return v.length >= 4;
  if (/学院|院系|系别|系所|院（/.test(label)) return /(院|系|所|部|中心|学校)$/.test(v) && v.length <= 24;
  if (/导师|教师|老师|教授/.test(label)) return /^[一-鿿·]{2,5}(?:\s|教授|副教授|研究员|讲师|博士|老师|$)/.test(v) && v.length <= 24;
  if (/专业|学科|方向|领域/.test(label)) return v.length <= 24 && !/论文$/.test(v);
  return /^[A-Za-z0-9.\-\/、\s\[\]]+$/.test(v) || v.length <= 8;
}
function labelOf(s) {
  if (NOT_LABEL.test(s)) return null;
  const m = s.match(LABEL_RE); if (!m) return null;
  const kind = KIND.get(m[1]), v = m[3].trim();
  return m[2] || valueFits(kind, m[1], v) ? { kind, label: m[1], v } : null;
}

/* ---------- 学位 ---------- */
const DEGREE = [
  [/(博|硕|碩|学|學)士\s*(?:研究生|专业|專業)?\s*(?:学位|學位)?\s*(?:毕业|畢業)?\s*(?:论文|論文)/, m => m[1]],
  [/(博|硕|碩|学|學)士学位/, m => m[1]],
  [/本科(?:生)?\s*(?:毕业|学位)\s*(?:论文|设计)|^毕业论文(?:（设计）)?$|毕业设计（论文）/, () => '学'],
];
const degName = c => ({ 博: '博士', 硕: '硕士', 碩: '硕士', 学: '学士', 學: '学士' }[c] || '');
function degreeIn(s) { for (const [re, f] of DEGREE) { const m = s.match(re); if (m) return degName(f(m)); } return ''; }
/** 这一行就是论文种类（“××”后面没有别的内容），而不是标题中含“学位论文” */
const degreeLine = s => DEGREE.some(([re]) => { const m = s.match(re); return m && /^\s*(?:（[^）]*）|\([^)]*\))?\s*$/.test(s.slice(m.index + m[0].length)); });
const DECL = /(?:独创性|原创性|創作|诚信)\s*(?:声明|聲明|承诺)|学位论文(?:版权)?使用授权|论文使用授权|授权声明|版权使用授权书/;
const SCHOOL = '[\\u4e00-\\u9fff]{2,14}?(?:大学|大學|党校|社会科学院|科学院|研究生院|学院|學院)';
const schoolLine = new RegExp('^(' + SCHOOL + ')(?=$|[（(]|研究生院$|.{0,20}(?:论文|論文|学院|學院|系|所)$|.{0,16}(?:论文|論文))');
// “专业学位论文”“全日制专业学位硕士论文”等说明论文种类的行
const kindLine = s => s.length <= 22 && /(?:学位|學位|毕业|畢業|硕士|碩士|博士|学士)\s*(?:研究生)?\s*(?:论文|論文|设计)/.test(s) && !/[《》]|研究$/.test(s);
const tidySchool = s => String(s || '').replace(/^(?:本人|完全|了解|遵守|按照|根据|依照|同意|授权|我校|在|于|为|系|是|被|对)+/, '').replace(/(?<=大学|大學).*$/, '').trim();

/** 识别学位论文；不是学位论文时返回 null */
function thesisInfo(doc) {
  const norm = X.normLine;
  const pages = (doc.pageLines && doc.pageLines.length ? doc.pageLines : [doc.lines || []]).map(ls => ls.flatMap(l => splitLabels(norm(l.str)).split('\n').map(str => ({ str: str.trim(), size: l.size || 0, ry: l.ry }))).filter(l => l.str));
  const bodyText = norm(String(doc.text || '').slice(0, 30000).replace(/\n/g, ' ')), tailText = String(doc.tail || (doc.kind === 'docx' ? String(doc.text || '').slice(-6000) : '')).split('\n').map(norm).join('\n');
  // 封面：前 3 页中，摘要、目录、声明之前的页
  const isBody = ls => ls.some(l => /^(?:摘要|内容摘要|中文摘要|目录|目次|Abstract|ABSTRACT|引言|绪论|导论|[一二]、)/.test(l.str)) || DECL.test(ls.map(l => l.str).join('')) || ls.filter(l => l.str.length > 34).length >= 6;
  const cover = [];
  for (const ls of pages.slice(0, 3)) { if (isBody(ls) && (cover.length || ls.length > 24)) break; if (isBody(ls)) break; cover.push(...ls); }
  if (!cover.length && pages[0]) cover.push(...pages[0].slice(0, 24));   // 封面与摘要同页（如 Word 文档）
  if (!cover.length) return null;
  const labels = cover.map(l => labelOf(l.str));
  const nLabel = new Set(labels.filter(Boolean).map(x => x.kind === 'other' ? x.label : x.kind)).size;
  // 学位层级：封面上独立成行的“硕士学位论文”“本科毕业论文”等
  const degLines = cover.filter(l => l.str.length <= 36 && !/[《》]|第\s*\d+\s*页/.test(l.str) && degreeLine(l.str) && !labelOf(l.str));
  let degree = degLines.length ? degreeIn(degLines[0].str) : '';
  const isArticle = /中图分类号.*文献标识码|文章编号|收稿日期|作者简介[:：]/.test(pages[0].map(l => l.str).join('\n'));
  const decl = DECL.test(bodyText.slice(0, 6000)) || DECL.test(tailText);
  const maxSize = Math.max(...cover.map(l => l.size || 0));
  const bigDeg = degLines.some(l => l.size && l.size >= maxSize * 0.7);
  if (isArticle) return null;
  if (!(degLines.length && (nLabel >= 2 || decl || (bigDeg && cover.length <= 30 && !isBody(pages[0]))) || nLabel >= 4 && (decl || /论文|論文/.test(cover.map(l => l.str).join('')) && labels.some(x => x && /导师|教师|老师|教授/.test(x.label))))) return null;

  const d = { title: '', authors: '', school: '', year: '', degree: '' }, unsure = [], notes = [], via = ['学位论文封面'];
  const flag = (k, why) => { if (!unsure.some(u => u.k === k)) unsure.push({ k, why }); };
  const vals = {};
  let coverDate = '';
  for (let i = 0; i < cover.length; i++) {
    const L = labels[i]; if (!L) continue;
    let v = L.v, j = i;
    if (!v) { if (i + 1 < cover.length && !labels[i + 1]) { v = cover[++j].str; } else if (L.kind === 'title' && i > 0 && !labels[i - 1] && !degreeIn(cover[i - 1].str) && cover[i - 1].str.length >= 6) v = cover[i - 1].str; }
    if (L.kind === 'title' && v) {   // 题目分行：到下一个项目为止
      while (j + 1 < cover.length && !labels[j + 1] && !degreeIn(cover[j + 1].str) && !kindLine(cover[j + 1].str) && !schoolLine.test(cover[j + 1].str) && !(yearFrom(cover[j + 1].str) && cover[j + 1].str.length <= 14) && hasCJK(cover[j + 1].str) && v.length < 80 && j - i < 4) v += cover[++j].str;
    }
    if (v && L.kind !== 'other' && !vals[L.kind] && (L.kind === 'title' || valueFits(L.kind, L.label, v))) { vals[L.kind] = v; if (L.kind === 'date') coverDate = L.label; }
  }
  const later = pages.slice(1).map(ls => ls.map(l => l.str).join('')).join('') + bodyText.slice(0, 200);
  const nt = X.normT, inLater = t => nt(later).includes(nt(t)) || nt(tailText).includes(nt(t));

  // 题目：封面项目 → 封面大字 → 摘要页题目
  let absTitle = '';
  for (const ls of pages.slice(0, 5)) {
    const k = ls.findIndex(l => /^(?:中文)?(?:内容)?摘要/.test(l.str));
    if (k > 0 && k <= 6) { const pre = ls.slice(0, k).filter(l => hasCJK(l.str) && !degreeIn(l.str) && !schoolLine.test(l.str)), mx = Math.max(0, ...pre.map(l => l.size)); const t = pre.filter(l => l.size >= mx - 1.5).map(l => l.str).join(''); if (t.length >= 6) { absTitle = t; break; } }
  }
  d.title = vals.title || '';
  if (!d.title) {
    const free = cover.map((l, i) => ({ l, i })).filter(({ l, i }) => !labels[i] && !(i && labels[i - 1] && !labels[i - 1].v) && hasCJK(l.str) && l.str.length >= 4 && !degreeIn(l.str) && !kindLine(l.str) && !schoolLine.test(l.str) && !yearFrom(l.str) && !X.looksCNName(l.str));
    if (free.length) {
      const mx = Math.max(...free.map(x => x.l.size)), first = free.findIndex(x => x.l.size >= mx - 0.6), run = [free[first]];
      for (let k = first + 1; k < free.length && free[k].i === run[run.length - 1].i + 1 && (free[k].l.size >= mx - 2 || /^(?:——|—|-{2})/.test(free[k].l.str)) && run.length < 4; k++) run.push(free[k]);
      d.title = run.map(x => x.l.str).join('');
    }
    if (d.title && absTitle && nt(d.title) !== nt(absTitle) && nt(absTitle).includes(nt(d.title))) d.title = absTitle;
    if (!d.title) d.title = absTitle;
  }
  d.title = X.tidyTitle(d.title).replace(/^[:：\s]+/, '').replace(/^(?:论文)?题目\s*[:：]?\s*/, '');
  const fn = X.parseFileName ? X.parseFileName(doc.name) : null;
  if (d.title && !inLater(d.title) && !(absTitle && nt(absTitle) === nt(d.title)) && !(fn && fn.title && nt(fn.title) === nt(d.title))) flag('title', absTitle ? `封面与摘要页的题目不一致（摘要页：${absTitle}）` : '题目只在封面出现一次，未能印证');

  // 作者
  d.authors = (vals.authors || '').replace(/（.*$|[A-Za-z].*$/, '').replace(/\s+/g, '');
  if (!d.authors) {
    const k = cover.findIndex((l, i) => !labels[i] && !(i && labels[i - 1] && !labels[i - 1].v) && X.looksCNName(l.str.replace(/\s+/g, '').replace(/^撰|撰$/, '')) && l.str.replace(/\s/g, '').length <= 4);
    if (k >= 0) { d.authors = cover[k].str.replace(/\s+/g, '').replace(/^撰|撰$/, ''); if (!(fn && (fn.authors || []).includes(d.authors))) flag('authors', '封面上没有“姓名”一类的标注，由版面推测'); }
    else if (fn && (fn.authors || []).length) { d.authors = fn.authors.join('、'); flag('authors', '作者取自文件名'); }
  }

  // 学校：封面标注、封面校名、页眉 → 声明
  let sm, sc = vals.school && (vals.school.match(new RegExp(SCHOOL)) || [])[0];
  if (sc && !/大学|大學|党校|科学院/.test(sc)) sc = /学院$/.test(sc) && /^学校|授予/.test((labels.find(x => x && x.kind === 'school') || {}).label || '') ? sc : '';   // “培养单位：法学院”不是学位授予单位
  if (!sc) for (let i = 0; i < cover.length && !sc; i++) if (!labels[i] && (sm = cover[i].str.match(schoolLine)) && (/大学|大學|党校|科学院|研究生院/.test(sm[1]) || !labels.some(x => x && /学院/.test(x.label)))) sc = sm[1];
  if (!sc) for (const ls of pages.slice(1)) { const e = [ls[0], ls[ls.length - 1]].filter(Boolean).map(l => l.str).find(t => degreeIn(t) && schoolLine.test(t)); if (e) { sc = e.match(schoolLine)[1]; via.push('页眉'); break; } }
  if (!sc) {
    const dt = tailText + '\n' + bodyText.slice(0, 6000), re = new RegExp('(?:了解|遵守|按照|根据|同意|授权|遵照)\\s*(' + SCHOOL + ')\\s*(?:有关|关于|的|可以|研究生|将|保留|对)|(' + SCHOOL + ')\\s*(?:学位论文|研究生学位论文|本科毕业论文)(?:原创|独创|版权|使用|诚信)', 'g');
    for (const m of dt.replace(/\n/g, '').matchAll(re)) { const x = tidySchool(m[1] || m[2]); if (/大学|大學|学院|党校|科学院/.test(x) && !/^(?:学校|本校)/.test(x)) { sc = x; via.push('论文声明'); break; } }
  }
  if (!sc && doc.coverOcr && (sm = doc.coverOcr.map(norm).join('\n').match(new RegExp('(?:^|\\n)(' + SCHOOL + ')')))) { sc = sm[1]; via.push('封面图片文字识别'); flag('school', '封面校名是图片，由文字识别得出'); }
  d.school = sc ? tidySchool(sc) : '';

  // 学位层级
  if (!degree && vals.degree) degree = degreeIn(vals.degree) || degName((vals.degree.match(/(博|硕|碩|学|學)士/) || [])[1] || (/本科/.test(vals.degree) ? '学' : ''));
  if (!degree) degree = degreeIn((pages[1] || []).map(l => l.str).slice(0, 2).join(' ')) || (cover.some(l => /本科|学士/.test(l.str)) ? '学士' : cover.some(l => /博士/.test(l.str) && !/导师|教授/.test(l.str)) ? '博士' : cover.some(l => /硕士|碩士/.test(l.str)) ? '硕士' : '');
  if (degree) d.degree = degree; else { d.degree = '硕士'; flag('degree', '没有找到学位层级，暂按“硕士”'); }

  // 年份
  d.year = yearFrom(vals.date || '');
  if (d.year && !/答辩|授予/.test(coverDate)) notes.push(`年份取自封面的“${coverDate}”，如与答辩年份不同请修改（第64条）`);
  if (!d.year) { const k = cover.findIndex((l, i) => !(labels[i] && labels[i].kind !== 'date') && l.str.length <= 18 && yearFrom(l.str) && !/级|入学/.test(l.str)); if (k >= 0) { d.year = yearFrom(cover[k].str); notes.push('年份取自封面日期，如与答辩年份不同请修改（第64条）'); } }
  if (!d.year) {
    const ys = [...(tailText + '\n' + bodyText.slice(0, 5000)).matchAll(/(?:签名|日期|时间)\s*[:：]?[^\n]{0,30}?((?:19|20)\d{2})\s*(?:年|[.．\/\-－])\s*\d{1,2}/g)].map(m => +m[1]);
    if (ys.length) { d.year = String(Math.max(...ys)); flag('year', '年份取自论文声明的签署日期，答辩年份请核对'); if (!via.includes('论文声明')) via.push('论文声明'); }
  }
  if (!d.year && fn && fn.year) { d.year = fn.year; flag('year', '年份只来自文件名'); }
  if (!d.year) notes.push('没有找到答辩年份，请补充');
  if (!d.school) notes.push('没有找到学位授予单位（封面校名可能是图片），请补充');
  if (!d.authors) notes.push('没有找到作者，请补充');
  if (doc.ocr) notes.unshift(`PDF 中没有可读取的文字，已用系统文字识别（OCR）读取前 ${doc.ocr} 页，识别结果可能有错字`);
  const r = { type: 'cn_thesis', data: d, unsure, conf: d.title && d.authors && d.school && d.year && !unsure.length ? 'high' : 'mid', via: via.join(' + '), notes };
  return X.finalizeMeta(r, { zhDoc: true, hay: nt(later) });
}
/** 读取 PDF 时判断：是否像学位论文（需要再读最后几页） */
function looksThesis(text) {
  const t = String(text || '').slice(0, 6000).split('\n').map(X.normLine), s = t.join('\n');
  return t.some(l => l.length <= 36 && !/[《》]/.test(l) && degreeLine(l)) || DECL.test(s.replace(/\n/g, '')) || (/(?:指导|指導|导师)/.test(s.slice(0, 1500)) && /(?:论文|論文)/.test(s.slice(0, 1500)));
}
Object.assign(X, { thesisInfo, looksThesis });
})(typeof globalThis !== 'undefined' ? globalThis : this);
