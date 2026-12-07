/* ==========================================================
 * 核心模块（二）：作者与责任者（第27—36、96、102条）
 * ========================================================== */
(function (root) {
'use strict';
const U = root.CiteUtil;
const { clean, cnText } = U;

const DYNASTIES = new Set(('先秦 春秋 战国 秦 汉 西汉 东汉 新 三国 魏 曹魏 蜀 蜀汉 吴 东吴 晋 西晋 东晋 南北朝 南朝 北朝 南朝宋 刘宋 齐 南齐 梁 南梁 陈 ' +
  '北魏 东魏 西魏 北齐 北周 隋 唐 五代 后梁 后唐 后晋 后汉 后周 宋 北宋 南宋 辽 金 西夏 元 明 南明 清 周 西周 东周 商 夏').split(' '));
const NAT_FIX = { '巴': '巴西', '希腊': '古希腊', '罗马': '古罗马', '中': '' };
const ROLE_RE = /(主编|副主编|总主编|编著|编译|编写|编辑|编选|汇编|编|著|译注|译|整理|口述|点校|校注|校点|勘校|校|修订|撰)$/;

/** 解析中文责任者字符串：返回 {list:[{name,nat,dyn}], etal, role} */
function parseCNPeople(str) {
  str = clean(str);
  const res = { list: [], etal: false, role: '' };
  if (!str) return res;
  str = str.replace(/[：:]$/, '');
  const m = str.match(ROLE_RE);
  if (m && str.length > m[1].length + 1) { res.role = m[1]; str = str.slice(0, -m[1].length).trim(); }
  if (/等$/.test(str) && str.length > 2) { res.etal = true; str = str.replace(/\s*等$/, ''); }
  const parts = str.split(/\s*[、，,；;]\s*/).filter(Boolean);
  for (let p of parts) {
    let nat = '', dyn = '';
    let mm = p.match(/^[\[［【〔(（<〈]\s*([^\]］】〕)）>〉]{1,8}?)\s*[\]］】〕)）>〉]\s*(.+)$/);
    if (mm) {
      const tag = mm[1].trim(); p = mm[2];
      if (DYNASTIES.has(tag)) dyn = tag; else nat = tag;
    } else if ((mm = p.match(/^(.+?)\s*[(（]\s*(美|英|德|法|日|意|俄|苏|加|澳|韩|荷|奥)\s*[)）]$/))) {
      p = mm[1]; nat = mm[2];
    }
    p = p.replace(ROLE_RE, m2 => (p.length > m2.length + 1 && parts.length > 1 ? '' : m2));
    res.list.push({ name: cnName(p), nat, dyn });
  }
  return res;
}
function cnName(n) {
  n = cnText(n);
  n = n.replace(/(?<=[㐀-鿿])\s+(?=[㐀-鿿])/g, '');   // 王 名扬 → 王名扬
  return n;
}

/** 格式化中文责任者（第33、35条）
 * opts.cnTruncate: 超过3人时截断；opts.cnKeep: 保留几位 */
function fmtCNPeople(p, ctx, opts) {
  opts = opts || {};
  let list = p.list.slice();
  let etal = p.etal;
  if (!list.length) return '';
  if (opts.cnTruncate !== false && list.length > 3) {
    const keep = opts.cnKeep || 2;
    ctx && ctx.info(`作者共${list.length}人，已保留前${keep}位并加“等”字（可在设置中调整）`, '第35条');
    list = list.slice(0, keep); etal = true;
  }
  let prevNat = null;
  const out = list.map(a => {
    let s = '';
    if (a.dyn) s += '（' + a.dyn + '）';
    let nat = a.nat;
    if (nat in NAT_FIX) {
      if (NAT_FIX[nat] === '') { nat = ''; ctx && ctx.info('中国作者不标注国籍', '第33条'); }
      else { ctx && ctx.warn(`国籍“${nat}”可能引起歧义，建议写作“${NAT_FIX[nat]}”（请核实）`, '第33条'); }
    }
    if (nat && nat !== prevNat) s += '［' + nat + '］';
    prevNat = nat || null;
    s += a.name;
    return s;
  });
  if (list.some(a => /拙|氏著/.test(a.name))) ctx && ctx.warn('不使用“拙著”“氏著”之类的称谓', '第32条');
  return out.join('、') + (etal ? '等' : '');
}
/** 再次引用用的简短作者：外籍只写姓，不加国籍、朝代；三人以上写第一位加“等”（第13条） */
function shortCNPeople(str) {
  const p = parseCNPeople(str);
  if (!p.list.length) return '';
  const names = p.list.map(a => (a.nat ? a.name.split('·').pop() : a.name));
  if (names.length >= 3 || p.etal) return names[0] + '等';
  return names.join('、');
}

/* ---------- 西文人名 ---------- */
const PARTICLES = /^(van|von|de|del|della|der|den|di|da|du|la|le|ter|ten|dos|das|bin|al|el|zu|af)$/i;
function normWesternName(n) {
  n = clean(n).replace(/^[,，;]+|[,，;]+$/g, '').trim();
  if (!n) return n;
  if (n === n.toUpperCase() && /[A-Z]{3,}/.test(n) && /\s/.test(n)) {   // 单独一个全大写的词是机构简称（OECD），不改
      // RICHARD A. POSNER → Richard A. Posner
    n = n.toLowerCase().replace(/(^|[\s\-'.])([a-zà-ÿ])/g, (m, a, b) => a + b.toUpperCase());
  }
  n = n.replace(/\b([A-Z])\.(?=[A-Z])/g, '$1. ');      // C.A. → C. A.
  n = n.replace(/\b([A-Z])(?=\s|$)(?!\.)/g, '$1.');    // Charles A Reich → Charles A. Reich
  return n.replace(/\s+/g, ' ');
}
/** 解析西文责任者。lang: en/fr/de/it/ru */
function parseWesternPeople(str) {
  let s = clean(str);
  const res = { list: [], etal: false, role: '' };
  if (!s) return res;
  let m;
  if ((m = s.match(/[,\s]*\(?\s*(eds?\.|chief eds?\.|editors?|dir\.|Hrsg\.|hrsg\.|a cura di|ред\.)\s*\)?\s*$/i))) {
    const r = m[1].toLowerCase();
    res.role = /chief/.test(r) ? 'chief ed.' : /^eds|editors/.test(r) ? 'eds.' : /^ed|editor/.test(r) ? 'ed.' : m[1];
    s = s.slice(0, m.index).trim();
  }
  if ((m = s.match(/[,\s]*(et al\.?|et a\.|u\.\s?a\.|и др\.|ほか|他)$/i))) { res.etal = true; s = s.slice(0, m.index).trim(); }
  let parts;
  if (/;/.test(s)) parts = s.split(/\s*;\s*/);
  else if (/\b(?:Department|Ministry|Office|Commission|Council|Committee|Bureau|Agency|Institute|Cent(?:re|er)|Organi[sz]ation|Association|Authority)\b/.test(s) && !/&|,/.test(s)) parts = [s];   // 机构名称中的 and 不是并列作者
  else parts = s.split(/\s*,?\s*&\s*|\s*,?\s+and\s+|\s+et\s+|\s*\/\s*|\s+и\s+|\s+e\s+(?=[A-Z])|\s*＝\s*/);
  const names = [];
  for (const part of parts) {
    if (!part) continue;
    const chunks = part.split(/\s*,\s*/).filter(c => c && !/^(jr\.?|sr\.?|ii|iii)$/i.test(c));
    if (chunks.length === 1) { names.push(chunks[0]); continue; }
    const surnameLike = c => /^[^\s]+$/.test(c) || c.split(/\s+/).every((w, i, arr) => i === arr.length - 1 || PARTICLES.test(w));
    const givenLike = c => /^([A-ZÀ-Þ][a-zà-ÿ'\-]*\.?\s*|[A-ZÀ-Þ]\.\s*)+$/.test(c);
    const inverted = chunks.length % 2 === 0 &&
      chunks.every((c, i) => (i % 2 === 0 ? surnameLike(c) : givenLike(c)));
    if (inverted) { for (let i = 0; i < chunks.length; i += 2) names.push(chunks[i + 1] + ' ' + chunks[i]); }
    else names.push(...chunks);
  }
  res.list = names.map(n => {
    // GB/T 7714 西文著录：REICH C A → C. A. Reich
    const g = n.match(/^([A-Z][A-Z'\-]+)\s+((?:[A-Z]\.?\s*){1,3})$/);
    if (g) return normWesternName(g[2].trim().split(/\.?\s*/).filter(Boolean).map(x => x + '.').join(' ') + ' ' + g[1]);
    return normWesternName(n);
  }).filter(Boolean);
  return res;
}
const LANG_JOIN = {
  en: { two: ' & ', last: ' & ', etal: ' et al.' },
  fr: { two: ' et ', last: ' et ', etal: ' et a.' },
  de: { two: '/', last: '/', sep: '/', etal: ' u.a.' },
  it: { two: ' e ', last: ' e ', etal: ' et al.' },
  ru: { two: ' и ', last: ' и ', etal: ' и др.' },
};
/* 第96条：外文文献中华人姓在前、名在后的，姓氏用大写字母或小型大写字母（ZHANG Li），名的拼音合写为一个单词，复姓加连接号 */
const PY = "(?:zh|ch|sh|[bpmfdtnlgkhjqxrzcsyw])?(?:iang|iong|uang|ueng|ang|eng|ing|ong|ian|iao|uai|uan|ai|ei|ao|ou|an|en|er|ia|ie|in|iu|ua|uo|ui|un|ue|a|o|e|i|u)";
const PY_WORD = new RegExp('^(?:' + PY + '){1,3}$', 'i'), PY_ONE = new RegExp('^' + PY + '$', 'i');
const CN_SURNAMES = new Set(('wang li zhang liu chen yang huang zhao wu zhou xu sun ma zhu hu guo he gao lin luo zheng liang xie song tang han feng deng cao peng zeng xiao tian dong pan yuan cai jiang yu du ye cheng wei su lu ding ren shen yao jin fu zhong cui tan liao fan wan qian dai mo kong bai qin shi qiu xiong mao hao gu meng long duan lei hou shao wen tao yan qi kang ni xia zou mei shang ou yin fang hong lv lyu jia ji yi bao zhan niu').split(' '));
/** 姓氏为大写字母的写法：ZHANG Li、SHANG-GUAN Piliang */
const SURNAME_FIRST = /^([A-Z][A-Z'’]+(?:-[A-Z][A-Z'’]+)?)\s+([A-Z][a-z'’\-]+.*)$/;
const capWord = w => w.toLowerCase().replace(/(^|-)([a-z])/g, (m, a, b) => a + b.toUpperCase());
function cnNameStyle(n, opts) {
  const m = n.match(SURNAME_FIRST);
  if (!m || !opts || opts.surnameCase !== 'smallcaps') return n;
  return U.sc(capWord(m[1])) + ' ' + m[2];
}
/** 像是姓在前、但姓氏没有大写的华人姓名（He Haibo）：提示，不改 */
function looksCnSurnameFirst(n) {
  const w = n.split(/\s+/);
  return w.length === 2 && CN_SURNAMES.has(w[0].toLowerCase().replace(/-.*/, '')) && /^[A-Z][a-z]+$/.test(w[0]) && /^[A-Z][a-z\-]+$/.test(w[1]) && PY_WORD.test(w[1].replace(/-/g, '')) && !(CN_SURNAMES.has(w[1].toLowerCase()) && PY_ONE.test(w[1]));
}
function fmtWesternPeople(p, lang, ctx, opts) {
  opts = opts || {};
  const J = LANG_JOIN[lang] || LANG_JOIN.en;
  const odd = p.list.filter(looksCnSurnameFirst);
  if (odd.length && ctx) ctx.warn(`“${odd.join('”“')}”如果是姓在前的华人姓名，姓氏应大写或用小型大写，如“${odd[0].split(/\s+/)[0].toUpperCase()} ${odd[0].split(/\s+/)[1]}”；名在前的请忽略`, '第96条');
  let list = p.list.map(n => cnNameStyle(n, opts)), etal = p.etal;
  if (!list.length) return '';
  if (opts.enTruncate !== false && list.length > 3) {
    const keep = opts.enKeep || 1;
    ctx && ctx.info(`作者超过三位，已保留前${keep}位并加“${J.etal.trim()}”`, lang === 'de' ? '第123条' : lang === 'fr' ? '第116条' : '第102条');
    list = list.slice(0, keep); etal = true;
  }
  let s;
  if (etal) s = list.join(J.sep || ', ') + J.etal;
  else if (list.length === 1) s = list[0];
  else if (list.length === 2) s = list[0] + J.two + list[1];
  else s = list.slice(0, -1).join(J.sep || ', ') + J.last + list[list.length - 1];
  return s;
}
function surname(n) {
  const k = clean(n).match(SURNAME_FIRST); if (k) return capWord(k[1]);   // 姓在前：ZHANG Li
  const parts = clean(n).split(/\s+/);
  let i = parts.length - 1;
  while (i > 0 && PARTICLES.test(parts[i - 1])) i--;
  return parts.slice(i).join(' ');
}

root.CitePeople = { DYNASTIES, parseCNPeople, fmtCNPeople, shortCNPeople, cnName, parseWesternPeople, fmtWesternPeople, normWesternName, surname, ROLE_RE };
})(typeof globalThis !== 'undefined' ? globalThis : this);
