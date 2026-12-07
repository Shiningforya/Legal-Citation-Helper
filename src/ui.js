/* ==========================================================
 * 界面逻辑
 * ========================================================== */
(function () {
'use strict';
const ON = window.CiteOnline;
const U = window.CiteUtil, P = window.CitePeople, T = window.CiteTypes, X = window.CiteParse, F = window.CiteFiles, AI = window.CiteAI, E = window.CiteExport, CD = window.CiteDoc, SY = window.CiteSync;
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const el = (tag, attrs, ...kids) => {
  const e = document.createElement(tag);
  for (const k in attrs || {}) {
    const v = attrs[k];
    if (k === 'class') e.className = v; else if (k === 'html') e.innerHTML = v; else if (k === 'text') e.textContent = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (v === true) e.setAttribute(k, ''); else if (v !== false && v != null) e.setAttribute(k, v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(c));
  return e;
};
const esc = U.escHTML;
const icon = id => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('class', 'i'); const u = document.createElementNS('http://www.w3.org/2000/svg', 'use'); u.setAttribute('href', '#i-' + id); s.append(u); return s; };

/* ---------- 存储：桌面版写入本机数据文件，网页版用浏览器存储（失败时静默降级） ---------- */
const D = window.desktop || null;
if (D) document.documentElement.classList.add('desktop', 'os-' + D.platform);
const store = D ? { get: (k, d) => D.storeGet(k, d), set: (k, v) => D.storeSet(k, v), del: k => D.storeSet(k, null) } : {
  get(k, d) { try { const v = localStorage.getItem('lci.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('lci.' + k, JSON.stringify(v)); } catch (e) { /* 忽略 */ } },
  del(k) { try { localStorage.removeItem('lci.' + k); } catch (e) { /* 忽略 */ } },
};
const sess = {
  get(k) { try { return sessionStorage.getItem('lci.' + k) || ''; } catch (e) { return ''; } },
  set(k, v) { try { sessionStorage.setItem('lci.' + k, v); } catch (e) { /* 忽略 */ } },
};

/* ---------- 设置 ---------- */
const FMT_SETTINGS = [
  { k: 'noteStyle', l: '脚注编号', opts: [['hex', '〔1〕'], ['circle', '①'], ['square', '[1]'], ['dot', '1.'], ['none', '不显示']] },
  { k: 'stripPRC', l: '法律名称省略“中华人民共和国”', check: true, note: '第67条' },
  { k: 'cnTruncate', l: '中文作者超过三人时加“等”', check: true, note: '第35条' },
  { k: 'cnKeep', l: '中文作者保留', opts: [['1', '1 位'], ['2', '2 位']] },
  { k: 'enTruncate', l: '外文作者超过三位时加 et al.', check: true, note: '第102条' },
  { k: 'enKeep', l: '外文作者保留', opts: [['1', '1 位'], ['2', '2 位']] },
  { k: 'surnameCase', l: '外文文献中华人姓在前时的姓氏', opts: [['upper', '大写字母（ZHANG Li）'], ['smallcaps', '小型大写字母']], note: '第96条' },
  { k: 'enJournalStyle', l: '英文期刊卷次', opts: [['1', '73 Yale Law Journal 733 (1964)'], ['2', 'Stanford Law Review, Vol. 56:1, p. 1-73 (2003)']] },
  { k: 'titleCase', l: '英文标题实词首字母大写', check: true, note: '第103条' },
  { k: 'expandAbbr', l: '英文期刊缩写展开为全称', check: true, note: '第97条' },
  { k: 'shortStyle', l: '再次引用略写', opts: [['title', '同前注〔16〕，耶林：《为权利而斗争》'], ['kind', '同前注〔16〕，耶林书']] },
  { k: 'transferSep', l: '“转引自”前的标点', opts: [['。', '句号'], ['，', '逗号']] },
  { k: 'ibid', l: '紧邻相同文献写“同上注 / Ibid.”', check: true },
];
const DEF_SET = Object.assign({}, T.DEFAULT_OPTS, { noteStyle: 'hex', shortStyle: 'title', ibid: true, cnKeep: '2', enKeep: '1', aiProvider: '', aiBase: '', aiModel: '', aiRemember: false, aiOn: null, aiEffort: '', aiCaps: {}, aiPrice: {},
  theme: '', btMode: 'smart', btRecite: false, btKeepNum: true, btStart: 1, btAI: false, fAI: false, bibGroup: 'lang', bibSort: 'name', bibNum: 'none', bibRestart: '0', bibHead: 'plain', bibNumFmt: '[#]', bibNumDigits: 'arabic', bibNumStart: 1,
  onlineCheck: true, libDir: '', nameTpl: '{作者}_{年份}_{主标题}', importMode: 'copy', renameOnImport: true, autoRename: true, noteOpen: 'app', noteDir: '笔记',
  updateCheck: !!D, libInFolder: false, davOn: false, davLink: null, davServer: '', davUser: '', davFolder: '法学引注助手', davEntries: true, davNotes: true, davFiles: false, davSettings: false, davAuto: 'off' });
// 可同步的设置（不含本机路径、AI 与同步本身的设置）
const SYNC_SET_KEYS = ['surnameCase', 'noteStyle', 'stripPRC', 'cnTruncate', 'cnKeep', 'enTruncate', 'enKeep', 'enJournalStyle', 'titleCase', 'expandAbbr', 'shortStyle', 'ibid', 'transferSep',
  'theme', 'btMode', 'btRecite', 'btKeepNum', 'btStart', 'onlineCheck', 'bibGroup', 'bibSort', 'bibNum', 'bibRestart', 'bibHead', 'bibNumFmt', 'bibNumDigits', 'bibNumStart', 'nameTpl', 'importMode', 'renameOnImport', 'autoRename', 'noteOpen', 'noteDir'];
const GEN_SETTINGS = [
  { group: '外观', items: [{ k: 'theme', l: '外观', opts: [['', '跟随系统'], ['light', '浅色'], ['dark', '深色']] }] },
  { group: '批量引注', items: [
    { k: 'btMode', l: '粘贴脚注的处理方式', opts: [['smart', '智能转换（识别后重排）'], ['fix', '仅校对（保留原结构）']] },
    { k: 'btRecite', l: '再次引用自动略写', check: true, note: '投稿时不建议使用' },
    { k: 'btKeepNum', l: '沿用脚注原编号', check: true },
    { k: 'btStart', l: '起始编号', num: true }] },
  { group: '联网核查', items: [
    { k: 'onlineCheck', l: '导入文件的信息不完整时联网核对', check: true, note: 'Crossref / OpenAlex，只发送标题、第一作者或 DOI' }] },
  { group: 'AI 识别', items: [
    { k: 'fAI', l: '导入文件后用 AI 识别', check: true },
    { k: 'btAI', l: '规则无法识别的脚注交给 AI', check: true }] },
];
let S = Object.assign({}, DEF_SET, store.get('settings', {}));
if (typeof S.bibRestart === 'boolean') S.bibRestart = S.bibRestart ? 'top' : '0';   // 3.2.3 以前为是 / 否
// 桌面版 3.4.0 起默认自动检查更新；旧版会把当时的默认值“关”一并存下，所以升级后改开一次，之后以用户的选择为准
if (D && !store.get('updDefault', false)) { S.updateCheck = true; store.set('settings', S); store.set('updDefault', true); }
const opts = () => Object.assign({}, S, { cnKeep: +S.cnKeep, enKeep: +S.enKeep });
const saveSet = quiet => { store.set('settings', S); if (quiet !== true) store.set('setMt', Date.now()); };
function aiKey() { if (D) return D.getSecret('aikey'); return S.aiRemember ? store.get('aikey', '') : sess.get('aikey'); }
function setAiKey(v) { if (D) { D.setSecret('aikey', v); return; } if (S.aiRemember) { store.set('aikey', v); } else { store.del('aikey'); sess.set('aikey', v); } }
function aiCfg() {
  const p = AI.PROVIDERS[S.aiProvider] || { base: '', model: '' };
  return { provider: S.aiProvider, key: aiKey(), base: S.aiBase || p.base, model: S.aiModel || p.model, effort: S.aiEffort || 'off', caps: (S.aiCaps || {})[S.aiProvider + '|' + (S.aiModel || p.model)] || null };
}
/** AI 可用：设置中已连接，且密钥等齐全 */
const aiReady = () => S.aiOn === true && aiFilled();
function aiFilled() { const c = aiCfg(); if (!AI.PROVIDERS[c.provider]) return false; return !!(c.model && (c.key || c.provider === 'custom' || (D && D.secretPending && D.secretPending('aikey')))); }
if (S.aiThink != null) { if (S.aiThink && !S.aiEffort) S.aiEffort = 'high'; delete S.aiThink; store.set('settings', S); }   // 3.4.4 的“思考模式”开关
if (AI.retired(S.aiProvider, S.aiModel)) { S.aiModel = ''; store.set('settings', S); }   // 已下线的模型改用现在的默认模型
// 3.4.1 起改为手动连接；旧版已填好的视为已连接
if (S.aiOn == null) { S.aiOn = aiFilled(); store.set('settings', S); }
if (S.davLink == null) { S.davLink = !!(S.davOn && S.davServer && S.davUser); store.set('settings', S); }
// 桌面版（macOS）：旧版保存在钥匙串中的密钥，在第一次调用 AI 时才读取（转存到本机后不再访问钥匙串）
if (D && D.ensureSecret) for (const fn of ['test', 'parseText', 'parseDoc', 'segment']) {
  const orig = AI[fn];
  if (typeof orig === 'function') AI[fn] = async (cfg, ...rest) => { if (cfg && !cfg.key && D.secretPending('aikey')) cfg = Object.assign({}, cfg, { key: await D.ensureSecret('aikey') }); return orig.call(AI, cfg, ...rest); };
}

let setTab = 'gen';
const cellFor = (sd, onChange) => {
  if (sd.check) return el('label', { class: 'cell' }, el('span', { class: 'grow' }, sd.l, sd.note ? el('span', { class: 'muted tiny' }, '  ' + sd.note) : null),
    el('input', { type: 'checkbox', class: 'switch', checked: !!S[sd.k], onchange: e => { S[sd.k] = e.target.checked; saveSet(); onChange(sd.k); } }));
  if (sd.num) return el('div', { class: 'cell' }, el('span', { class: 'lab' }, sd.l), el('div', { class: 'grow' }, el('input', { type: 'number', min: 1, value: S[sd.k], onchange: e => { S[sd.k] = Math.max(1, +e.target.value || 1); saveSet(); onChange(sd.k); } })));
  return el('div', { class: 'cell' }, el('span', { class: 'lab' }, sd.l), el('div', { class: 'grow' },
    el('select', { onchange: e => { S[sd.k] = e.target.value; saveSet(); onChange(sd.k); } }, sd.opts.map(([v, l]) => el('option', { value: v, selected: String(S[sd.k]) === v }, l)))));
};
function onSettingChange(k) {
  if (k === 'theme') applyTheme(S.theme);
  if ((k === 'fAI' || k === 'btAI') && S[k] && !aiReady()) toast('请在“AI 服务”中完成配置');
  refreshAll();
}
/* ---------- AI 用量（只记数字，不记内容；仅供参考） ---------- */
const dayKey = (t = Date.now()) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const usageAll = () => store.get('aiUsage', { total: {}, days: {} });
const addUse = (o, k, x) => { const r = o[k] = o[k] || { n: 0, none: 0, in: 0, hit: 0, out: 0 }; r.n++; if (x.in == null) r.none++; else { r.in += x.in; r.hit += x.hit; r.out += x.out; } };
AI.onUsage = x => {
  const all = usageAll(), k = x.provider + '|' + x.model, d = dayKey();
  addUse(all.total, k, x); addUse(all.days[d] = all.days[d] || {}, k, x);
  const keep = Object.keys(all.days).sort().slice(-62); for (const y of Object.keys(all.days)) if (!keep.includes(y)) delete all.days[y];
  store.set('aiUsage', all);
};
/** 合计：scope 为 day / month / total；返回 { n, none, in, hit, out, cost: { '¥': x }, part }（part：有模型没有填单价） */
function usageSum(scope) {
  const all = usageAll(), sets = scope === 'total' ? [all.total] : scope === 'day' ? [all.days[dayKey()] || {}] : Object.entries(all.days).filter(([d]) => d.startsWith(dayKey().slice(0, 7))).map(x => x[1]);
  const r = { n: 0, none: 0, in: 0, hit: 0, out: 0, cost: {}, part: false };
  for (const o of sets) for (const [k, x] of Object.entries(o)) {
    for (const f of ['n', 'none', 'in', 'hit', 'out']) r[f] += x[f];
    const c = costOf(k, x); if (c) r.cost[c.cur] = (r.cost[c.cur] || 0) + c.v; else if (x.in + x.out) r.part = true;
  }
  return r;
}
const num = v => { const n = parseFloat(v); return isFinite(n) && n >= 0 ? n : null; };
/** 按填写的单价计算；没有填则返回 null */
function costOf(k, x) {
  const p = (S.aiPrice || {})[k]; if (!p) return null;
  const pin = num(p.in), pout = num(p.out), phit = num(p.hit); if (pin == null && pout == null) return null;
  return { cur: p.cur || '¥', v: ((x.in - x.hit) * (pin || 0) + x.hit * (phit == null ? pin || 0 : phit) + x.out * (pout || 0)) / 1e6 };
}
const tok = n => (n >= 10000 ? (n / 10000).toFixed(n >= 1e6 ? 0 : 1) + ' 万' : String(Math.round(n)));
const money = c => Object.entries(c).map(([cur, v]) => `约 ${cur}${v < 0.01 && v > 0 ? '<0.01' : v.toFixed(2)}`).join(' + ');
const usageText = r => (r.n ? `${r.n} 次请求 · 输入 ${tok(r.in)}${r.hit ? `（缓存命中 ${tok(r.hit)}）` : ''} · 输出 ${tok(r.out)} token` + (Object.keys(r.cost).length ? ` · ${money(r.cost)}${r.part ? '（部分模型没有填单价）' : ''}` : '') + (r.none ? ` · 其中 ${r.none} 次服务商未提供用量` : '') : '没有记录');
/** 处理 n 条大约需要的 token：有记录的按这个模型的平均值，没有的按说明文字的长度估计 */
function estimateTokens(n) {
  const c = aiCfg(), x = usageAll().total[c.provider + '|' + c.model];
  if (x && x.n - x.none >= 5) { const m = x.n - x.none; return { in: x.in / m * n, hit: x.hit / m * n, out: x.out / m * n, rough: false }; }
  const sys = X.AI_SYSTEM(), zh = (sys.match(/[一-鿿]/g) || []).length, per = zh * 0.7 + (sys.length - zh) * 0.3 + 150;
  return { in: per * n, hit: 0, out: ({ low: 800, high: 1500, max: 3000 }[S.aiEffort] || 220) * n, rough: true };
}
/** 调用较多时先提示 */
async function confirmMany(n, what) {
  if (n <= 30) return true;
  const e = estimateTokens(n), c = aiCfg(), cost = costOf(c.provider + '|' + c.model, e), d = usageSum('day'), t = usageSum('total');
  return await choose(`将逐条调用 AI 处理 ${n} ${what}`, `调用较多，可能花费较多 token。预计约 ${tok(e.in + e.out)} token${cost ? `，${money({ [cost.cur]: cost.v })}` : ''}${e.rough ? '（粗略估计）' : '（按以往平均估计）'}${S.aiEffort && S.aiEffort !== 'off' ? `；思考强度为“${AI.LEVEL_NAME[S.aiEffort]}”，会更多` : ''}。今日已用 ${tok(d.in + d.out)} token，累计 ${tok(t.in + t.out)} token。以上仅供参考，以服务商账单为准。`, [['', '取消'], ['go', '继续处理']]) === 'go';
}
/** 思考强度：四档固定；模型没有所选档位时自动用最接近的一档（能从接口读到档位的，先告诉用户） */
function effortCell() {
  const c = aiCfg(), cur = S.aiEffort || 'off', r = AI.pickEffort(c, cur), note = el('small', { class: 'muted', style: 'display:block' });
  note.textContent = r.note || (cur === 'off' ? '默认关闭。开启后更慢、更费 token；模型没有所选档位时，自动用最接近的一档' : '模型没有所选档位时，自动用最接近的一档');
  const sel = el('select', { class: 'sm', 'aria-label': '思考强度', onchange: async e => {
    S.aiEffort = e.target.value; saveSet();
    const box = e.target.closest('.cell'); box.innerHTML = ''; box.append(...effortCell());
    const x = AI.pickEffort(aiCfg(), S.aiEffort); if (x.note) await choose('思考强度', x.note + '。', [['', '知道了']]);
  } }, ['off', 'low', 'high', 'max'].map(v => el('option', { value: v, selected: v === cur }, AI.LEVEL_NAME[v])));
  return [el('span', { class: 'grow' }, '思考强度', note), sel];
}
AI.onEffort = msg => toast(msg, 5000);
/** 连接后读取这个模型的思考档位；服务商不提供的用内置表 */
async function loadCaps() {
  const c = aiCfg(), k = c.provider + '|' + c.model, r = await AI.readCaps(c).catch(() => null);
  if (!r && !(S.aiCaps || {})[k]) return;
  S.aiCaps = Object.assign({}, S.aiCaps); if (r) S.aiCaps[k] = r; else delete S.aiCaps[k];
  saveSet(true);
  const x = AI.pickEffort(aiCfg(), S.aiEffort || 'off'); if (x.note) choose('思考强度', x.note + '。', [['', '知道了']]);
  if ($('#sheetBg').classList.contains('on') && setTab === 'ai') renderSettings();
}
function usageSettings() {
  const c = aiCfg(), k = c.provider + '|' + c.model, pr = Object.assign({ cur: /openai|anthropic/.test(c.provider) ? '$' : '¥' }, (S.aiPrice || {})[k]);
  const rows = [['day', '今日'], ['month', '本月'], ['total', '累计']].map(([sc, l]) => el('div', { class: 'cell' }, el('span', { class: 'lab' }, l), el('span', { class: 'grow small', 'data-usage': sc, text: usageText(usageSum(sc)) })));
  const refresh = () => $$('[data-usage]').forEach(x => { x.textContent = usageText(usageSum(x.dataset.usage)); });
  const set = (f, v) => { S.aiPrice = Object.assign({}, S.aiPrice, { [k]: Object.assign({}, pr, { [f]: v }) }); pr[f] = v; saveSet(true); refresh(); };
  const inp = (f, ph) => { const i = el('input', { type: 'number', min: 0, step: 'any', class: 'sm', placeholder: ph, 'aria-label': ph, oninput: e => set(f, e.target.value) }); i.value = pr[f] == null ? '' : pr[f]; return el('label', { class: 'price' }, el('span', {}, ph), i); };
  return [el('div', { class: 'group-title', text: '用量（仅供参考）' }), el('div', { class: 'group' }, ...rows,
    c.model ? el('div', { class: 'cell col' }, el('span', { class: 'lab', text: `单价（可不填）：${c.model}，每百万 token` }), el('div', { class: 'prices' }, inp('in', '输入'), inp('hit', '缓存命中的输入'), inp('out', '输出'),
      el('label', { class: 'price' }, el('span', {}, '币种'), el('select', { class: 'sm', onchange: e => set('cur', e.target.value) }, ['¥', '$'].map(x => el('option', { value: x, selected: pr.cur === x }, x)))))) : null,
    el('div', { class: 'cell' }, el('span', { class: 'grow small muted' }, '清零后从头记录'), el('button', { class: 'btn sm', onclick: async () => { if (await ask('清零 AI 用量记录？')) { store.set('aiUsage', { total: {}, days: {} }); renderSettings(); } } }, '清零')))];
}
/** 连接状态与“连接 / 测试连接 / 断开连接”按钮（AI 服务、WebDAV 共用） */
let linkMsg = null;   // 刚连接成功时显示的说明
function linkCell({ on, name, hint, test, ready, set, offNote }) {
  const dot = el('span', { class: 'link-dot' + (on ? ' on' : '') }), txt = el('strong', { text: on ? '已连接' : '未连接' }), sub = el('span', { class: 'muted small link-sub' });
  sub.textContent = on ? (linkMsg || name()) : hint; linkMsg = null;
  const state = (cls, t, m) => { dot.className = 'link-dot ' + cls; txt.textContent = t; sub.textContent = m; sub.classList.toggle('err', cls === 'bad'); };
  const btns = el('div', { class: 'btns' });
  const run = async connect => {
    const bad = ready(); if (bad) { state('bad', '未连接', bad); return; }
    const all = [...btns.children]; all.forEach(b => { b.disabled = true; });
    state('busy', '正在连接…', name());
    try {
      const m = await test();
      if (connect) { set(true); linkMsg = name() + (m ? ' · ' + m : ''); renderSettings(); return; }
      state('on', '已连接', m ? '连接正常 · ' + m : '连接正常');
    } catch (e) { state('bad', connect ? '连接失败' : '连接不正常', e.message); }
    all.forEach(b => { b.disabled = false; });
  };
  if (on) btns.append(el('button', { class: 'btn tinted sm', onclick: () => run(false) }, '测试连接'), el('button', { class: 'btn sm danger', title: offNote, onclick: () => { set(false); renderSettings(); } }, '断开连接'));
  else btns.append(el('button', { class: 'btn filled sm', onclick: () => run(true) }, '连接'));
  return el('div', { class: 'cell col link-cell' }, el('div', { class: 'link-state', role: 'status' }, dot, txt, sub), btns);
}
function renderSettings() {
  $$('#setSeg button').forEach(b => b.setAttribute('aria-selected', String(b.dataset.set === setTab)));
  const body = $('#setBody'); body.innerHTML = '';
  if (setTab === 'gen') {
    for (const g of GEN_SETTINGS) body.append(el('div', { class: 'group-title', text: g.group }), el('div', { class: 'group' }, g.items.map(sd => cellFor(sd, onSettingChange))));
    body.append(...updateSettings());
    body.append(el('div', { class: 'group-title', text: '帮助' }), el('div', { class: 'group' },
      el('div', { class: 'cell' }, el('span', { class: 'grow' }, '注意事项'), el('button', { class: 'btn tinted sm', onclick: () => { closeSettings(); showIntro(); } }, '查看'))));
    if (D) body.append(...libSettings());
  } else if (setTab === 'fmt') {
    body.append(el('div', { class: 'group-title', text: '格式' }), el('div', { class: 'group' }, FMT_SETTINGS.map(sd => cellFor(sd, onSettingChange))),
      el('div', { style: 'margin-top:16px' }, el('button', { class: 'btn', onclick: () => { for (const sd of FMT_SETTINGS) S[sd.k] = DEF_SET[sd.k]; saveSet(); renderSettings(); refreshAll(); } }, '恢复默认格式')));
  } else {
    const p = AI.PROVIDERS[S.aiProvider], on = aiReady();
    // 与模型有关的部分（思考强度、用量与单价）：服务商、模型改变时一起刷新
    const effortBox = el('div', { class: 'cell' }), usageBox = el('div', {});
    const paintDeps = () => { effortBox.innerHTML = ''; effortBox.append(...effortCell()); usageBox.innerHTML = ''; if (p) usageBox.append(...usageSettings().filter(Boolean)); };
    const rows = [el('div', { class: 'cell' }, el('span', { class: 'lab' }, '服务商'), el('div', { class: 'grow' }, el('select', { disabled: on, onchange: e => { S.aiProvider = e.target.value; S.aiBase = ''; S.aiModel = ''; S.aiOn = false; saveSet(); renderSettings(); updateAIButtons(); } },
      [el('option', { value: '', selected: !p }, '请选择')].concat(Object.entries(AI.PROVIDERS).map(([k, v]) => el('option', { value: k, selected: k === S.aiProvider }, v.label))))))];
    if (p) {
      const keyIn = el('input', { type: 'password', disabled: on, placeholder: p.keyHint || 'API Key', autocomplete: 'off', spellcheck: 'false', oninput: e => setAiKey(e.target.value.trim()) }); keyIn.value = aiKey();
      if (D && D.secretPending && D.secretPending('aikey')) keyIn.placeholder = '已保存在钥匙串（第一次使用时读取）';
      const show = on ? null : el('button', { class: 'btn ghost sm', onclick: () => { keyIn.type = keyIn.type === 'password' ? 'text' : 'password'; show.textContent = keyIn.type === 'password' ? '显示' : '隐藏'; } }, '显示');
      const baseIn = el('input', { type: 'text', disabled: on, placeholder: p.base, spellcheck: 'false', oninput: e => { S.aiBase = e.target.value.trim(); saveSet(); } }); baseIn.value = S.aiBase;
      const modelIn = el('input', { type: 'text', disabled: on, list: 'aiModels', placeholder: p.model || '模型名称', spellcheck: 'false', oninput: e => { S.aiModel = e.target.value.trim(); saveSet(); paintDeps(); } }); modelIn.value = S.aiModel;
      rows.push(
        el('div', { class: 'cell' }, el('span', { class: 'lab' }, 'API 密钥'), el('div', { class: 'grow', style: 'display:flex;gap:6px' }, keyIn, show)),
        el('div', { class: 'cell' }, el('span', { class: 'lab' }, '模型'), el('div', { class: 'grow' }, modelIn, el('datalist', { id: 'aiModels' }, p.models.map(m => el('option', { value: m }))))),
        el('div', { class: 'cell' }, el('span', { class: 'lab' }, '接口地址'), el('div', { class: 'grow' }, baseIn)));
      rows.push(effortBox);
      if (!D) rows.push(el('label', { class: 'cell' }, el('span', { class: 'grow' }, '在本浏览器中记住密钥'), el('input', { type: 'checkbox', class: 'switch', checked: !!S.aiRemember, onchange: e => { const k = aiKey(); S.aiRemember = e.target.checked; saveSet(); setAiKey(k); } })));
      rows.push(linkCell({
        on, name: () => [p.label, aiCfg().model].filter(Boolean).join(' · '),
        hint: S.aiOn && !on ? '密钥未保留，请重新填写后连接' : '填写后点“连接”，连接成功才会启用 AI',
        test: async () => { const x = await AI.test(aiCfg()); return '测试结果：' + U.toPlain(T.formatCitation(x.type, x.data, opts()).text); },
        ready: () => (aiFilled() ? '' : '请先填写 API 密钥和模型'),
        set: v => { S.aiOn = v; saveSet(); updateAIButtons(); if (v) loadCaps(); },
        offNote: '断开后不再使用 AI，密钥等仍保留在本机，可修改后重新连接。',
      }));
    }
    body.append(el('div', { class: 'group-title', text: 'AI 服务' }), el('div', { class: 'group' }, rows),
      el('p', { class: 'group-note', text: (D ? (D.secretEncrypted ? '密钥经系统加密后保存在本机。' : '密钥保存在本机。') : '密钥只保存在本浏览器中。') + '使用 AI 时，待识别的文字会发送给所选服务商。' }));
    body.append(usageBox); paintDeps();
    if (AI.log.length) body.append(el('details', { class: 'ai-log' }, el('summary', {}, '最近的 AI 请求'), el('ul', {}, AI.log.map(r => el('li', {}, `${new Date(r.t).toTimeString().slice(0, 8)}　${r.ok ? '成功' : r.ms ? '失败' : '进行中'}${r.ms ? `，${(r.ms / 1000).toFixed(1)} 秒` : ''}${r.n > 1 ? `，重试 ${r.n - 1} 次` : ''}${r.msg ? '：' + r.msg : ''}`)))));
  }
}
/* 桌面版：文献管理设置（本地库目录、命名格式、导入方式） */
function libSettings() {
  const sample = lib.find(e => e.data && (e.data.title || e.data.name)) || { type: 'cn_article', data: { authors: '季卫东', title: '法律程序的意义——对中国法制建设的另一种思考', journal: '中国社会科学', year: '1993' } };
  const pathText = el('div', { class: 'path-text', text: libDir() });
  const preview = el('div', { class: 'tpl-preview' });
  const showPreview = () => { preview.textContent = '示例：' + makeFileName(sample) + '.pdf'; };
  const tplIn = el('input', { type: 'text', spellcheck: 'false', oninput: e => { S.nameTpl = e.target.value; saveSet(); showPreview(); } }); tplIn.value = S.nameTpl;
  const insert = k => { const p = tplIn.selectionStart ?? tplIn.value.length; tplIn.value = tplIn.value.slice(0, p) + '{' + k + '}' + tplIn.value.slice(tplIn.selectionEnd ?? p); S.nameTpl = tplIn.value; saveSet(); showPreview(); tplIn.focus(); };
  showPreview();
  const noteDirIn = el('input', { type: 'text', spellcheck: 'false', placeholder: '笔记', onchange: e => { S.noteDir = e.target.value.trim().replace(/^[\/\\]+|[\/\\]+$/g, '') || '笔记'; e.target.value = S.noteDir; saveSet(); } }); noteDirIn.value = S.noteDir || '笔记';
  const choose = async () => {
    const p = await D.files.chooseDir(libDir()); if (!p || p === libDir()) return;
    const rels = lib.flatMap(e => e.files.map(f => f.rel).concat(e.note && e.note.rel ? [e.note.rel] : []));
    if (rels.length && await ask(`把现有的 ${rels.length} 个附件移动到新目录？\n选“取消”则只更改目录，旧文件保留在原处。`)) {
      const map = await D.files.move({ from: libDir(), to: p, rels });
      lib.forEach(e => { e.files.forEach(f => { if (map[f.rel] && !map[f.rel].error) f.rel = map[f.rel].rel; }); if (e.note && map[e.note.rel] && !map[e.note.rel].error) e.note.rel = map[e.note.rel].rel; });
      saveLib();
      const bad = Object.values(map).filter(x => x.error).length;
      toast(bad ? `${bad} 个附件未能移动` : '附件已移动到新目录');
    }
    S.libDir = p; saveSet(); pathText.textContent = p; renderLibrary();
    if (S.libInFolder) libFileSync();
  };
  return [
    el('div', { class: 'group-title', text: '文献管理' }),
    el('div', { class: 'group' },
      el('div', { class: 'cell col' }, el('span', {}, '本地库目录'), pathText, el('div', { class: 'btns' },
        el('button', { class: 'btn tinted sm', onclick: choose }, '选择…'),
        el('button', { class: 'btn ghost sm', onclick: () => D.files.openDir(libDir()) }, D.platform === 'darwin' ? '在访达中打开' : '打开文件夹'))),
      el('div', { class: 'cell col' }, el('span', {}, '附件命名格式'), tplIn,
        el('div', { class: 'btns' }, TOKENS.map(k => el('button', { class: 'tok', onclick: () => insert(k) }, '{' + k + '}'))),
        preview, el('span', { class: 'hint', text: '用“/”可建子文件夹，如 {类型}/{作者}_{年份}_{主标题}。不合法的字符会被替换为下划线，重名时自动加 (2)。' })),
      cellFor({ k: 'importMode', l: '添加附件时', opts: [['copy', '复制到库目录（保留原文件）'], ['move', '移动到库目录']] }, onSettingChange),
      cellFor({ k: 'renameOnImport', l: '添加时按命名格式重命名', check: true }, onSettingChange),
      cellFor({ k: 'autoRename', l: '编辑条目后自动重命名其附件和笔记', check: true }, onSettingChange)),
    el('p', { class: 'group-note', text: '附件保存在本地库目录中，文献库只记录它们的位置。删除条目时，附件会移到废纸篓 / 回收站。' }),
    el('div', { class: 'group-title', text: '笔记' }),
    el('div', { class: 'group' },
      cellFor({ k: 'noteOpen', l: '打开笔记', opts: [['app', '在本程序中编辑'], ['system', '用系统默认的 Markdown 应用打开']] }, onSettingChange),
      el('div', { class: 'cell' }, el('span', { class: 'lab' }, '笔记文件夹'), el('div', { class: 'grow' }, noteDirIn))),
    el('p', { class: 'group-note', text: '每条文献的笔记是一个 .md 文件，保存在本地库目录的笔记文件夹中，文件名与附件命名格式一致。' }),
    ...syncSettings(),
  ];
}
/* 桌面版：同步设置（WebDAV、库目录中的数据文件） */
function syncSettings() {
  const linked = !!S.davLink;
  const field = (k, ph, type) => { const i = el('input', { type: type || 'text', disabled: linked, placeholder: ph || '', spellcheck: 'false', autocomplete: 'off', onchange: e => { S[k] = e.target.value.trim(); saveSet(true); updateSyncBtn(); } }); i.value = S[k] || ''; return i; };
  const passIn = el('input', { type: 'password', disabled: linked, placeholder: D.secretPending && D.secretPending('davpass') ? '已保存在钥匙串（第一次同步时读取）' : '应用密码', autocomplete: 'off', oninput: e => D.setSecret('davpass', e.target.value) }); passIn.value = D.getSecret('davpass') || '';
  const info = el('div', { class: 'muted small', id: 'syncInfo', text: syncInfoText() });
  const sw = (k, l, note, dis) => { const c = cellFor({ k, l, check: true, note }, () => { renderSettings(); updateSyncBtn(); }); if (dis) { c.classList.add('disabled'); c.querySelector('input').disabled = true; } return c; };
  const link = linkCell({
    on: linked, name: () => (S.davServer || '').replace(/^https?:\/\//, '').replace(/\/.*$/, '') + (S.davUser ? ' · ' + S.davUser : ''), hint: '填写后点“连接”，连接成功才会开始同步',
    test: async () => { if (D.ensureSecret) await D.ensureSecret('davpass'); await SY.davTest(davCtx(), davCfg()); return ''; },
    ready: () => (!S.davServer || !S.davUser ? '请先填写服务器地址和账号' : !D.getSecret('davpass') && !(D.secretPending && D.secretPending('davpass')) ? '请先填写密码' : ''),
    set: v => { S.davLink = v; saveSet(true); updateSyncBtn(); setupAutoSync(); },
    offNote: '断开后不再同步，账号等仍保留在本机，可修改后重新连接。',
  });
  const nowBtn = el('button', { class: 'btn filled sm', disabled: !linked, onclick: () => runSync(true) }, '立即同步');
  const out = [
    el('div', { class: 'group-title', text: '同步' }),
    el('div', { class: 'group' }, cellFor({ k: 'libInFolder', l: '把文献库数据也保存在本地库目录中', check: true, note: '用坚果云、iCloud、群晖等同步盘同步整个库目录时开启' }, k => { if (S.libInFolder) libFileSync(true); })),
    el('p', { class: 'group-note', text: `开启后，条目、标签等数据会同时写入库目录中的“法学引注助手-文献库.json”。另一台电脑把库目录设为同一个同步文件夹即可共用；同步盘产生的冲突副本会在打开程序时自动合并。` }),
    el('div', { class: 'group' },
      cellFor({ k: 'davOn', l: '使用 WebDAV 同步', check: true, note: '坚果云、群晖 / 威联通 NAS、Nextcloud 等' }, () => { renderSettings(); updateSyncBtn(); setupAutoSync(); }),
      ...(S.davOn ? [
        el('div', { class: 'cell' }, el('span', { class: 'lab' }, '服务器地址'), el('div', { class: 'grow' }, field('davServer', 'https://dav.jianguoyun.com/dav/'))),
        el('div', { class: 'cell' }, el('span', { class: 'lab' }, '账号'), el('div', { class: 'grow' }, field('davUser', '坚果云为登录邮箱'))),
        el('div', { class: 'cell' }, el('span', { class: 'lab' }, '密码'), el('div', { class: 'grow' }, passIn)),
        el('div', { class: 'cell' }, el('span', { class: 'lab' }, '远程文件夹'), el('div', { class: 'grow' }, field('davFolder', '法学引注助手'))),
        link,
      ] : [])),
    S.davOn ? el('p', { class: 'group-note', text: '坚果云：在网页版“账户信息 → 安全选项 → 第三方应用管理”中添加应用，生成应用密码，填在上面（不是登录密码）。' + (D.platform === 'darwin' ? '密码保存在本机。' : '密码保存在系统凭据管理器中。') }) : null,
    ...(S.davOn ? [
      el('div', { class: 'group-title', text: '同步内容' }),
      el('div', { class: 'group' },
        sw('davEntries', '条目', '文献信息、标签'),
        sw('davNotes', '笔记', 'Markdown 笔记文件', !S.davEntries),
        sw('davFiles', '附件', 'PDF 等文件，可能较大', !S.davEntries),
        sw('davSettings', '设置', '引注格式、命名格式等；不含 API 密钥和本机路径'),
        cellFor({ k: 'davAuto', l: '自动同步', opts: [['off', '不自动同步'], ['start', '打开程序时'], ['10', '打开时及每 10 分钟'], ['30', '打开时及每 30 分钟']] }, () => setupAutoSync())),
      el('div', { class: 'group' }, el('div', { class: 'cell col' }, el('div', { class: 'btns' }, nowBtn), info)),
      el('p', { class: 'group-note', text: '同一条目在两台电脑上都修改过时，以较晚的修改为准；同一个文件两边都改过时，保留本机版本，云端版本另存为“冲突副本”。删除的条目与附件会同步删除，本机文件移到废纸篓 / 回收站。' }),
    ] : []),
  ];
  return out.filter(Boolean);
}
/* ---------- 注意事项：首次打开时显示，之后可在设置中查看 ---------- */
/* 注意事项：内容改动后，看过旧内容的人会再看到一次（按内容自动判断，不用另记版本号） */
const INTRO = [
  ['PDF 识别的可靠程度', '识别结果会标出置信度，无法从文件中印证的字段标为“待确认”。扫描版 PDF 中没有文字信息，只能从文件名或 AI 推测，请勿过度依赖自动识别的结果。'],
  ['联网核查（默认开启）', '信息不全或无法印证时，查询 Crossref、OpenAlex 的公开书目数据补全或印证，只发送标题、第一作者或 DOI；中文期刊收录有限。'],
  ['AI 识别（可选）', '规则无法读全的文献可交给 AI 识别。需要自备 API 密钥（DeepSeek、通义千问、Kimi、智谱等均可）；使用时，待识别的文字会发送给你选择的服务商。“AI 处理”由 AI 逐条拆解原文，并用规则核对、回填，缺少的信息再联网补全，单个引注与批量引注相同；“AI 补全”保留规则拆解的结果，只补缺少的信息。批量处理会花费较多 token，可在“设置 → AI 服务”查看用量。'],
  ['请人工复核', '自动识别可能出错，建议人工复核，尤其是标为橙色、红色（置信度较低、待确认）的内容。'],
];
const INTRO_KEY = (() => { let h = 5381; for (const ch of JSON.stringify(INTRO)) h = ((h * 33) ^ ch.codePointAt(0)) >>> 0; return 'v' + h.toString(36); })();
function showIntro() {
  if ($('.intro-bg')) return;
  const bg = el('div', { class: 'cf-bg intro-bg', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'introTitle' });
  const seen = store.get('introSeen', false), renewed = !!seen && seen !== INTRO_KEY;
  const close = () => { store.set('introSeen', INTRO_KEY); document.removeEventListener('keydown', onKey); bg.remove(); };
  const onKey = e => { if (e.key === 'Escape') close(); };
  const box = el('div', { class: 'cf intro', tabindex: '-1' },
    el('h3', { id: 'introTitle' }, renewed ? '注意事项（内容有更新）' : '注意事项'),
    el('ol', { class: 'intro-list' }, INTRO.map(([t, d]) => el('li', {}, el('strong', {}, t), el('span', {}, d)))),
    el('div', { class: 'btns' },
      el('button', { class: 'btn', onclick: () => { close(); openSettings('ai'); } }, '去设置 AI'),
      el('button', { class: 'btn filled', onclick: close }, '开始使用')));
  bg.append(box);
  document.body.append(bg);
  document.addEventListener('keydown', onKey);
  setTimeout(() => box.focus(), 50);   // 不落在“开始使用”上，以免误按回车就关掉
}

/* ---------- 检查更新（桌面版默认开启，网页版默认关闭） ---------- */
const APP_VERSION = '__APP_VERSION__';
const RELEASES = 'https://github.com/Shiningforya/Legal-Citation-Helper/releases';
const verCmp = (a, b) => { const x = String(a).replace(/^v/, '').split('.').map(Number), y = String(b).replace(/^v/, '').split('.').map(Number); for (let i = 0; i < 3; i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return d; } return 0; };
/** 新版本的下载地址：桌面版直接下载本平台的安装包，网页版下载新的 HTML 文件 */
const GITEE = 'https://gitee.com/Shiningforya/Legal-Citation-Helper/releases', PAGES = 'https://shiningforya.github.io/Legal-Citation-Helper/';
/** 下载线路：检查更新时最快有回复的一条（gitee / pages / github） */
const updLine = () => store.get('updLine', 'github');
function downloadUrl(version) {
  const line = updLine(), name = `Legal-Citation-Helper_${version}_`;
  const base = line === 'gitee' ? `${GITEE}/download/v${version}/` : line === 'pages' ? PAGES : `${RELEASES}/download/v${version}/`;
  if (!D) return (line === 'pages' ? `${GITEE}/download/v${version}/` : base) + name + 'web.html';   // Pages 会直接打开网页而不是下载
  return D.platform === 'darwin' ? base + name + 'macos_arm64.dmg' : D.platform === 'win32' ? base + name + 'windows_x64-setup.exe' : notesUrl(version);
}
/** 更新说明页面 */
const notesUrl = version => (updLine() === 'github' ? RELEASES : GITEE) + '/tag/v' + version;
/* 应用内更新（仅桌面版）：下载并校验 → 由用户点“重启并更新”。顶部提示与设置中的按钮共用一个状态 */
const upd = { phase: 'idle', version: '', got: 0, total: 0, msg: '' };
const canSelfUpdate = () => !!(D && D.update);
/** 更新按钮：随状态显示“立即更新 / 下载进度 / 重启并更新 / 失败” */
function updAction(version) {
  const box = el('span', { class: 'upd-act' }); box.dataset.version = version;
  paintUpd(box);
  return box;
}
const updPct = () => (upd.total ? `正在下载 ${Math.min(100, Math.round(upd.got / upd.total * 100))}%` : '正在下载…');
function browserDownload(version) {
  openRelease(downloadUrl(version));
  toast(D ? '正在用浏览器下载安装包，下载后打开安装即可（文献库与设置会保留）' : '正在下载新版网页文件，用它替换旧文件即可');
}
function paintUpd(box) {
  const version = box.dataset.version;
  box.innerHTML = '';
  if (!canSelfUpdate()) { box.append(el('button', { class: 'btn filled sm', onclick: () => browserDownload(version) }, D ? '用浏览器下载' : '下载新版')); return; }
  if (upd.phase === 'down') box.append(el('button', { class: 'btn tinted sm', title: '查看下载进度', onclick: () => showUpdDialog() }, updPct()));
  else if (upd.phase === 'ready') box.append(el('button', { class: 'btn filled sm', onclick: () => showUpdDialog() }, '已下载，去更新'));
  else if (upd.phase === 'install') box.append(el('span', { class: 'pct' }, '正在安装…'));
  else box.append(el('button', { class: 'btn filled sm', onclick: () => { startUpdate(version); showUpdDialog(); } }, upd.phase === 'error' ? '重试更新' : '立即更新'));
}
/** 更新弹窗：下载进度、重启并更新、失败后的处理。下载时可关闭，在后台继续 */
let updDlg = null;
function showUpdDialog() {
  if (updDlg) return;
  const bg = el('div', { class: 'cf-bg upd-bg', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'updTitle' });
  const title = el('h3', { id: 'updTitle' }), msg = el('p', { class: 'upd-msg' }), bar = el('progress', { 'aria-label': '下载进度' }), btns = el('div', { class: 'btns' });
  const close = () => { if (upd.phase === 'install') return; window.removeEventListener('keydown', onKey, true); bg.remove(); updDlg = null; };
  const onKey = e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } };
  const B = (cls, text, fn) => el('button', { class: 'btn ' + cls, onclick: fn }, text);
  let shown = '';
  const paint = () => {
    const ph = upd.phase;
    title.textContent = ph === 'error' ? '更新没有完成' : `更新到 ${upd.version}`;
    bar.hidden = ph !== 'down' && ph !== 'install';
    if (ph === 'down' && upd.total) { bar.max = upd.total; bar.value = upd.got; } else bar.removeAttribute('value');
    msg.classList.toggle('err', ph === 'error');
    msg.textContent = ph === 'down' ? updPct() : ph === 'ready' ? '新版本已下载。点“重启并更新”后，程序会关闭并自动重新打开；文献库与设置会保留，未存入文献库的内容不会保留。' : ph === 'install' ? '正在安装，程序会自动重新打开…' : upd.msg;
    if (ph === shown) return;
    shown = ph; btns.innerHTML = '';
    if (ph === 'down') btns.append(B('', '在后台下载', close));
    else if (ph === 'ready') btns.append(B('', '稍后', close), B('filled', '重启并更新', installUpdate));
    else if (ph === 'error') btns.append(B('ghost', '关闭', close), B('', '用浏览器下载', () => browserDownload(upd.version)), B('filled', '重试', () => startUpdate(upd.version)));
    const f = btns.querySelector('.filled') || btns.querySelector('button'); if (f) f.focus();
  };
  bg.append(el('div', { class: 'cf upd-dlg' }, title, msg, bar, btns));
  document.body.append(bg); window.addEventListener('keydown', onKey, true);
  updDlg = { paint }; paint();
}
function setUpd(o) { Object.assign(upd, o); $$('.upd-act').forEach(paintUpd); if (updDlg) updDlg.paint(); }
async function startUpdate(version) {
  if (upd.phase === 'down' || upd.phase === 'install') return;
  setUpd({ phase: 'down', version, got: 0, total: 0, msg: '' });
  let last = 0;
  try {
    const v = await D.update.download(p => { const now = Date.now(); if (now - last > 120) { last = now; setUpd({ got: p.got, total: p.total }); } });
    setUpd({ phase: 'ready', version: v });
    showUpdDialog();   // 在后台下载完成时再提示
  } catch (e) { setUpd({ phase: 'error', msg: String((e && e.message) || e) }); }
}
async function installUpdate() {
  if (upd.phase !== 'ready') return;
  setUpd({ phase: 'install' });
  // 等笔记与库目录文件的延迟保存写完，正在进行的同步也先做完
  await new Promise(r => setTimeout(r, 1800));
  while (syncBusy) await new Promise(r => setTimeout(r, 300));
  try { await D.update.install(); } catch (e) { setUpd({ phase: 'error', msg: String((e && e.message) || e) }); }
}
function updateSettings() {
  const res = el('span', { class: 'test-res muted' });
  const newRow = el('div', { class: 'cell', hidden: true });
  const showNew = (version, url) => {
    newRow.innerHTML = '';
    newRow.append(el('span', { class: 'lab' }, '新版本'), el('span', { class: 'grow' }, el('strong', { style: 'color:var(--accent)' }, version)),
      el('button', { class: 'btn ghost sm', onclick: () => openRelease(notesUrl(version)) }, '更新说明'),
      updAction(version));
    newRow.hidden = false;
  };
  const known = store.get('updLatest', null);
  if (known && known.version && verCmp(known.version, APP_VERSION) > 0) showNew(known.version, known.url);
  const btn = el('button', { class: 'btn tinted sm', onclick: async () => {
    btn.disabled = true; res.style.color = ''; res.textContent = '正在检查…';
    const r = await checkUpdate(true, true);
    res.style.color = r.error ? 'var(--red)' : r.newer ? 'var(--accent)' : 'var(--green)';
    res.textContent = r.error ? r.error : r.newer ? `有新版本 ${r.version}` : '已是最新版本';
    if (r.newer) showNew(r.version, r.url); else if (!r.error) newRow.hidden = true;
    btn.disabled = false;
  } }, '立即检查');
  return [
    el('div', { class: 'group-title', text: '检查更新' }),
    el('div', { class: 'group' },
      cellFor({ k: 'updateCheck', l: '自动检查更新', check: true, note: '每天最多一次' }, () => { if (S.updateCheck) checkUpdate(false); }),
      el('div', { class: 'cell' }, el('span', { class: 'lab' }, '当前版本'), el('span', { class: 'grow' }, APP_VERSION), btn, res),
      newRow),
    el('p', { class: 'group-note', text: '检查时只访问本项目在 GitHub、Gitee 的发布页，自动使用较快的线路，不发送任何个人信息。有新版本时在页面顶部和这里提示，由你决定是否' + (canSelfUpdate() ? '更新。' : '下载。') }),
  ];
}
async function getJSONFrom(url, headers) {
  const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), 10000);
  try { const r = await fetch(url, { headers: headers || {}, signal: ctl.signal }); if (!r.ok) throw new Error('服务器返回 ' + r.status); return await r.json(); }
  catch (e) { throw e.name === 'AbortError' ? new Error('连接超时') : e; }
  finally { clearTimeout(tm); }
}
/** 最新发布：同时询问几条线路，第一条有回复后再等一会儿，取其中最新的版本；同一版本取最快的线路 */
async function latestRelease() {
  if (D && D.update && D.update.check) return D.update.check();   // 桌面版由程序询问
  const src = [
    ['github', () => getJSONFrom('https://api.github.com/repos/Shiningforya/Legal-Citation-Helper/releases/latest', { Accept: 'application/vnd.github+json' }).then(j => ({ version: j.tag_name, notes: j.body }))],
    ['pages', () => getJSONFrom(PAGES + 'latest.json?t=' + Math.floor(Date.now() / 600000)).then(j => ({ version: j.version, notes: j.notes }))],
    ['gitee', () => getJSONFrom('https://gitee.com/api/v5/repos/Shiningforya/Legal-Citation-Helper/releases/latest').then(j => ({ version: j.tag_name, notes: j.body }))],
  ];
  const got = []; let err = null;
  await new Promise(done => {
    let left = src.length;
    src.forEach(([line, f]) => f().then(x => { if (/^v?\d+\.\d+/.test(x.version || '')) { got.push({ line, version: String(x.version).replace(/^v/, ''), notes: x.notes || '' }); if (got.length === 1) setTimeout(done, 1200); } }, e => { err = e; }).finally(() => { if (--left === 0) done(); }));
  });
  if (!got.length) throw err || new Error('网络不可用');
  return got.reduce((a, b) => (verCmp(b.version, a.version) > 0 ? b : a));
}
/** 检查更新；manual 为真时忽略“每天一次”和“忽略此版本”；inSettings 为真时结果直接显示在设置中，不弹出顶部提示 */
async function checkUpdate(manual, inSettings) {
  if (!manual && Date.now() - store.get('updLast', 0) < 20 * 3600000) {   // 不必再联网：用上次查到的结果
    const k = store.get('updLatest', null);
    if (k && k.version && verCmp(k.version, APP_VERSION) > 0 && !inSettings && store.get('updSkip', '') !== k.version) showUpdate(k.version, k.url, k.notes || '');
    return {};
  }
  try {
    const j = await latestRelease();
    store.set('updLast', Date.now());
    const version = String(j.version || '').replace(/^v/, '');
    const newer = !!version && verCmp(version, APP_VERSION) > 0;
    if (j.line) store.set('updLine', j.line);
    const url = notesUrl(version);
    store.set('updLatest', newer ? { version, url, notes: String(j.notes || '').slice(0, 400) } : null);
    if (newer && !inSettings && (manual || store.get('updSkip', '') !== version)) showUpdate(version, url, j.notes || '');
    if (!newer) $('#updBanner').hidden = true;
    return { newer, version, url };
  } catch (e) {
    return { error: '无法检查更新：' + ((e && e.message) || (typeof e === 'string' ? e : '网络不可用')) };
  }
}
function openRelease(url) {
  if (D && D.openReleasePage) D.openReleasePage(url).then(err => { if (err) toast('无法打开浏览器：' + err); });
  else window.open(url, '_blank', 'noopener');
}
function showUpdate(version, url, notes) {
  const box = $('#updBanner'); box.innerHTML = '';
  const lines = String(notes).split(/\n/).map(x => x.replace(/^[-*#\s]+/, '').replace(/^\d+[.、]\s*/, '').trim()).filter(Boolean), first = lines.join('；');
  box.append(el('span', { class: 'upd-dot' }),
    el('span', { class: 'grow' }, el('strong', {}, `发现新版本 ${version}`), el('span', { class: 'muted' }, `（当前 ${APP_VERSION}）`), first ? el('span', { class: 'muted small upd-note' }, first) : null),
    el('button', { class: 'btn ghost sm', onclick: () => openRelease(notesUrl(version)) }, '更新说明'),
    updAction(version),
    el('button', { class: 'btn ghost sm', onclick: () => { store.set('updSkip', version); box.hidden = true; } }, '忽略此版本'),
    el('button', { class: 'icon-btn', title: '关闭', 'aria-label': '关闭', onclick: () => { box.hidden = true; } }, '×'));
  box.hidden = false;
}
function openSettings(tab) { setTab = tab || setTab; renderSettings(); $('#sheetBg').classList.add('on'); }
function closeSettings() { $('#sheetBg').classList.remove('on'); updateAIButtons(); }
$('#setBtn').onclick = () => openSettings();
$('#sheetDone').onclick = closeSettings;
$('#sheetBg').addEventListener('click', e => { if (e.target.id === 'sheetBg') closeSettings(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('#sheetBg').classList.contains('on')) closeSettings(); });
$$('#setSeg button').forEach(b => b.onclick = () => { setTab = b.dataset.set; renderSettings(); });
function updateAIButtons() {
  const ok = aiReady();
  $('#qAI').title = ok ? '用 AI 处理' : '点击连接 AI 服务';
  $$('#qAI, #btAI').forEach(b => b.classList.toggle('ai-on', ok));
}

/* ---------- 主题 ---------- */
function applyTheme(t) { if (t) document.documentElement.setAttribute('data-theme', t); else document.documentElement.removeAttribute('data-theme'); }
applyTheme(S.theme);

/* ---------- 提示、复制、下载 ---------- */
let toastTimer;
function toast(msg, ms) { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), ms || 2200); }
const RICH_WRAP = h => '<span style="font-family:\'宋体\',SimSun,\'Songti SC\',serif;font-size:10.5pt">' + h + '</span>';
async function copyRich(html, plain) {
  try {
    if (navigator.clipboard && window.ClipboardItem) {
      await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([RICH_WRAP(html)], { type: 'text/html' }), 'text/plain': new Blob([plain], { type: 'text/plain' }) })]);
      toast('已复制，可直接粘贴到 Word'); return;
    }
  } catch (e) { /* 回退 */ }
  const div = el('div', { html: RICH_WRAP(html), contenteditable: 'true', style: 'position:fixed;left:-9999px;top:0' });
  document.body.append(div);
  const r = document.createRange(); r.selectNodeContents(div);
  const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r);
  try { document.execCommand('copy'); toast('已复制'); } catch (e) { toast('复制失败，请手动选择复制'); }
  sel.removeAllRanges(); div.remove();
}
async function copyPlain(text) {
  try { await navigator.clipboard.writeText(text); toast('已复制纯文本'); return; } catch (e) { /* 回退 */ }
  const ta = el('textarea', { style: 'position:fixed;left:-9999px' }); ta.value = text; document.body.append(ta); ta.select();
  try { document.execCommand('copy'); toast('已复制纯文本'); } catch (e) { toast('复制失败'); } ta.remove();
}
function download(name, content, type) {
  if (D && D.saveFile) {   // 桌面版：系统“存储”对话框
    D.saveFile(name, content instanceof Uint8Array ? content : String(content)).then(r => { if (r && r.startsWith('ERROR:')) toast('保存失败：' + r.slice(6)); else if (r) toast('已保存'); }).catch(e => toast('保存失败：' + (e.message || e)));
    return;
  }
  const a = el('a', { href: URL.createObjectURL(new Blob([content], { type })), download: name });
  document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}
const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const saveDocx = (name, paras, title) => download(name, E.docx(paras, title), DOCX_MIME);
const today = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const ask = async msg => (D && D.confirm ? D.confirm(msg) : confirm(msg));
const markOf = n => U.noteMark(n, S.noteStyle);
const diffHTML = (a, b) => U.diffChars(a, b).map(p => p.t === 'eq' ? esc(p.s) : p.t === 'ins' ? '<ins>' + esc(p.s) + '</ins>' : '<del>' + esc(p.s) + '</del>').join('');
const warnList = (ul, ws) => { ul.innerHTML = ''; ws.forEach(w => ul.append(el('li', { class: w.lv }, el('span', { class: 'dot' }), el('span', { text: w.m }), w.r ? el('span', { class: 'r', text: w.r }) : null))); };
function spinOn(btn, label) { btn.dataset.html = btn.innerHTML; btn.disabled = true; btn.innerHTML = ''; btn.append(el('span', { class: 'spin' }), label); }
function spinOff(btn) { btn.disabled = false; if (btn.dataset.html) btn.innerHTML = btn.dataset.html; }

/* ---------- 页面切换 ---------- */
function showPage(id) {
  $$('[data-page]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.page === id)));
  $$('.page').forEach(s => s.classList.toggle('on', s.id === 'pg-' + id));
  store.set('page', id);
  if (id === 'lib') renderLibrary();
  window.scrollTo({ top: 0 });
}
$$('[data-page]').forEach(b => b.onclick = () => showPage(b.dataset.page));

/* =================== 生成页 =================== */
const LANG_NAME = { zh: '中文', en: 'English', fr: 'Français', de: 'Deutsch', it: 'Italiano', ru: 'Русский', ja: '日本語' };
let curType = store.get('type', 'cn_book'); if (!T.TYPES[curType]) curType = 'cn_book';
let formData = store.get('form', {});
let showAdv = false, lastOut = null, lastSource = '', lastDoi = '';

function typeOptions(cur) {
  const groups = new Map();
  for (const id of T.ORDER) { const t = T.TYPES[id]; if (!groups.has(t.group)) groups.set(t.group, []); groups.get(t.group).push(t); }
  return [...groups].map(([g, ts]) => el('optgroup', { label: g }, ts.map(t => el('option', { value: t.id, selected: t.id === cur }, t.label))));
}
function renderTypeSelect() {
  const sel = $('#typeSel'); sel.innerHTML = '';
  sel.append(...typeOptions(curType));
}
$('#typeSel').onchange = e => setType(e.target.value);
/** 切换类型时保留可用的字段值 */
function adaptData(prev, next, data) {
  const d = prev && next && prev.lang !== next.lang ? {} : Object.assign({}, data);
  for (const f of next.fields) {
    if (f.kind === 'select' && d[f.k] != null && !f.opts.some(o => (Array.isArray(o) ? o[0] : o) === String(d[f.k]))) delete d[f.k];
    if (f.kind === 'check' && d[f.k] != null && typeof d[f.k] !== 'boolean') delete d[f.k];
    if (f.kind !== 'check' && typeof d[f.k] === 'boolean') delete d[f.k];
  }
  return d;
}
function setType(id, keepData) {
  const prev = T.TYPES[curType], next = T.TYPES[id];
  if (!keepData) formData = adaptData(prev, next, formData);
  curType = id; store.set('type', id); store.set('form', formData);
  $('#pdfNote').textContent = D ? '其他选项可在设置中调整。' : 'PDF 首次使用需联网加载解析组件。其他选项可在设置中调整。';
renderTypeSelect(); renderForm(true); updatePreview();
}
/** 一个字段的输入控件；data 随输入改变后调用 changed */
function fieldNode(f, data, dlPrefix, changed) {
  const cls = 'w-' + (f.w || 'half') + (f.adv ? ' adv' : ''), val = data[f.k], out = [];
  const onInput = e => { data[f.k] = e.target.type === 'checkbox' ? e.target.checked : e.target.value; changed(f.k); };
  if (f.kind === 'check') return [el('label', { class: 'toggle cell ' + cls }, el('input', { type: 'checkbox', class: 'switch', checked: !!val, onchange: onInput }), el('span', { class: 'small' }, f.l))];
  let input;
  if (f.kind === 'select') input = el('select', { onchange: onInput }, f.opts.map(o => { const [v, l] = Array.isArray(o) ? o : [o, o === '' ? '（无）' : o]; return el('option', { value: v, selected: String(val == null ? '' : val) === v }, l); }));
  else if (f.kind === 'textarea') { input = el('textarea', { rows: 3, placeholder: f.ph || '', oninput: onInput }); input.value = val || ''; }
  else {
    const listId = f.kind === 'combo' ? dlPrefix + '-' + f.k : null;
    input = el('input', { type: 'text', placeholder: f.ph || '', list: listId, oninput: onInput, autocomplete: 'off', spellcheck: 'false' }); input.value = val == null ? '' : val;
    if (listId) out.push(el('datalist', { id: listId }, f.opts.filter(Boolean).map(o => el('option', { value: o }))));
  }
  out.push(el('label', { class: 'field ' + cls }, el('span', { class: 'lab' }, f.l), input, f.hint ? el('span', { class: 'hint', text: f.hint }) : null));
  return out;
}
function renderForm(resetAdv) {
  const t = T.TYPES[curType];
  const grid = $('#formGrid'); grid.innerHTML = '';
  const hasAdvVal = t.fields.some(f => f.adv && formData[f.k]);
  if (resetAdv) showAdv = hasAdvVal;
  grid.classList.toggle('show-adv', showAdv || hasAdvVal);
  let advCount = 0;
  for (const f of t.fields) {
    if (f.adv) advCount++;
    grid.append(...fieldNode(f, formData, 'dl-' + curType, () => { store.set('form', formData); updatePreview(); }));
  }
  if (advCount) grid.append(el('div', { class: 'adv-toggle' }, el('button', { class: 'btn ghost sm', onclick: () => { showAdv = !(showAdv || hasAdvVal); renderForm(false); } }, (showAdv || hasAdvVal ? '收起更多字段' : `更多字段（${advCount}）`))));
  const rl = $('#ruleList'); rl.innerHTML = ''; t.rules.forEach(r => rl.append(el('li', { text: r })));
}
function relevantData() { const t = T.TYPES[curType], d = {}; for (const f of t.fields) if (formData[f.k] !== undefined) d[f.k] = formData[f.k]; return d; }
const hasContent = d => Object.entries(d).some(([k, v]) => !['lead', 'style', 'sub', 'sys', 'numStyle'].includes(k) && v && v !== true);
function updatePreview() {
  const d = relevantData(), out = $('#citeOut');
  $('#markChip').textContent = (LANG_NAME[T.TYPES[curType].lang] || '') + ' · ' + T.TYPES[curType].label;
  if (!hasContent(d)) {
    out.className = 'cite empty'; out.textContent = '在上方输入框粘贴或描述文献，或在左侧直接填写，这里会实时生成引注。';
    lastOut = null; warnList($('#warnList'), []); $('#diffBox').hidden = true; return;
  }
  const r = T.formatCitation(curType, d, opts()); lastOut = r;
  out.className = 'cite';
  out.innerHTML = (S.noteStyle !== 'none' ? '<span class="mark">' + esc(markOf(1)) + '</span>' : '') + r.html;
  warnList($('#warnList'), r.warns);
  if (lastSource && lastSource.length > 12 && /[《》\[\]（）().,，。:：]/.test(lastSource)) { $('#diffBox').hidden = false; $('#diffOut').innerHTML = diffHTML(lastSource, r.plain); }
  else $('#diffBox').hidden = true;
}
$('#fillExample').onclick = () => { lastSource = ''; formData = Object.assign({}, T.TYPES[curType].example); store.set('form', formData); renderForm(true); updatePreview(); };
$('#clearForm').onclick = () => { lastSource = ''; editingLibId = null; updateSaveBtn(); formData = {}; store.set('form', formData); renderForm(true); updatePreview(); $('#qStatus').innerHTML = ''; };
$('#copyRich').onclick = () => lastOut ? copyRich(lastOut.html, lastOut.plain) : toast('还没有生成内容');
$('#copyPlain').onclick = () => lastOut ? copyPlain(lastOut.plain) : toast('还没有生成内容');
$('#saveLib').onclick = async () => {
  if (!lastOut) return toast('还没有生成内容');
  const e = editingLibId && lib.find(x => x.id === editingLibId);
  if (e) {
    e.type = curType; e.data = relevantData();
    if (e.src) { delete e.src; e.tags = tagsOf(e).filter(t => t !== TAG_CHECK); }   // 修改后视为已核对
    saveLib();
    if (D && e.files.length && S.autoRename !== false) await renameFiles([e]);
    toast('已更新文献库条目'); return;
  }
  const ne = addToLib(curType, relevantData());
  if (ne) { if (lastDoi) { ne.doi = lastDoi; saveLib(); } toast('已存入文献库'); }
};
function loadIntoForm(type, data, source, libId) {
  formData = Object.assign({}, data); lastSource = source || ''; lastDoi = '';
  editingLibId = libId || null; updateSaveBtn();
  setType(type, true); showPage('gen');
}

/* ---------- 自然语言 / 粘贴 → 字段 ---------- */
const Q_SAMPLES = [
  ['自然语言', '富勒写的法律的道德性，郑戈翻译，商务印书馆2005年出版'],
  ['期刊', '季卫东 法律程序的意义 中国社会科学 1993年第1期 91页'],
  ['知网格式', '季卫东.法律程序的意义——对中国法制建设的另一种思考[J].中国社会科学,1993,(01):83-103+206.'],
  ['Zotero', '泮伟江. 《法律的二值代码性与复杂性化约》. 环球法律评论 39, 期 4 (2017): 46～59.'],
  ['English', 'Charles A. Reich, The New Property, 73 Yale L.J. 733, 737-38 (1964).'],
  ['DOI', '10.2307/794645'],
];
Q_SAMPLES.forEach(([l, s]) => $('#qSamples').append(el('button', { class: 'chip-btn', onclick: () => { $('#qIn').value = s; runQuick(); } }, l)));
function cleanSource(raw) { return X.stripLead(X.stripNumber(raw.replace(/\s*\n\s*/g, ' ')).body).body; }
function showStatus(r, extra) {
  const box = $('#qStatus'); box.innerHTML = '';
  if (!r) return;
  const t = T.TYPES[r.type];
  const line = el('div', { class: 'status-line' },
    el('span', { class: 'badge ' + (r.via === 'AI 处理' ? 'ai' : r.conf === 'high' ? 'green' : 'orange') }, r.via === 'AI 处理' ? 'AI 处理' : r.conf === 'high' ? '已识别' : '推测'),
    el('span', {}, '识别为“' + t.label + '”'), el('span', { class: 'muted tiny' }, r.via || ''));
  box.append(line);
  const notes = (r.notes || []).concat(extra || []);
  if (notes.length) { const ul = el('ul', { class: 'list', style: 'margin:4px 0 0' }); warnList(ul, notes.map(m => ({ lv: 'warn', m }))); box.append(ul); }
}
async function runLookup(id) {
  const btn = $('#qGo'); spinOn(btn, '查询中');
  try {
    const r = id.kind === 'doi' ? await ON.byDOI(id.id) : await ON.byISBN(id.id);
    loadIntoForm(r.type, r.data, ''); lastDoi = r.doi || ''; showStatus(r);
  } catch (e) {
    $('#qStatus').innerHTML = '';
    $('#qStatus').append(el('div', { class: 'status-line' }, el('span', { class: 'badge red' }, id.kind === 'doi' ? 'DOI 查询失败' : 'ISBN 查询失败'), el('span', { class: 'small', text: e.message })));
  }
  spinOff(btn);
}
function runQuick() {
  const raw = $('#qIn').value.trim();
  if (!raw) { toast('请先输入内容'); return; }
  const id = ON.detectId(raw);
  if (id) { runLookup(id); return; }
  if (X.SHORT_CITE && X.SHORT_CITE.test(X.stripNumber(raw).body)) {   // 同上、同前注等只能结合前面的脚注处理
    $('#qStatus').innerHTML = '';
    $('#qStatus').append(el('div', { class: 'status-line' }, el('span', { class: 'badge orange' }, '再次引用'),
      el('span', { class: 'small' }, '“同上”“同前注”等略写要结合前面的脚注才能处理，请把整段脚注粘贴到“批量引注”。'),
      el('button', { class: 'btn ghost sm', onclick: () => { $('#btIn').value = raw; setBatchMode('paste'); showPage('batch'); } }, '去批量引注')));
    return;
  }
  const multi = X.parseStructured(raw);
  if (multi && multi.length > 1) { $('#btIn').value = raw; setBatchMode('paste'); showPage('batch'); runBatch(); return; }
  const mx = X.singleMixed(raw);
  if (mx && mx.many) { $('#btIn').value = raw.replace(/\s*\n\s*/g, ' '); setBatchMode('paste'); showPage('batch'); runBatch(); toast('这段文字含多个文献，已转到批量引注'); return; }
  const r = X.parseLoose(mx ? mx.src : raw);
  if (mx && r) { r.data = Object.assign({}, r.data, mx.intro ? { intro: mx.intro } : {}, mx.note ? { note: [r.data.note, mx.note].filter(Boolean).join('') } : {}); r.notes = (r.notes || []).concat(`说明文字已原样保留在“${[mx.intro ? '前置说明' : '', mx.note ? '补充说明' : ''].filter(Boolean).join('”“')}”中`); }
  if (!r || !T.TYPES[r.type]) {
    $('#qStatus').innerHTML = '';
    $('#qStatus').append(el('div', { class: 'status-line' }, el('span', { class: 'badge red' }, '未能识别'),
      el('span', { class: 'small' }, '可以试试 AI 处理，或在下方手动选择类型填写。'),
      aiReady() ? el('button', { class: 'btn ghost sm', onclick: runQuickAI }, '用 AI 处理') : el('button', { class: 'btn ghost sm', onclick: () => openSettings('ai') }, '连接 AI')));
    return;
  }
  loadIntoForm(r.type, r.data, cleanSource(raw)); showStatus(r);
}
async function runQuickAI() {
  const raw = $('#qIn').value.trim();
  if (!raw) { toast('请先输入内容'); return; }
  if (!aiReady()) { toast('请先连接 AI 服务'); openSettings('ai'); return; }
  const btn = $('#qAI'); spinOn(btn, '处理中');
  try {
    const mx = X.singleMixed(raw), toBatch = () => { spinOff(btn); $('#btIn').value = raw.replace(/\s*\n\s*/g, ' '); setBatchMode('paste'); showPage('batch'); toast('这段文字含多个文献，已转到批量引注'); runBatch(true); };
    if (mx && mx.many) { toBatch(); return; }
    // 由 AI 拆解；不是自然语言描述的，检查有没有丢内容
    let known = null; try { known = X.parseAny(raw); } catch (e) { /* 忽略 */ }
    const check = !!mx || !!(known && known.conf !== 'low');
    let r = await aiDo(raw, check), intro = '', note = '';
    if (check && (r.lost || r.kept) && (mx || X.looksMixed(raw))) {   // 丢了内容：先由 AI 切分说明与引注，再拆解
      const segs = await AI.segment(aiCfg(), raw.replace(/\s*\n\s*/g, ' ')).catch(() => null), cites = (segs || []).filter(g => g.kind === 'cite');
      if (cites.length > 1) { toBatch(); return; }
      const k = segs && segs.length > 1 ? segs.findIndex(g => g.kind === 'cite') : -1, m = k >= 0 ? { src: segs[k].src, intro: segs.slice(0, k).map(g => g.text).join('') + segs[k].pre, note: segs.slice(k + 1).map(g => g.text).join('') } : mx;
      if (m) { r = await aiDo(m.src); ({ intro, note } = m); }
    }
    if (r.added.length) r.notes = ['AI 补充，原文没有：' + r.added.map(a => a.label + '“' + a.v + '”').join('、') + '，请核对'].concat(r.notes || []);
    if (intro) r.data.intro = intro;
    if (note) r.data.note = [r.data.note, note].filter(Boolean).join('');
    if (r.data.intro || r.data.note) r.notes = (r.notes || []).concat('说明文字已原样保留');
    loadIntoForm(r.type, r.data, cleanSource(raw)); showStatus(r, ['AI 处理结果请核对，尤其是未在原文中出现的信息']);
  } catch (e) {
    $('#qStatus').innerHTML = ''; $('#qStatus').append(el('div', { class: 'status-line' }, el('span', { class: 'badge red' }, 'AI 出错'), el('span', { class: 'small', text: e.message })));
  }
  spinOff(btn);
}
$('#qGo').onclick = runQuick;
$('#qAI').onclick = runQuickAI;
$('#qIn').addEventListener('keydown', e => { if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') runQuick(); });
$('#qIn').addEventListener('input', e => { e.target.style.height = 'auto'; e.target.style.height = Math.min(260, e.target.scrollHeight) + 'px'; });

/* =================== 批量页 =================== */
let batchMode = store.get('batchMode', 'paste') === 'doc' ? 'doc' : 'paste';   // 导入文献文件不作为默认页面
let pasteItems = [];   // 粘贴脚注的结果
let fileItems = [];    // 导入文件的结果
let docMs = null, docItems = [];   // 书稿：读取结果与检查结果
const docUse = new Set();          // 书稿中确认采用修改的注号
function setBatchMode(m) {
  if (!['files', 'paste', 'doc'].includes(m)) m = 'paste';
  batchMode = m; if (m !== 'files') store.set('batchMode', m);
  $$('#batchSeg button').forEach(b => b.setAttribute('aria-selected', String(b.dataset.mode === m)));
  $('#btFiles').setAttribute('aria-pressed', String(m === 'files'));
  $('#bt-files').hidden = m !== 'files'; $('#bt-paste').hidden = m !== 'paste'; $('#bt-doc').hidden = m !== 'doc';
  renderResults();
}
const noteMode = () => batchMode === 'paste' || batchMode === 'doc';
const noteOver = { paste: new Map(), doc: new Map() };   // 原文 → 采用的联网查找结果
const noteHint = new Map();                              // 原文 → 联网查找的结果（null 表示没找到）
let onlyIssues = false;
const forceUse = new Set();   // 采用联网结果后应勾选的注号
const noteItems = () => (batchMode === 'doc' ? docItems : pasteItems);
$$('#batchSeg button').forEach(b => b.onclick = () => setBatchMode(b.dataset.mode));
$('#btFiles').onclick = () => setBatchMode(batchMode === 'files' ? 'paste' : 'files');
// 粘贴脚注时拖入文件：转到导入文献文件
$('#bt-paste').addEventListener('desktop-drop', async ev => { setBatchMode('files'); addFiles(await Promise.all((ev.detail.paths || []).map(p => D.readAsFile(p)))); });

const BT_SAMPLE = `[1] 参见[德]鲁道夫·冯·耶林著：《为权利而斗争》，刘权译，北京：法律出版社，2019年版，第3页。
[2] 同上，第5页。
[3] 季卫东.法律程序的意义——对中国法制建设的另一种思考[J].中国社会科学,1993,(01):83-103+206.
[4] 《中华人民共和国行政诉讼法》第十二条、第十三条；《最高人民法院关于适用《中华人民共和国行政诉讼法》的解释》(法释[2018]1号)，第一百条。
[5] 苏嘉鸿诉中国证监会行政处罚案，北京市高级人民法院(2018)京行终445号行政判决书
[6] Charles A. Reich, The New Property, 73 Yale L.J. 733, 737-38 (1964).
[7] [德]鲁道夫·冯·耶林：《为权利而斗争》，刘权译，法律出版社2019年版，第10页。
[8] 何海波：《判决书上网》，载《法制日报》2000年5月21日，第02版。
[9] 法国最高行政法院网站，https://conseil-etat.fr/zh，最后访问日期：2024年10月8日`;
async function pool(items, n, fn) { let i = 0; await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) { const k = i++; await fn(items[k], k); } })); }
const batchOpts = () => Object.assign(opts(), { mode: S.btMode, recite: !!S.btRecite, keepNum: !!S.btKeepNum, start: +S.btStart || 1 });
let pasteText = '';                                       // 当前结果对应的脚注原文
const resSel = { paste: new Set(), doc: new Set(), files: new Set() };   // 选中的结果（脚注为序号，文件为 id）
const aiBusy = new Set();                                 // 正在由 AI 处理的条目
const docText = () => docMs.notes.map((n, i) => (n.text ? `[${i + 1}] ${n.text}` : '')).filter(Boolean).join('\n');
/** 按规则处理一遍，并套用已采用的修改（手动编辑、AI、联网结果） */
function noteRun(mode) {
  const o = mode === 'doc' ? Object.assign(batchOpts(), { keepNum: true, start: 1 }) : batchOpts();
  return X.processBatch(mode === 'doc' ? docText() : pasteText, Object.assign(o, { overrides: new Map(noteOver[mode]) }));
}
/** 套用修改后刷新结果；keep 为真时保留书稿中已勾选的“采用” */
function applyNotes(mode, keep) {
  if (mode === 'doc' && !docMs) return;
  const items = noteRun(mode);
  if (mode === 'paste') pasteItems = items;
  else {
    const old = keep ? new Set(docUse) : null;
    docItems = items; docUse.clear();
    items.forEach(it => { const n = docMs.notes[it.n - 1]; if (it.changed && n && (forceUse.has(it.n) || (old ? old.has(it.n) : !n.field && !hasAdded(it)))) docUse.add(it.n); });
    forceUse.clear(); renderDocInfo();
  }
  renderResults();
}
const hasAdded = it => it.parts.some(p => p.over && (p.over.added || []).length);
const SHORT_NOTE = /^(?:参见|又见|另见|见)?\s*(同上|同前|前引|前注|上引|Ibid|Id\.|supra|op\. cit)/i;
/** 可能是文献引注（而不是说明文字） */
const maybeCite = raw => CD.looksCited(raw) || (X.citeEvidence(raw) >= 1 && !X.isProse(raw) && !X.SHORT_CITE.test(raw));
/** 识别结果中原文没有的内容（由 AI 或联网补充，须核对） */
function addedFields(type, data, raw) {
  const norm = x => String(x || '').normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{S}]/gu, '');
  const nums = x => (String(x || '').normalize('NFKC').match(/\d+/g) || []).map(Number);
  const hay = norm(raw), hn = new Set(nums(raw)), out = [];
  for (const f of T.TYPES[type].fields) {
    if (['select', 'check'].includes(f.kind) || ['lead', 'transfer', 'transferSep', 'intro', 'note'].includes(f.k) || !data[f.k]) continue;
    const v = String(data[f.k]);
    const bits = /author|translator|editor|proof|judge/.test(f.k) ? v.split(/[、,，;；&]|\band\b/).map(x => x.replace(/^\s*[〔\[［(（].{1,6}?[〕\]］)）]/, '').replace(/等$/, '')) : [v];
    const ok = b => { const n = norm(b), ns = nums(b); if (/^\d+$/.test(n)) return ns.every(k => hn.has(k)); if (!n || hay.includes(n)) return true; return ns.length > 0 && !/[\p{L}]/u.test(String(b).replace(/[年月日卷期号第页至到and]/g, '')) && ns.every(k => hn.has(k)); };
    if (!bits.every(ok)) out.push({ k: f.k, label: f.l.replace(/（.*/, ''), v });
  }
  return out;
}
/* “AI 处理”：每条都由 AI 拆解，规则负责参考、回填和控制——
 *   参考：规则的初步识别随原文一起交给 AI；
 *   回填：规则已识别、AI 漏掉的字段补回；
 *   控制：AI 改写成原文没有的内容、而规则从原文识别出的，按规则改回；AI 丢掉原文内容的，重做一次，仍丢失则保留规则的结果。
 * “AI 补全”：以规则拆解的结果为准，AI 只补缺少的字段。两者最后都联网查找仍缺少的信息。 */
const aiMark = (x, raw) => Object.assign(x, { ai: true, via: 'AI 处理', conf: 'high', added: addedFields(x.type, x.data, raw) });
const online = async x => (S.onlineCheck !== false && x.data.title && ON.needsCheck(x) ? ON.verify(x) : x);
const asCite = x => U.toPlain(T.formatCitation(x.type, Object.assign({}, x.data, { lead: '', intro: '', note: '' }), opts()).text).replace(/[。.]+$/, '');
/** 规则可靠识别的结果；不可靠时为 null */
function ruleOf(raw) { let x = null; try { x = X.parseAny(raw); } catch (e) { /* 忽略 */ } return x && x.conf !== 'low' && T.TYPES[x.type] && X.saneCite(x, raw) ? x : null; }
const hintOf = (raw, rule) => { if (rule) { const d = Object.assign({}, rule.data); delete d.transfer; return { type: rule.type, data: d }; } try { return X.parseLoose(raw); } catch (e) { return null; } };
/** AI 拆解一条引注；“转引自”的两个文献分别拆解 */
async function aiSplit(raw, rule, remark) {
  const sf = X.splitFrom(raw), head = sf ? sf.head : raw, x = await AI.parseText(aiCfg(), head, hintOf(head, rule), remark);
  if (sf) {
    const r2 = ruleOf(sf.tail), y = await AI.parseText(aiCfg(), sf.tail, hintOf(sf.tail, r2));
    if (r2) controlAI(y, r2, sf.tail);
    const l = X.lostIn(sf.tail, y.type, y.data);
    x.data.transfer = l.cover < 0.65 || l.nums.length || l.frags.length ? X.fromText(sf.tail) : asCite(y);
  }
  const lead = X.stripLead(X.stripNumber(raw).body).lead;
  if (lead && !x.data.lead && !x.data.intro) x.data.lead = lead;
  return rule ? controlAI(x, rule, raw) : x;
}
/** 用规则的结果控制 AI 的结果：改写的按原文改回，漏掉的补回 */
function controlAI(x, rule, raw) {
  const sure = new Set(addedFields(rule.type, rule.data, raw).map(a => a.k)), back = [];
  for (const a of addedFields(x.type, x.data, raw)) if (rule.data[a.k] && !sure.has(a.k)) { x.data[a.k] = rule.data[a.k]; back.push(`${a.label}“${a.v}”`); }
  for (const f of T.TYPES[x.type].fields) if ((x.type === rule.type || ['page', 'pin', 'lead', 'note', 'translators', 'transfer', 'authors', 'title', 'year', 'publisher'].includes(f.k)) && !x.data[f.k] && rule.data[f.k] && f.kind !== 'check' && !(f.k === 'lead' && x.data.intro)) x.data[f.k] = rule.data[f.k];
  const nt = [];
  if (back.length) nt.push('AI 写的' + back.join('、') + '与原文不符，已按原文改回');
  if (x.type !== rule.type) nt.push(`AI 判断为“${T.TYPES[x.type].label}”，规则判断为“${T.TYPES[rule.type].label}”，请核对文献类型`);
  x.notes = nt.concat(x.notes || []);
  return x;
}
/** 丢内容的检查：中文看整段文字与数字，外文看单词与数字；语种弄错的也算 */
function lossOf(raw, type, data) {
  const l = X.lostIn(raw, type, data), cjk = U.hasCJK(X.bareText(raw)), zh = T.TYPES[type].lang === 'zh';
  if (!cjk) { const k = X.lostLatin(raw, type, data); if (k.words.length >= 2) l.frags = l.frags.concat(k.words.slice(0, 8).join(' ')); l.nums = [...new Set(l.nums.concat(k.nums))]; if (zh) l.frags = l.frags.concat('（这是外文文献，应选外文的类型）'); }
  return l;
}
/** AI 处理一条引注。check 为假时不检查有没有丢内容（自然语言描述） */
async function aiDo(raw, check = true) {
  const rule = ruleOf(raw), bad = k => k.cover < 0.65 || k.nums.length || k.frags.length, lostNow = k => k.cover < 0.65 || k.frags.length > 0;
  let x = await aiSplit(raw, rule);
  if (check) {
    let l = lossOf(raw, x.type, x.data);
    const rl = rule && lossOf(raw, rule.type, rule.data);   // 规则的结果也没有写进去的，不算 AI 遗漏（如“[M]”后的地点、待核字样）
    const extra = k => ({ cover: k.cover, nums: k.nums.filter(n => !rl || !rl.nums.includes(n)), frags: k.frags.filter(f => !rl || !rl.frags.includes(f)) });
    l = extra(l);
    if (bad(l)) {
      const y = await aiSplit(raw, rule, '上一次拆解时' + (l.nums.length || l.frags.length ? `，原文中的“${l.frags.concat(l.nums).join('”“')}”没有写入任何字段` : '，原文中的不少文字没有写入任何字段') + '。请重新拆解，不要遗漏；确实不属于任何字段的，在 notes 里说明').catch(() => null), m = y && extra(lossOf(raw, y.type, y.data));
      if (m && (m.cover > l.cover + 0.01 || (m.cover > l.cover - 0.03 && m.nums.length + m.frags.length < l.nums.length + l.frags.length))) { x = y; l = m; }
    }
    x.lost = lostNow(l);
    if (rule && x.lost && !lostNow(extra(rl))) return Object.assign({}, rule, { data: Object.assign({}, rule.data), kept: true, lost: false, added: [], notes: ['AI 的结果丢掉了原文中的部分内容，已保留规则处理的结果'].concat(rule.notes || []) });
    const nt = x.lost ? ['原文中的部分文字没有包含在结果里，请核对' + (l.frags.length ? '：' + l.frags.join('；') : '')] : l.nums.length ? [`原文中的“${l.nums.join('、')}”没有写入结果，请核对`] : [];
    x.notes = nt.concat(x.notes || []);
  }
  const lost = x.lost;
  return Object.assign(aiMark(await online(x), raw), { lost });
}
/** AI 补全：保留规则已拆解的字段，只补缺少的 */
async function aiFill(raw, rule) {
  const sf = X.splitFrom(raw), y = await AI.parseText(aiCfg(), sf ? sf.head : raw, rule), x = { type: rule.type, data: Object.assign({}, rule.data), notes: (y.notes || []).slice() };
  for (const f of T.TYPES[rule.type].fields) if (f.kind !== 'check' && !['intro', 'note', 'lead', 'transfer', 'transferSep'].includes(f.k) && !x.data[f.k] && y.data[f.k]) x.data[f.k] = y.data[f.k];
  if (y.type !== rule.type) x.notes.unshift(`AI 判断的类型是“${T.TYPES[y.type].label}”，与规则不同；如规则拆解有误，请改用“AI 处理”`);
  return aiMark(await online(x), raw);
}
/** 用 AI 处理脚注的一部分；fill 为真时只补全。含说明文字的由 AI 切分，说明原样保留，不会丢掉原文 */
async function aiNotePart(p, mode, fill) {
  if (fill && p.via === 'parse' && !p.root) return aiFill(p.raw, { type: p.type, data: p.data });
  const KEEP = '这条含有说明文字，AI 没能完整保留原文，已保持不变';
  // 逐段由 AI 拆解引注；丢了内容的一段不采用，保持原来的结果
  const bySegs = async segs => {
    const cites = segs.filter(x => x.kind === 'cite');
    for (const g of cites) if (!(noteOver[mode].get(g.src) || {}).manual) { try { const x = await aiDo(g.src); if (!x.kept && !x.lost) noteOver[mode].set(g.src, x); } catch (e) { /* 这一段保持原来的结果 */ } }
    return { segs, ai: true, added: cites.flatMap(g => (noteOver[mode].get(g.src) || {}).added || []) };
  };
  // AI 切分说明与引注；AI 没切开、规则能切开的，按规则切
  const split = async () => {
    const own = X.segmentNote(p.raw), got = await AI.segment(aiCfg(), p.raw).catch(() => null);
    const segs = got && !(own && got.some(g => g.kind === 'cite' && X.segmentNote(g.src))) ? got : own;
    return segs && (segs.length > 1 || segs[0].pre) ? segs : null;
  };
  const mixed = p.root || (X.looksMixed(p.raw) && !/[\[［](?:J|M|N|D|C|R|EB|Z|S|P)(?:\/OL)?[\]］]/.test(p.raw));
  let tried = false;
  if (p.root || (p.via === 'fix' && mixed)) { tried = true; const segs = await split(); if (segs) return bySegs(segs); if (p.root) throw new Error(KEEP); }
  const x = await aiDo(p.raw);
  if ((x.lost || x.kept) && mixed && !tried) { const segs = await split(); if (segs) return bySegs(segs); }
  if (x.lost) throw new Error(mixed ? KEEP : 'AI 的结果丢掉了原文中的部分内容，已保持不变');
  if (x.kept) throw new Error('AI 的结果丢掉了原文中的部分内容，已保留规则处理的结果');
  return x;
}
/** 把若干部分交给 AI，逐条套用结果 */
async function aiNotes(mode, parts, btn, fill) {
  if (!aiReady()) { toast('请先连接 AI 服务'); openSettings('ai'); return; }
  const todo = new Map(); parts.forEach(p => { if (p.raw && p.okey && p.via !== 'text' && !aiBusy.has(p.okey)) todo.set(p.okey, p); });
  if (!todo.size) { toast(parts.length ? 'AI 正在处理这些条目' : '没有需要 AI 处理的条目'); return; }
  if (!(await confirmMany(todo.size, '条引注'))) return;
  const list = [...todo.values()]; let done = 0, fail = 0, msg = '', extra = 0;
  list.forEach(p => aiBusy.add(p.okey));
  if (btn) spinOn(btn, 'AI 处理中');
  renderResults();
  $('#resStat').textContent = `AI 处理 0/${list.length}`;
  toast(`AI 开始处理 ${list.length} 条`);
  await pool(list, 3, async p => {
    const before = noteOver[mode].get(p.okey);
    try {
      let x;
      x = await aiNotePart(p, mode, fill);
      if (noteOver[mode].get(p.okey) === before) { noteOver[mode].set(p.okey, x); if (x.added.length) extra++; }   // 处理期间用户已手动编辑的，保留用户的修改
    } catch (e) { fail++; msg = msg || e.message; }
    aiBusy.delete(p.okey); done++;
    if (batchMode === mode) $('#resStat').textContent = `AI 处理 ${done}/${list.length}`;
  });
  if (btn) spinOff(btn);
  // 书稿：AI 没有添加原文以外内容的，自动勾选采用；添加了内容的须人工核对后再勾选
  if (mode === 'doc') docItems.forEach(it => { const ps = it.parts.map(p => (todo.has(p.rootKey) ? { okey: p.rootKey } : p)).filter(p => todo.has(p.okey) && noteOver.doc.has(p.okey)); if (!ps.length) return; if (ps.some(p => { const x = noteOver.doc.get(p.okey); return (x.added || []).length; })) docUse.delete(it.n); else forceUse.add(it.n); });
  applyNotes(mode, true);
  toast(fail ? `${list.length - fail} 条完成，${fail} 条失败：${msg}` : `AI 已处理 ${list.length} 条` + (extra ? `，其中 ${extra} 条补充了原文没有的信息，请核对` : ''), fail ? 7000 : 3500);
}
/** 规则从一条混合脚注中分出的引注：整条交给 AI 重新切分（其中有手动修改的，只处理这一段） */
const asRoots = parts => {
  const fixed = new Set(parts.filter(p => p.over && p.over.manual).map(p => p.rootKey)), all = (batchMode === 'doc' ? docItems : pasteItems).flatMap(it => it.parts);
  all.forEach(p => { if (p.rootKey && p.over && p.over.manual) fixed.add(p.rootKey); });
  return parts.map(p => (p.rootKey && !fixed.has(p.rootKey) ? { raw: p.rootKey, okey: p.rootKey, via: 'fix', root: true } : p));
};
/** “AI 处理”：全部引注交给 AI（说明文字、同上、手动改过的、已由 AI 处理的除外） */
async function aiAll(mode, btn) {
  const parts = (mode === 'doc' ? docItems : pasteItems).flatMap(it => it.parts), cites = parts.filter(p => p.raw && p.okey && !p.short && p.via !== 'text' && !p.manual && !(p.over && p.over.manual) && !SHORT_NOTE.test(p.raw) && (p.via === 'parse' || maybeCite(p.raw)));
  const todo = cites.filter(p => !(p.over && p.over.ai) && !(p.rootOver && p.rootOver.ai));
  if (!todo.length) { toast(cites.length ? '这些引注都已由 AI 处理；想重做某一条，请点它的“AI 重试”' : '没有可以交给 AI 的引注'); return; }
  await aiNotes(mode, asRoots(todo), btn);
}
async function runBatch(ai) {
  pasteText = $('#btIn').value; resSel.paste.clear();
  applyNotes('paste');
  if (ai === true) { if (pasteItems.length) await aiAll('paste', $('#btAI')); else toast('请先粘贴脚注'); }
  else await autoAI('paste', $('#btGo'));
}
/** 设置中开启“规则无法识别的脚注交给 AI”时 */
async function autoAI(mode, btn) {
  if (!(S.btAI && S.btMode === 'smart' && aiReady())) return;
  const parts = (mode === 'doc' ? docItems : pasteItems).flatMap(it => it.parts.filter(p => p.via === 'fix' && !p.over && p.raw && !SHORT_NOTE.test(p.raw)));
  if (parts.length) await aiNotes(mode, parts, btn);
}

/* ---------- 检查书稿（.docx 脚注） ---------- */
async function runDoc(keepUse) {
  if (!docMs) return;
  applyNotes('doc', keepUse === true);
  if (keepUse !== true) await autoAI('doc', $('#docRerun'));
}
async function loadManuscript(file) {
  if (!file) return;
  const info = $('#docInfo'); info.hidden = false; info.textContent = '正在读取 ' + file.name + '…';
  noteOver.doc.clear(); noteHint.clear(); forceUse.clear(); resSel.doc.clear();
  try { docMs = await F.readManuscript(file); }
  catch (e) { docMs = null; docItems = []; docUse.clear(); info.innerHTML = ''; info.append(el('span', { class: 'badge red' }, '无法读取'), ' ', e.message); renderResults(); return; }
  await runDoc();
}
function renderDocInfo() {
  const info = $('#docInfo'); info.innerHTML = ''; info.hidden = !docMs;
  if (!docMs) return;
  const changed = docItems.filter(it => it.changed).length, fields = docMs.notes.filter(n => n.field).length;
  const bad = docItems.filter(it => CD.noteIssues(it).some(x => x.lv === 'error')).length;
  info.append(el('div', { class: 'doc-name' }, icon('doc'), el('strong', { text: docMs.name })),
    el('div', { class: 'muted small' }, `${docMs.notes.length} 条${docMs.kind === 'end' ? '尾注' : '脚注'} · 建议修改 ${changed} 条 · 已勾选采用 ${docUse.size} 条`,
      bad ? el('span', { class: 'bad-count' }, ` · ${bad} 条缺少信息或无法识别`) : null,
      fields ? ` · ${fields} 条含 Zotero/EndNote 域代码（默认不改，勾选后变为普通文字）` : ''),
    el('div', { class: 'btns' },
      bad ? el('button', { class: 'btn sm tinted', id: 'docLookup', onclick: () => lookupAll() }, '联网查找缺失信息') : null,
      el('button', { class: 'btn sm ai', id: 'docAI', title: '把全部引注交给 AI 处理，缺少的信息再联网查找', onclick: ev => aiAll('doc', ev.currentTarget) }, icon('spark'), 'AI 处理'),
      el('button', { class: 'btn sm', onclick: () => { docItems.forEach(it => it.changed && docUse.add(it.n)); renderDocInfo(); renderResults(); } }, '全部采用'),
      el('button', { class: 'btn sm ghost', onclick: () => { docUse.clear(); renderDocInfo(); renderResults(); } }, '全部不采用'),
      el('button', { class: 'btn sm ghost', id: 'docRerun', onclick: () => runDoc(true) }, '重新检查'),
      el('span', { class: 'muted tiny' }, '处理方式、再次引用略写等选项在设置中调整')));
}
function exportManuscript() {
  if (!docMs || !docUse.size) { toast('没有勾选要采用的修改'); return; }
  const changes = new Map();
  docItems.forEach(it => { if (docUse.has(it.n)) { const n = docMs.notes[it.n - 1]; if (n) changes.set(n.id, it.text); } });
  try {
    const xml = CD.rewriteNotes(docMs.xml, changes, docMs.kind);
    const out = E.zipReplace(docMs.buf, { [CD.KIND[docMs.kind].part]: xml });
    download(docMs.name.replace(/\.docx$/i, '') + '（引注已校对）.docx', out, DOCX_MIME);
  } catch (e) { toast('导出失败：' + e.message); }
}
const docDrop = $('#docDrop');
docDrop.onclick = async () => {
  if (D && D.pickFilesAsFiles) { const fs = (await D.pickFilesAsFiles()).filter(f => /\.docx$/i.test(f.name)); if (fs.length) loadManuscript(fs[0]); else toast('请选择 .docx 文件'); }
  else $('#docIn').click();
};
docDrop.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); docDrop.click(); } };
docDrop.addEventListener('desktop-drop', async ev => { const p = (ev.detail.paths || []).find(x => /\.docx$/i.test(x)); if (p) loadManuscript(await D.readAsFile(p)); else toast('请拖入 .docx 文件'); });
$('#docIn').onchange = e => { loadManuscript(e.target.files[0]); e.target.value = ''; };
['dragenter', 'dragover'].forEach(ev => docDrop.addEventListener(ev, e => { e.preventDefault(); docDrop.classList.add('over'); }));
['dragleave', 'drop'].forEach(ev => docDrop.addEventListener(ev, e => { e.preventDefault(); docDrop.classList.remove('over'); }));
if (!D) {
  const zone = () => [...document.querySelectorAll('[data-drop-fallback]')].find(x => x.offsetParent !== null);
  document.addEventListener('dragover', e => { if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) e.preventDefault(); });
  document.addEventListener('drop', e => {
    if (e.defaultPrevented || !e.dataTransfer || !e.dataTransfer.files.length) return;
    e.preventDefault();
    const z = zone(), fs = [...e.dataTransfer.files];
    if (z && z.id === 'docDrop') loadManuscript(fs.find(f => /\.docx$/i.test(f.name)) || fs[0]);
    else if (z && z.id === 'drop') addFiles(fs);
    else if (z && z.id === 'bt-paste') { setBatchMode('files'); addFiles(fs); }
  });
}
docDrop.addEventListener('drop', e => loadManuscript([...e.dataTransfer.files].find(f => /\.docx$/i.test(f.name)) || e.dataTransfer.files[0]));
$('#btGo').onclick = () => runBatch();
$('#btAI').onclick = () => runBatch(true);
$('#btSample').onclick = () => { $('#btIn').value = BT_SAMPLE; runBatch(); };
$('#btClear').onclick = () => { $('#btIn').value = ''; pasteItems = []; noteOver.paste.clear(); resSel.paste.clear(); renderResults(); };
$('#btIn').addEventListener('keydown', e => { if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') runBatch(); });

/* ---------- 导入文件 ---------- */
const drop = $('#drop');
drop.onclick = async () => { if (D && D.pickFilesAsFiles) addFiles(await D.pickFilesAsFiles()); else $('#fileIn').click(); };
drop.addEventListener('desktop-drop', async ev => addFiles(await Promise.all((ev.detail.paths || []).map(p => D.readAsFile(p)))));
drop.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); drop.click(); } };
$('#fileIn').onchange = e => { addFiles([...e.target.files]); e.target.value = ''; };
['dragenter', 'dragover'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('over'); }));
['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('over'); }));
drop.addEventListener('drop', e => addFiles([...e.dataTransfer.files]));
let fileSeq = 0;
async function addFiles(files) {
  if (!files.length) return;
  const useAI = S.fAI && aiReady();
  if (S.fAI && !aiReady()) toast('AI 服务未连接，先用规则识别');
  const items = files.map(f => ({ id: ++fileSeq, file: f, name: f.name, status: 'reading' }));
  fileItems.push(...items); renderResults();
  await pool(items, 2, async it => {
    try {
      it.doc = await F.readFile(it.file, { onOcr: () => { it.status = 'ocr'; renderResults(); } });
      if (it.doc.structured && it.doc.structured.length > 1) {   // 一个题录文件里有多条记录
        const extra = it.doc.structured.slice(1).map((r, i) => ({ id: ++fileSeq, name: it.name + ' #' + (i + 2), status: 'ok', parsed: r }));
        fileItems.splice(fileItems.indexOf(it) + 1, 0, ...extra);
        it.name += ' #1';
      }
      it.parsed = X.metaFromDoc(it.doc);
      if (!it.parsed && S.onlineCheck !== false) {   // 识别不出标题，但文中有 DOI
        const doi = (String(it.doc.text || '').slice(0, 5000).match(/\b10\.\d{4,9}\/[^\s"<>，。；]+/) || [''])[0].replace(/[.,;)\]]+$/, '');
        if (doi) { it.status = 'check'; renderResults(); try { it.parsed = await ON.byDOI(doi); } catch (e) { it.parsed = null; } }
      }
      if (!it.parsed && !(useAI && it.doc.kind !== 'records')) throw new Error('未能识别出文献信息，可点“编辑”手动填写，或用 AI 识别');
      it.status = 'ok';
      if (it.parsed && S.onlineCheck !== false && ON.needsCheck(it.parsed)) { it.status = 'check'; renderResults(); it.parsed = await ON.verify(it.parsed); it.status = 'ok'; }
      if (useAI && it.doc.kind !== 'records') { it.status = 'ai'; renderResults(); await aiFile(it); }
    } catch (e) { it.status = 'error'; it.err = e.message; }
    renderResults();
  });
}
async function aiFile(it) {
  it.status = 'ai'; renderResults();
  try {
    it.parsed = await AI.parseDoc(aiCfg(), it.doc, it.parsed); it.aiErr = ''; it.confirmed = false;
    const nt = x => String(x || '').normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{S}]/gu, '');
    const hay = nt(it.doc.text || '') + nt(it.name);
    it.parsed.unsure = ['title', 'authors', 'journal', 'year', 'issue', 'volume', 'publisher', 'school'].filter(k => it.parsed.data[k]).filter(k => {
      const v = k === 'authors' ? String(it.parsed.data[k]).split(/[、,，;；&]/)[0] : it.parsed.data[k];
      return !hay.includes(nt(v));
    }).map(k => ({ k, why: 'AI 给出，但文件中没有找到这一内容，可能是 AI 推测' }));
  }
  catch (e) { it.aiErr = e.message; }
  it.status = it.parsed ? 'ok' : 'error';
  if (!it.parsed) it.err = it.aiErr || '未能识别';
}

/* ---------- 置信度较低的字段：显著提示，并须在对话框中确认 ---------- */
const FIELD_LABEL = { title: '标题', authors: '作者', journal: '期刊', year: '年份', issue: '期号', volume: '卷', school: '学校', degree: '学位层级', publisher: '出版社' };
const unsureOf = it => (it.parsed && !it.confirmed ? (it.parsed.unsure || []).filter(u => it.parsed.data[u.k]) : []);
/** 对话框：列出待确认的字段及原因；“确认无误”在 3 秒后才可点击 */
function confirmUnsure(items, action) {
  return new Promise(resolve => {
    const bg = el('div', { class: 'cf-bg', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'cfTitle' });
    const close = ok => { document.removeEventListener('keydown', onKey); clearInterval(timer); bg.remove(); resolve(ok); };
    const onKey = e => { if (e.key === 'Escape') close(false); };
    let left = 3, timer;
    const okBtn = el('button', { class: 'btn filled', disabled: true, onclick: () => { items.forEach(it => { it.confirmed = true; }); close(true); renderResults(); } }, `确认无误（${left}）`);
    const list = el('div', { class: 'cf-list' }, items.map(it => {
      const r = T.formatCitation(it.parsed.type, it.parsed.data, opts());
      return el('div', { class: 'cf-item' },
        el('div', { class: 'cf-file' }, icon('doc'), it.name || ''),
        el('div', { class: 'cf-cite', html: r.html }),
        el('ul', {}, unsureOf(it).map(u => el('li', {}, el('strong', {}, `${FIELD_LABEL[u.k] || u.k}：${it.parsed.data[u.k]}`), el('span', { class: 'muted' }, ' — ' + u.why)))),
        items.length === 1 ? el('button', { class: 'btn ghost sm', onclick: () => { close(false); if (it.name) editFile(it); else loadIntoForm(it.parsed.type, it.parsed.data); } }, '去修改') : null);
    }));
    bg.append(el('div', { class: 'cf' },
      el('h3', { id: 'cfTitle' }, '请先确认这些信息'),
      el('p', { class: 'muted small' }, `下面标出的字段无法从文件中可靠印证，可能识别错误。请对照原文核对后再${action}，错误的期刊、年份、作者会直接进入引注。`),
      list,
      el('div', { class: 'btns' }, el('button', { class: 'btn', onclick: () => close(false) }, '返回核对'), okBtn)));
    document.body.append(bg);
    document.addEventListener('keydown', onKey);
    timer = setInterval(() => { left--; if (left > 0) okBtn.textContent = `确认无误（${left}）`; else { clearInterval(timer); okBtn.disabled = false; okBtn.textContent = `确认无误，继续${action}`; okBtn.focus(); } }, 1000);
  });
}
/** 使用识别结果前：有未确认的字段就先弹出确认对话框 */
async function ensureConfirmed(list, action) {
  const pending = list.filter(it => unsureOf(it).length);
  return pending.length ? confirmUnsure(pending, action) : true;
}

/* ---------- 编辑弹窗：按字段填写，或直接改文字 ---------- */
/**
 * parts：[{ raw, type, data, text }]；text 为 null 时按字段，否则为改写的文字（斜体写作 *文字*）
 * 返回改动过的部分 [{ i, type, data } | { i, text } | { i, reset: true }]，取消时返回 null
 */
function citeEditor({ title, parts, allowText, canReset, ai }) {
  return new Promise(resolve => {
    const st = parts.map(p => Object.assign({}, p, { data: Object.assign({}, p.data), dirty: !!p.dirty, notes: p.notes || [] }));
    let cur = 0, busy = false;
    const bg = el('div', { class: 'cf-bg', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'edTitle' });
    const close = v => { window.removeEventListener('keydown', onKey, true); bg.remove(); resolve(v); };
    const onKey = e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(null); } };
    const rawBox = el('div', { class: 'ed-raw' }), bar = el('div', { class: 'ed-bar' }), body = el('div', { class: 'ed-body' }), prev = el('div', { class: 'ed-prev' }), notes = el('ul', { class: 'ed-notes' });
    const btns = el('div', { class: 'btns' });
    let more = false;
    const preview = () => {
      const p = st[cur]; notes.innerHTML = '';
      if (p.text != null) { prev.innerHTML = U.toHTML(fromStar(p.text)) || '（空）'; return; }
      const f = T.formatCitation(p.type, p.data, opts());
      prev.innerHTML = f.html || '（空）';
      p.notes.concat(f.warns.map(w => w.m)).forEach(m => notes.append(el('li', { text: m })));
    };
    const changed = () => { st[cur].dirty = true; preview(); };
    const paint = () => {
      const p = st[cur];
      rawBox.hidden = !p.raw; rawBox.textContent = p.raw ? '原文：' + p.raw : '';
      bar.innerHTML = ''; body.innerHTML = ''; btns.innerHTML = '';
      if (st.length > 1) bar.append(el('select', { 'aria-label': '本条中的第几个文献', onchange: e => { cur = +e.target.value; more = false; paint(); } }, st.map((x, k) => el('option', { value: k, selected: k === cur }, `第 ${k + 1} / ${st.length} 个：${(x.raw || '').slice(0, 16)}`))));
      if (allowText) {
        const setMode = text => { if ((p.text != null) === text) return; if (text) p.text = toStar(p.type && hasContent(p.data) ? T.formatCitation(p.type, p.data, opts()).text : p.orig || p.raw); else { p.text = null; if (!p.type) { p.type = 'cn_article'; p.data = {}; } } p.dirty = true; paint(); };
        bar.append(el('div', { class: 'seg' }, el('button', { 'aria-selected': String(p.text == null), onclick: () => setMode(false) }, '按字段填写'), el('button', { 'aria-selected': String(p.text != null), onclick: () => setMode(true) }, '直接改文字')));
      }
      if (p.text != null) {
        const ta = el('textarea', { rows: 5, 'aria-label': '引注文字', oninput: e => { p.text = e.target.value; changed(); } }); ta.value = p.text;
        body.append(ta, el('p', { class: 'muted tiny', style: 'margin:6px 0 0' }, '需要斜体的外文写作 *文字*。直接改文字的条目不能存入文献库。'));
      } else {
        bar.append(el('select', { 'aria-label': '文献类型', onchange: e => { const a = T.TYPES[p.type], b = T.TYPES[e.target.value]; p.data = adaptData(a, b, p.data); p.type = b.id; p.dirty = true; paint(); } }, typeOptions(p.type)));
        const t = T.TYPES[p.type], grid = el('div', { class: 'form-grid' }), advOn = more || t.fields.some(f => f.adv && p.data[f.k]);
        grid.classList.toggle('show-adv', advOn);
        t.fields.forEach(f => grid.append(...fieldNode(f, p.data, 'ed-' + p.type, changed)));
        if (!advOn && t.fields.some(f => f.adv)) grid.append(el('div', { class: 'adv-toggle' }, el('button', { class: 'btn ghost sm', onclick: () => { more = true; paint(); } }, `更多字段（${t.fields.filter(f => f.adv).length}）`)));
        body.append(grid);
      }
      if (canReset && p.over) btns.append(el('button', { class: 'btn ghost', onclick: () => close([{ i: cur, reset: true }]) }, '恢复自动结果'));
      if (ai && p.raw) {
        const mk = (fill, label, cls, title) => el('button', { class: cls, disabled: busy, title, onclick: async () => {
          if (!aiReady()) { toast('请先连接 AI 服务'); return; }
          const at = cur; busy = true; paint();
          try {
            const x = fill ? await aiFill(p.raw, { type: p.type, data: p.data }) : await aiDo(p.raw);
            if (x.kept) throw new Error('AI 的结果丢掉了原文中的部分内容，已保留现有结果');
            Object.assign(st[at], { type: x.type, data: Object.assign({}, x.data), text: null, guess: false, dirty: true, notes: (x.lost ? ['如漏掉的是说明文字，关闭弹窗后用列表中的“AI 处理”可以保留说明'] : []).concat(x.added.length ? ['AI 补充，原文没有：' + x.added.map(a => a.label + '“' + a.v + '”').join('、') + '，请核对'] : []).concat(x.notes || []) });
          } catch (e) { toast(e.message); }
          busy = false; if (bg.isConnected) paint();
        } }, fill ? null : icon('spark'), busy && !fill ? 'AI 处理中…' : label);
        btns.append(mk(false, 'AI 处理', 'btn ai', '由 AI 重新拆解原文，并用规则核对，缺少的信息再联网查找'));
        if (p.text == null && !p.guess) btns.append(mk(true, 'AI 补全', 'btn', '保留现有字段，由 AI 和联网补上缺少的信息'));
      }
      if (p.text == null) btns.append(el('button', { class: 'btn ghost', title: '放弃这里的编辑，到“单个引注”中继续', onclick: () => { const d = Object.assign({}, p.data); close(null); loadIntoForm(p.type, d, p.raw || ''); } }, '在单个引注中打开'));
      btns.append(el('span', { class: 'spacer' }), el('button', { class: 'btn', onclick: () => close(null) }, '取消'),
        el('button', { class: 'btn filled', disabled: busy, onclick: () => {
          const out = [];
          for (let k = 0; k < st.length; k++) {
            const x = st[k]; if (!x.dirty) continue;
            if (x.text != null) { if (!x.text.trim()) { toast('文字不能为空'); return; } out.push({ i: k, text: fromStar(x.text.replace(/\s*\n\s*/g, ' ').trim()) }); }
            else { const d = {}; for (const f of T.TYPES[x.type].fields) if (x.data[f.k] !== undefined && x.data[f.k] !== '' && x.data[f.k] !== false) d[f.k] = x.data[f.k]; if (!hasContent(d)) { toast('还没有填写内容'); return; } out.push({ i: k, type: x.type, data: d }); }
          }
          close(out);
        } }, '保存'));
      preview();
    };
    bg.append(el('div', { class: 'cf editor' }, el('h3', { id: 'edTitle' }, title), rawBox, bar, body, prev, notes, btns));
    document.body.append(bg); window.addEventListener('keydown', onKey, true); paint();
    const first = body.querySelector('input,textarea,select'); if (first) first.focus({ preventScroll: true });
  });
}
const toStar = x => String(x || '').replace(/\u000e([^\u000f]*)\u000f/g, (m, t) => t.toUpperCase()).replace(/[\u0001\u0002]/g, '*').replace(/[\u0003\u0004]/g, '');
const fromStar = x => String(x || '').replace(/\*([^*\n]+)\*/g, '\u0001$1\u0002');
/** 未识别的引注：给编辑弹窗一个初步的字段 */
function guessPart(raw) {
  const g = CD.guessTitle(raw), m = raw.match(/[载載]于?[《〈]([^》〉]{2,40})[》〉]/);
  if (g && m && m[1] !== g.title) { const y = (raw.match(/((?:19|20)\d{2})\s*年/) || [])[1], q = (raw.match(/第\s*(\d+)\s*期/) || [])[1]; return { type: 'cn_article', data: Object.assign({ authors: g.author, title: g.title, journal: m[1] }, y ? { year: y } : {}, q ? { issue: q } : {}) }; }
  let x = null; try { x = X.parseLoose(raw); } catch (e) { x = null; }
  if (x && T.TYPES[x.type]) return { type: x.type, data: x.data };
  return { type: 'cn_article', data: g ? { authors: g.author, title: g.title } : { title: raw } };
}
/** 推测的字段要与原文相符，否则只保留原文，不拼出假的作者、题名 */
function soundGuess(raw) {
  const g = guessPart(raw), l = X.lostIn(raw, g.type, g.data);
  if (X.saneCite(g, raw) && l.cover >= 0.6 && !/访问|出售|参见|^See$|^参$/.test(String(g.data.authors || '') + ' ' + String(g.data.title || ''))) return g;
  return { type: U.hasCJK(raw.replace(/https?:\/\/\S+|\d{4}年\d{1,2}月\d{1,2}日(?:最后)?访问/g, '')) ? 'cn_article' : 'en_article', data: { title: X.stripNumber(raw).body } };
}
/** 编辑一条脚注（可能含多个文献）；init 为指定部分的初始内容 */
async function editNote(it, init) {
  const mode = batchMode;
  const parts = it.parts.map(p => {
    const base = { raw: p.raw, over: p.over, orig: p.text.slice((p.pre || '').length), text: null };
    if (init && init.okey === p.okey) return Object.assign(base, { type: init.type, data: init.data, dirty: true, notes: init.notes });
    if (p.via === 'parse') return Object.assign(base, { type: p.type, data: p.data, notes: p.over && p.over.ai ? (p.over.added || []).map(a => 'AI 补充，原文没有：' + a.label + '“' + a.v + '”，请核对') : [] });
    if (p.manual || p.via === 'text') return Object.assign(base, { text: toStar(p.text) });
    const g = p.low || guessPart(p.raw || '');
    return Object.assign(base, g, { guess: true }, SHORT_NOTE.test(p.raw || '') || !maybeCite(p.raw || '') ? { text: toStar(p.text) } : {});
  });
  if (init) { const k = it.parts.findIndex(p => p.okey === init.okey); if (k > 0) parts.unshift(...parts.splice(k, 1)); }
  const order = init ? it.parts.map((p, k) => k).sort((a, b) => (it.parts[b].okey === init.okey) - (it.parts[a].okey === init.okey)) : it.parts.map((p, k) => k);
  const res = await citeEditor({ title: '编辑' + (markOf(it.n) || ` 第 ${it.n} 条`), parts, allowText: true, canReset: true, ai: true });
  if (!res || !res.length) return;
  res.forEach(x => {
    const p = it.parts[order[x.i]];
    if (x.reset) noteOver[mode].delete(p.okey);
    else if (x.text != null) noteOver[mode].set(p.okey, { text: x.text, manual: true });
    else noteOver[mode].set(p.okey, { type: x.type, data: x.data, conf: 'high', via: '手动编辑', manual: true, notes: [] });
  });
  if (mode === 'doc') forceUse.add(it.n);
  applyNotes(mode, true);
}
async function editFile(it) {
  const p = it.parsed || { type: 'cn_article', data: { title: it.name.replace(/\.[a-z0-9]{2,5}$/i, '') } };
  const res = await citeEditor({ title: '编辑 ' + it.name, parts: [{ raw: '', type: p.type, data: p.data, text: null, dirty: !it.parsed }] });
  if (!res || !res.length) return;
  it.parsed = { type: res[0].type, data: res[0].data, conf: 'high', via: '手动编辑', notes: [], unsure: [], doi: p.doi, checked: p.checked };
  it.status = 'ok'; it.err = ''; it.aiErr = ''; it.confirmed = true;
  renderResults();
}

/* ---------- 结果渲染（几种模式共用） ---------- */
function curItems(only) {
  const pick = k => !only || only.has(k);
  if (noteMode()) return noteItems().filter(it => pick(it.idx)).map(it => ({ n: it.n, html: it.html, plain: it.plain, rich: it.text, parts: it.parts.filter(p => p.via === 'parse' && !p.short) }));
  return fileItems.filter(it => it.status === 'ok' && it.parsed && pick(it.id)).map((it, i) => {
    const r = T.formatCitation(it.parsed.type, it.parsed.data, opts());
    return { n: i + 1, html: r.html, plain: r.plain, rich: r.text, parts: [{ type: it.parsed.type, data: it.parsed.data, fileItem: it }] };
  });
}
function renderResults() {
  const box = $('#resList'); box.innerHTML = '';
  const items = curItems();
  ['#resCopy', '#resPlain', '#resDoc', '#resTxt', '#resSave'].forEach(s => $(s).disabled = !items.length);
  $('#resBib').hidden = !noteMode(); $('#resBib').disabled = !items.some(it => it.parts.length);
  $('#resDocx').hidden = batchMode !== 'doc'; $('#resDocx').disabled = !docUse.size;
  $('#resClear').disabled = batchMode === 'files' ? !fileItems.length : !noteItems().length;
  const chosen = resSel[batchMode], keys = noteMode() ? noteItems().map(it => it.idx) : fileItems.map(it => it.id);
  for (const k of [...chosen]) if (!keys.includes(k)) chosen.delete(k);
  if (noteMode()) renderPaste(box); else renderFiles(box);
  renderResSel();
}
/** 选中后的操作栏 */
function renderResSel() {
  const chosen = resSel[batchMode], isDoc = batchMode === 'doc', files = batchMode === 'files';
  $('#resSelBar').hidden = !chosen.size;
  if (!chosen.size) return;
  const items = curItems(chosen), lit = items.some(it => it.parts.length);
  $('#resSelInfo').textContent = `已选 ${chosen.size} 条`;
  $('#rsBib').hidden = files; $('#rsUse').hidden = $('#rsUnuse').hidden = !isDoc; $('#rsRemove').hidden = !files;
  $('#rsSave').disabled = $('#rsBib').disabled = !lit;
  ['#rsCopy', '#rsDoc', '#rsTxt'].forEach(x => { $(x).disabled = !items.length; });
  $('#rsAIDo').hidden = files; $('#rsAIDo').disabled = !files && !selNotes().some(it => it.parts.some(p => p.raw && p.via !== 'text' && !p.short));
  $('#rsAI').disabled = files ? !selFiles().some(it => it.doc && it.doc.kind !== 'records') : !selNotes().some(it => it.parts.some(p => p.raw && p.via !== 'text' && !p.short));
  $('#rsLookup').disabled = files ? !selFiles().some(it => it.parsed && !it.parsed.checked) : !lookupRaws(selNotes()).length;
}
const selNotes = () => noteItems().filter(it => resSel[batchMode].has(it.idx));
const selFiles = () => fileItems.filter(it => resSel.files.has(it.id));
/** 列表上方：全选、只看有问题的 */
function resTools(keys, extra, acts) {
  const chosen = resSel[batchMode];
  const all = el('input', { type: 'checkbox', class: 'chk', checked: keys.length > 0 && keys.every(k => chosen.has(k)), 'aria-label': '全选', onchange: e => { keys.forEach(k => { if (e.target.checked) chosen.add(k); else chosen.delete(k); }); renderResults(); } });
  all.indeterminate = !all.checked && keys.some(k => chosen.has(k));
  return el('div', { class: 'res-tools' }, el('label', {}, all, '全选'), extra || null, acts && acts.length ? el('span', { class: 'res-acts' }, acts) : null);
}
/** 列表上方的批量操作：对缺少信息或没有识别的条目（不必逐条勾选） */
function noteActs(list) {
  const mode = batchMode, parts = problemParts(list), raws = lookupRaws(list).filter(x => !noteHint.has(x)), out = [];
  if (raws.length) out.push(el('button', { class: 'btn sm', title: '对缺少信息的条目查询 Crossref / OpenAlex', onclick: ev => lookupAll(null, ev.currentTarget) }, `联网查找 ${raws.length} 条`));
  if (parts.length) out.push(el('button', { class: 'btn sm ai', title: '保留规则拆解的结果，由 AI 和联网补上缺少的信息；没有识别的条目由 AI 拆解', disabled: parts.every(p => aiBusy.has(p.okey)), onclick: ev => aiNotes(mode, parts, ev.currentTarget, true) }, icon('spark'), `AI 补全 ${new Set(parts.map(p => p.okey)).size} 条`));
  return out;
}
/** 有问题、可以交给 AI 的部分：没有识别的引注，以及缺少必要信息的引注（手动修改过的不算） */
const problemParts = items => items.flatMap(it => it.parts.filter(p => p.raw && p.okey && !p.short && !(p.over && p.over.manual) && (p.via === 'fix' ? !SHORT_NOTE.test(p.raw) && maybeCite(p.raw) : (p.warns || []).some(w => w.lv === 'error') || CD.missing(p).length > 0)));
function fileActs() {
  const todo = fileItems.filter(it => it.status === 'error' || unsureOf(it).length || (it.status === 'ok' && it.parsed && it.parsed.conf !== 'high' && !it.confirmed));
  const ai = todo.filter(it => it.doc && it.doc.kind !== 'records'), net = todo.filter(it => it.status === 'ok' && it.parsed && !it.parsed.checked), out = [];
  if (net.length) out.push(el('button', { class: 'btn sm', title: '查询 Crossref / OpenAlex，核对并补全', onclick: ev => verifyFiles(net, ev.currentTarget) }, `联网核对 ${net.length} 个`));
  if (ai.length) out.push(el('button', { class: 'btn sm ai', title: '把识别失败或待确认的文件交给 AI 识别', onclick: ev => aiFiles(ai, ev.currentTarget) }, icon('spark'), `AI 识别 ${ai.length} 个`));
  return out;
}
async function aiFiles(list, btn) {
  if (!aiReady()) { toast('请先连接 AI 服务'); openSettings('ai'); return; }
  if (!(await confirmMany(list.length, '个文件'))) return;
  spinOn(btn, 'AI 处理中');
  await pool(list.filter(it => it.status !== 'ai'), 2, async it => { await aiFile(it); renderResults(); });
  spinOff(btn); renderResults();
}
async function verifyFiles(list, btn) {
  spinOn(btn, '查找中');
  await pool(list, 2, async it => { it.status = 'check'; renderResults(); it.parsed = await ON.verify(it.parsed); it.confirmed = false; it.status = 'ok'; renderResults(); });
  spinOff(btn); renderResults();
}
const resCheck = key => el('input', { type: 'checkbox', class: 'chk', checked: resSel[batchMode].has(key), 'aria-label': '选择这一条', onchange: e => { if (e.target.checked) resSel[batchMode].add(key); else resSel[batchMode].delete(key); renderResults(); } });
function renderPaste(box) {
  const list = noteItems(), isDoc = batchMode === 'doc';
  if (!list.length) { box.append(el('div', { class: 'empty' }, icon('doc'), isDoc ? '选择一份书稿后，这里会逐条列出脚注的检查结果。勾选的修改会写入导出的书稿。' : '粘贴脚注后点击“规则处理”或“AI 处理”。点击一条结果可查看原文对照与修改依据。')); $('#resStat').textContent = ''; return; }
  let nParse = 0, nFix = 0, nAI = 0, nBad = 0, nWarn = 0;
  const issuesOf = new Map(list.map(it => [it, CD.noteIssues(it)]));
  issuesOf.forEach(v => { if (v.some(x => x.lv === 'error')) nBad++; else if (v.length) nWarn++; });
  if (!nBad && !nWarn) onlyIssues = false;
  box.append(resTools(list.filter(it => !onlyIssues || issuesOf.get(it).length).map(it => it.idx), nBad || nWarn ? el('label', {}, el('input', { type: 'checkbox', class: 'chk', checked: onlyIssues, onchange: e => { onlyIssues = e.target.checked; renderResults(); } }),
    '只看有问题的', nBad ? el('span', { class: 'badge red' }, `缺少信息 ${nBad}`) : null, nWarn ? el('span', { class: 'badge orange' }, `待确认 ${nWarn}`) : null) : null, noteActs(list)));
  for (const it of list) {
    const issues = issuesOf.get(it), isBad = issues.some(x => x.lv === 'error');
    if (onlyIssues && !issues.length) continue;
    const row = el('div', { class: 'row res-row' + (isDoc && it.changed && !docUse.has(it.n) ? ' skip' : '') + (isBad ? ' bad' : '') + (resSel[batchMode].has(it.idx) ? ' sel' : '') });
    const note = isDoc ? docMs && docMs.notes[it.n - 1] : null;
    row.append(el('div', { class: 'lead' }, resCheck(it.idx), el('div', { class: 'n' }, isDoc ? String(it.n) : markOf(it.n) || String(it.n))), el('div', { class: 't', html: it.html }));
    const meta = el('div', { class: 'meta' });
    it.parts.forEach(p => {
      const ai = p.over && p.over.ai, mine = p.over && p.over.manual;
      if (aiBusy.has(p.okey) || (p.rootKey && aiBusy.has(p.rootKey))) meta.append(el('span', { class: 'badge ai spin-badge' }, 'AI 处理中'));
      if (p.via === 'text') { meta.append(el('span', { class: 'badge', title: '说明文字原样保留' }, '说明文字')); return; }
      if (p.manual) { nParse++; meta.append(el('span', { class: 'badge blue' }, '手动修改')); }
      else if (p.via === 'parse') { nParse++; if (ai) nAI++; meta.append(el('span', { class: 'badge ' + (ai ? 'ai' : mine ? 'blue' : 'green') }, (p.short ? '略写 · ' : ai ? 'AI · ' : mine ? '手动 · ' : '') + T.TYPES[p.type].label)); }
      else { nFix++; meta.append(p.changes.length ? el('span', { class: 'badge orange' }, `校对 ${p.changes.length} 处`) : SHORT_NOTE.test(p.raw) || X.SHORT_CITE.test(p.raw) ? el('span', { class: 'badge' }, '再次引用') : CD.looksCited(p.raw) ? el('span', { class: 'badge orange' }, '未识别') : el('span', { class: 'badge' }, '说明文字')); }
      const nw = (p.warns || []).filter(w => w.lv !== 'info').length + (p.notes || []).length;
      if (nw) meta.append(el('span', { class: 'badge' }, `需核对 ${nw}`));
    });
    if (!it.changed && !issues.length) meta.append(el('span', { class: 'badge' }, '无需修改'));
    issues.forEach(x => meta.append(el('span', { class: 'badge ' + (x.lv === 'error' ? 'red' : 'orange'), title: x.r ? '依据：' + x.r : '' }, x.m)));
    if (note && note.field) meta.append(el('span', { class: 'badge orange', title: '改写后该脚注中的文献管理软件域代码会变为普通文字' }, '含域代码'));
    if (note && note.paras > 1) meta.append(el('span', { class: 'badge', title: '改写后多个段落会合并为一段' }, `${note.paras} 段`));
    const acts = el('div', { class: 'acts' });
    if (isDoc && it.changed) acts.append(el('label', { class: 'use', title: '勾选后写入导出的书稿' }, el('input', { type: 'checkbox', class: 'switch', checked: docUse.has(it.n), onchange: e => { if (e.target.checked) docUse.add(it.n); else docUse.delete(it.n); renderDocInfo(); renderResults(); } }), '采用修改'));
    const fixRaw = isBad ? (it.parts.find(p => lookable(p)) || {}).raw : null;
    const aiParts = it.parts.filter(p => p.raw && p.via !== 'text' && !p.short && !p.manual && !SHORT_NOTE.test(p.raw) && (p.via === 'parse' || maybeCite(p.raw)));
    acts.append(el('button', { class: 'btn ghost sm', onclick: () => row.classList.toggle('open') }, '对照'),
      el('button', { class: 'btn ghost sm', onclick: () => copyRich(it.html, it.plain) }, '复制'));
    if (fixRaw && !noteHint.has(fixRaw)) acts.append(el('button', { class: 'btn ghost sm', onclick: ev => lookupOne(fixRaw, ev.target) }, '联网查找'));
    if (aiParts.length) {
      const busy = aiParts.every(p => aiBusy.has(p.okey) || aiBusy.has(p.rootKey)), again = aiParts.some(p => p.rootOver || (p.over && p.over.ai)), fillable = problemParts([it]).filter(p => p.via === 'parse' && !(p.over && p.over.ai));
      acts.append(el('button', { class: 'btn ghost sm', title: '由 AI 重新拆解原文，并用规则核对，缺少的信息再联网查找', disabled: busy, onclick: () => aiNotes(batchMode, asRoots(aiParts)) }, again ? 'AI 重试' : 'AI 处理'));
      if (fillable.length) acts.append(el('button', { class: 'btn ghost sm', title: '保留规则拆解的结果，由 AI 和联网补上缺少的信息', disabled: busy, onclick: () => aiNotes(batchMode, fillable, null, true) }, 'AI 补全'));
    }
    if (it.parts.some(p => p.over || p.rootOver)) acts.append(el('button', { class: 'btn ghost sm', title: '去掉手动、AI 或联网的修改，恢复自动处理的结果', onclick: () => { it.parts.forEach(p => { noteOver[batchMode].delete(p.okey); if (p.rootKey) noteOver[batchMode].delete(p.rootKey); }); applyNotes(batchMode, true); } }, '还原'));
    acts.append(el('button', { class: 'btn ghost sm', onclick: () => editNote(it) }, '编辑'));
    row.append(meta);
    if (fixRaw && noteHint.has(fixRaw)) row.append(hintBox(fixRaw, it));
    row.append(acts);
    const det = el('div', { class: 'detail' });
    det.append(el('div', { class: 'diff', html: diffHTML(it.input.replace(/^(?:注\s*)?[\[［〔【(（]?\s*\d{1,4}\s*[\]］〕】)）.．、]?\s*/, ''), it.plain) }));
    const ul = el('ul');
    it.parts.forEach(p => {
      (p.notes || []).forEach(n => ul.append(el('li', { text: n })));
      (p.changes || []).forEach(c => ul.append(el('li', { text: c.m + (c.r ? '（' + c.r + '）' : '') })));
      (p.warns || []).forEach(w => ul.append(el('li', { text: w.m + (w.r ? '（' + w.r + '）' : '') })));
      if (p.short) ul.append(el('li', { text: '再次引用已略写（第13条）。' }));
    });
    if (ul.children.length) det.append(ul);
    row.append(det); box.append(row);
  }
  // 统计全部条目（不受“只看有问题的”影响）
  const ps = list.flatMap(it => it.parts).filter(p => p.via !== 'text');
  nParse = ps.filter(p => p.manual || p.via === 'parse').length; nFix = ps.length - nParse; nAI = ps.filter(p => p.over && p.over.ai).length;
  $('#resStat').textContent = `${list.length} 条 · 识别 ${nParse}${nAI ? '（AI ' + nAI + '）' : ''} · 校对 ${nFix}` + (nBad ? ` · 缺少信息 ${nBad}` : '');
}

/* ---------- 联网查找缺少信息的脚注 ---------- */
async function findHint(raw) {
  const g = CD.guessTitle(raw); if (!g) return null;
  try {
    const hit = await ON.lookup(g.title, g.author, '');
    if (!hit) return { none: true };
    const r = ON.hitToResult(hit, '联网查找（' + hit.source + '）');
    r.data.lead = X.stripLead(X.stripNumber(raw).body).lead || '';
    return r;
  } catch (e) { return { error: e.message || '网络不可用' }; }
}
async function lookupOne(raw, btn) {
  if (btn) spinOn(btn, '查找中');
  noteHint.set(raw, await findHint(raw));
  renderResults();
}
const lookupRaws = items => [...new Set(items.filter(it => CD.noteIssues(it).some(x => x.lv === 'error')).flatMap(it => it.parts.filter(lookable).map(p => p.raw)))];
/** 可以联网查找的部分：未识别，或识别了但缺少出版信息 */
const lookable = p => p.raw && !p.manual && !(p.over && p.over.manual) && (p.via === 'fix' || CD.missing(p).length > 0) && !!CD.guessTitle(p.raw);
async function lookupAll(items, btn) {
  const raws = lookupRaws(items || noteItems()).filter(r => !noteHint.has(r) || items);
  if (!raws.length) return toast('没有可查找的条目');
  btn = btn || $('#docLookup'); if (btn) spinOn(btn, '查找中');
  let done = 0, found = 0;
  await pool(raws, 2, async raw => { const h = await findHint(raw); noteHint.set(raw, h); if (h && h.data) found++; done++; $('#resStat').textContent = `联网查找 ${done}/${raws.length}`; });
  if (btn) spinOff(btn);
  renderDocInfo(); renderResults();
  toast(found ? `找到 ${found} 条可能的完整信息，请逐条核对后采用` : '没有找到可靠的匹配，请人工补充');
}
function hintBox(raw, it) {
  const h = noteHint.get(raw), mode = batchMode, part = it.parts.find(p => p.raw === raw);
  if (!h || h.none) return el('div', { class: 'hint-box miss' }, '联网没有找到可靠的匹配（中文期刊收录有限），请点“编辑”补充出处' + (aiReady() ? '，或试试“AI 补全”。' : '。'));
  if (h.error) return el('div', { class: 'hint-box miss' }, '联网查找失败：' + h.error);
  const r = T.formatCitation(h.type, h.data, opts());
  return el('div', { class: 'hint-box' }, el('span', { class: 'muted small' }, '可能是：'), el('span', { class: 't', html: r.html }),
    el('div', { class: 'btns' },
      el('button', { class: 'btn tinted sm', onclick: () => { noteOver[mode].set(part.okey, h); if (mode === 'doc') noteItems().forEach(x => { if (x.parts.some(p => p.okey === part.okey)) forceUse.add(x.n); }); applyNotes(mode, true); } }, '采用'),
      el('button', { class: 'btn ghost sm', onclick: () => editNote(it, { okey: part.okey, type: h.type, data: h.data, notes: ['以下内容来自联网查找，请核对'] }) }, '编辑后使用'),
      el('span', { class: 'muted tiny' }, h.via)));
}
const removeBtn = i => el('button', { class: 'btn ghost sm danger', title: '从结果中移除', onclick: () => { fileItems.splice(i, 1); renderResults(); } }, '移除');
function renderFiles(box) {
  if (!fileItems.length) { box.append(el('div', { class: 'empty' }, icon('tray'), '导入的文献会在这里生成引注。')); $('#resStat').textContent = ''; return; }
  let ok = 0;
  box.append(resTools(fileItems.map(it => it.id), null, fileActs()));
  fileItems.forEach((it, i) => {
    const row = el('div', { class: 'row res-row' + (it.status === 'error' ? ' err' : '') + (resSel.files.has(it.id) ? ' sel' : '') });
    row.append(el('div', { class: 'lead' }, resCheck(it.id), el('div', { class: 'icon-n' }, icon('doc'))));
    const main = el('div', {});
    main.append(el('div', { class: 'fname', text: it.name }));
    if (it.status === 'reading' || it.status === 'ai' || it.status === 'check' || it.status === 'ocr') main.append(el('div', { class: 't muted', style: 'font-family:var(--sans);font-size:14px;display:flex;gap:8px;align-items:center' }, el('span', { class: 'spin', style: 'width:14px;height:14px;border:2px solid var(--accent);border-right-color:transparent;border-radius:50%;animation:spin .7s linear infinite' }), it.status === 'ai' ? 'AI 识别中…' : it.status === 'check' ? '联网核对中…' : it.status === 'ocr' ? '文字识别（OCR）中…' : '读取中…'));
    else if (it.status === 'error') main.append(el('div', { class: 't', text: it.err }));
    else {
      ok++;
      const r = T.formatCitation(it.parsed.type, it.parsed.data, opts());
      main.append(el('div', { class: 't', html: r.html }));
      const uns = unsureOf(it);
      if (uns.length) row.classList.add('bad');
      const meta = el('div', { class: 'meta', style: 'grid-column:auto' },
        uns.length ? el('button', { class: 'badge red', style: 'border:0;cursor:pointer', title: uns.map(u => FIELD_LABEL[u.k] + '：' + u.why).join('\n'), onclick: () => ensureConfirmed([it], '使用') }, '待确认：' + uns.map(u => FIELD_LABEL[u.k] || u.k).join('、')) : null,
        it.confirmed && (it.parsed.unsure || []).length ? el('span', { class: 'badge green' }, '已人工确认') : null,
        el('span', { class: 'badge ' + (it.parsed.via === 'AI 处理' ? 'ai' : it.parsed.conf === 'high' ? 'green' : 'orange') }, (it.parsed.via === 'AI 处理' ? 'AI · ' : '') + T.TYPES[it.parsed.type].label),
        it.parsed.checked ? el('span', { class: 'badge blue' }, '已联网核对') : null,
        el('span', { class: 'muted tiny', text: it.parsed.via || '' }));
      const nw = r.warns.filter(w => w.lv !== 'info').length + (it.parsed.notes || []).length + (it.aiErr ? 1 : 0);
      if (nw) meta.append(el('button', { class: 'badge', style: 'border:0;cursor:pointer', onclick: () => row.classList.toggle('open') }, `需核对 ${nw}`));
      const acts = el('div', { class: 'acts auto' },
        el('button', { class: 'btn ghost sm', onclick: async () => { if (await ensureConfirmed([it], '复制')) copyRich(r.html, r.plain); } }, '复制'),
        el('button', { class: 'btn ghost sm', onclick: async () => { if (!(await ensureConfirmed([it], '存入文献库'))) return; const before = lib.length; const r = await saveFileItem(it); toast(lib.length > before ? '已存入文献库' + (r.attached ? '，并附加了文件' : '') : r.attached ? '已附加到文献库中的同一条目' : '文献库中已有这条文献'); renderResults(); } }, it.attached ? '已存入' : '存入文献库'));
      if (!it.parsed.checked && it.doc && it.doc.kind !== 'records') acts.append(el('button', { class: 'btn ghost sm', onclick: async () => { it.status = 'check'; renderResults(); it.parsed = await ON.verify(it.parsed); it.confirmed = false; it.status = 'ok'; renderResults(); } }, '联网核对'));
      if (it.doc && it.doc.kind !== 'records') acts.append(el('button', { class: 'btn ghost sm', onclick: async () => { if (!aiReady()) { openSettings('ai'); return; } await aiFile(it); renderResults(); } }, it.parsed.via === 'AI 处理' ? 'AI 重试' : 'AI 识别'));
      if (it.file && it.doc && it.doc.kind === 'pdf' && !it.doc.ocr && F.canOcr()) acts.append(el('button', { class: 'btn ghost sm', title: '用系统自带的文字识别读取前几页（适用于扫描版或文字乱码的 PDF）', onclick: async () => {
        it.status = 'ocr'; renderResults();
        try {
          it.doc = await F.readFile(it.file, { ocr: true });
          it.parsed = X.metaFromDoc(it.doc); it.confirmed = false;
          if (it.parsed && S.onlineCheck !== false && ON.needsCheck(it.parsed)) { it.status = 'check'; renderResults(); it.parsed = await ON.verify(it.parsed); }
          if (it.doc.ocrErr) toast('文字识别失败：' + it.doc.ocrErr);
        } catch (e) { toast('文字识别失败：' + e.message); }
        it.status = 'ok'; renderResults();
      } }, 'OCR 识别'));
      acts.append(el('button', { class: 'btn ghost sm', onclick: () => editFile(it) }, '编辑'), removeBtn(i));
      main.append(meta, acts);
      const det = el('div', { class: 'detail', style: 'grid-column:auto' }); const ul = el('ul');
      if (it.aiErr) ul.append(el('li', { text: 'AI 识别失败：' + it.aiErr }));
      uns.forEach(u => ul.append(el('li', { class: 'bad-li', text: `待确认 · ${FIELD_LABEL[u.k] || u.k}“${it.parsed.data[u.k]}”：${u.why}` })));
      (it.parsed.notes || []).forEach(n => ul.append(el('li', { text: n })));
      r.warns.forEach(w => ul.append(el('li', { text: w.m + (w.r ? '（' + w.r + '）' : '') })));
      det.append(ul); main.append(det);
    }
    if (it.status === 'error') main.append(el('div', { class: 'acts auto' }, it.doc && it.doc.kind !== 'records' ? el('button', { class: 'btn ghost sm', onclick: async () => { if (!aiReady()) { openSettings('ai'); return; } await aiFile(it); renderResults(); } }, 'AI 识别') : null, el('button', { class: 'btn ghost sm', onclick: () => editFile(it) }, '编辑'), removeBtn(i)));
    row.append(main); box.append(row);
  });
  $('#resStat').textContent = `${fileItems.length} 个文件 · 已生成 ${ok}`;
}
const resMark = n => (noteMode() && S.noteStyle !== 'none' ? markOf(n) : '');
const resHTML = only => curItems(only).map(it => '<p>' + esc(resMark(it.n)) + it.html + '</p>').join('');
const resPlain = only => curItems(only).map(it => resMark(it.n) + it.plain).join('\n');
const okFiles = only => (batchMode === 'files' ? fileItems.filter(x => x.status === 'ok' && x.parsed && (!only || only.has(x.id))) : []);
const doCopy = async only => { if (await ensureConfirmed(okFiles(only), '复制')) copyRich(resHTML(only), resPlain(only)); };
const doDocx = async only => { if (await ensureConfirmed(okFiles(only), '导出')) saveDocx('引注.docx', curItems(only).map(it => ({ kind: 'p', mark: resMark(it.n), text: it.rich })), '引注'); };
const doTxt = async only => { if (await ensureConfirmed(okFiles(only), '导出')) download('引注.txt', '﻿' + resPlain(only), 'text/plain;charset=utf-8'); };
$('#resCopy').onclick = () => doCopy();
$('#resPlain').onclick = async () => { if (await ensureConfirmed(okFiles(), '复制')) copyPlain(resPlain()); };
$('#resDoc').onclick = () => doDocx();
$('#resTxt').onclick = () => doTxt();
$('#resDocx').onclick = exportManuscript;
/** 由脚注生成参考文献：识别出的文献存入文献库并加标签，再到文献库中按该标签生成 */
function doBib(only) {
  const tag = batchMode === 'doc' && docMs ? docMs.name.replace(/\.docx$/i, '') : '脚注 ' + today();
  const ids = new Set(), unk = unknownParts(only); let added = 0;
  curItems(only).forEach(it => it.parts.forEach(p => {
    let e = findLib(p.type, p.data);
    if (!e) { e = addToLib(p.type, p.data, true); if (e) added++; }
    if (e) { addTag(e, tag); ids.add(e.id); }
  }));
  if (!ids.size) return toast('没有识别出可列入参考文献的文献');
  saveLib(); sel.clear(); ids.forEach(id => sel.add(id)); libTag = tag; libQuery = ''; libPage = 0; $('#libSearch').value = '';
  showPage('lib');
  const left = unk.length;
  toast(`${ids.size} 条文献已加上标签“${tag}”` + (added ? `（新存入 ${added} 条）` : '') + (left ? `；另有 ${left} 条未识别，没有列入` : ''));
}
$('#resBib').onclick = () => doBib();
async function saveFileItem(it) {
  const e = addToLib(it.parsed.type, it.parsed.data, true) || findLib(it.parsed.type, it.parsed.data);
  let attached = 0;
  if (D && e && it.file && !it.attached && it.doc && it.doc.kind !== 'records') {
    const path = D.pathForFile(it.file);
    if (path) { attached = await attachFiles(e, [path]); if (attached) it.attached = true; }
  }
  return { e, attached };
}
const TAG_CHECK = '待核对';
/** 没有识别出来、但像文献引注的原文 */
const unknownParts = only => (noteMode() ? [...new Set(noteItems().filter(it => !only || only.has(it.idx)).flatMap(it => it.parts.filter(p => p.via === 'fix' && (p.manual || (p.raw && !SHORT_NOTE.test(p.raw) && maybeCite(p.raw)))).map(p => (p.manual ? U.toPlain(p.text) : p.raw))).filter(x => !SHORT_NOTE.test(x)))] : []);
/** 多个选择的对话框：返回所选的键，取消为空 */
function choose(title, text, options) {
  return new Promise(resolve => {
    const bg = el('div', { class: 'cf-bg', role: 'dialog', 'aria-modal': 'true', 'aria-label': title });
    const close = v => { window.removeEventListener('keydown', onKey, true); bg.remove(); resolve(v); };
    const onKey = e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(''); } };
    const btns = options.map(([v, l], i) => el('button', { class: 'btn' + (i === options.length - 1 ? ' filled' : ''), onclick: () => close(v) }, l));
    bg.append(el('div', { class: 'cf upd-dlg' }, el('h3', { text: title }), el('p', { class: 'upd-msg', text }), el('div', { class: 'btns' }, btns)));
    document.body.append(bg); window.addEventListener('keydown', onKey, true); btns[btns.length - 1].focus();
  });
}
async function doSave(only) {
  let n = 0, a = 0;
  if (batchMode === 'files') {
    if (!(await ensureConfirmed(okFiles(only), '存入文献库'))) return;
    for (const it of okFiles(only)) { const before = lib.length; const r = await saveFileItem(it); if (lib.length > before) n++; a += r.attached; }
    renderResults();
    toast(n || a ? `已存入 ${n} 条` + (a ? `，附加 ${a} 个文件` : '') : '没有新的条目');
    return;
  }
  const items = curItems(only), known = items.reduce((k, it) => k + it.parts.length, 0), unknown = unknownParts(only);
  if (!known && !unknown.length) return toast('没有可以存入的文献');
  let withUnknown = false;
  if (unknown.length) {
    const c = await choose(`有 ${unknown.length} 条没有完全识别`, '可以先用“AI 处理”或“编辑”补全后再存。也可以现在一起存入：按推测的字段保存，附上原文，并加上标签“待核对”，之后在文献库中修改。',
      [['', '取消'], ...(known ? [['known', `只存已识别的 ${known} 条`]] : []), ['all', known ? '全部存入' : `存入这 ${unknown.length} 条`]]);
    if (!c) return;
    withUnknown = c === 'all';
  }
  items.forEach(it => it.parts.forEach(p => { if (addToLib(p.type, p.data, true)) n++; }));
  let g = 0;
  if (withUnknown) unknown.forEach(raw => {
    if (lib.some(e => e.src === raw)) return;
    const x = soundGuess(raw), e = addToLib(x.type, x.data, true);
    if (e) { e.src = raw; addTag(e, TAG_CHECK); if (batchMode === 'doc' && docMs) addTag(e, docMs.name.replace(/\.docx$/i, '')); g++; }
  });
  if (batchMode === 'doc' && docMs) items.forEach(it => it.parts.forEach(p => { const e = findLib(p.type, p.data); if (e) addTag(e, docMs.name.replace(/\.docx$/i, '')); }));
  saveLib();
  toast(n || g ? `已存入 ${n + g} 条` + (g ? `，其中 ${g} 条待核对` : '') : '没有新的条目');
}
$('#resSave').onclick = () => doSave();
const chosenNow = () => resSel[batchMode];
$('#rsCopy').onclick = () => doCopy(chosenNow());
$('#rsDoc').onclick = () => doDocx(chosenNow());
$('#rsTxt').onclick = () => doTxt(chosenNow());
$('#rsSave').onclick = () => doSave(chosenNow());
$('#rsBib').onclick = () => doBib(chosenNow());
$('#rsNone').onclick = () => { chosenNow().clear(); renderResults(); };
$('#rsRemove').onclick = () => { const del = new Set(resSel.files); fileItems = fileItems.filter(it => !del.has(it.id)); resSel.files.clear(); renderResults(); };
$('#rsUse').onclick = () => { selNotes().forEach(it => { if (it.changed) docUse.add(it.n); }); renderDocInfo(); renderResults(); };
$('#rsUnuse').onclick = () => { selNotes().forEach(it => docUse.delete(it.n)); renderDocInfo(); renderResults(); };
const selAIParts = () => selNotes().flatMap(it => it.parts.filter(p => p.raw && p.via !== 'text' && !p.short && !p.manual && !SHORT_NOTE.test(p.raw)));
$('#rsAIDo').onclick = ev => aiNotes(batchMode, asRoots(selAIParts()), ev.currentTarget);
$('#rsAI').onclick = async ev => {
  const btn = ev.currentTarget;
  if (noteMode()) { await aiNotes(batchMode, selAIParts(), btn, true); return; }
  await aiFiles(selFiles().filter(it => it.doc && it.doc.kind !== 'records'), btn);
};
$('#rsLookup').onclick = async ev => {
  const btn = ev.currentTarget;
  if (noteMode()) { await lookupAll(selNotes(), btn); return; }
  await verifyFiles(selFiles().filter(it => it.parsed && !it.parsed.checked && it.status === 'ok'), btn);
};
$('#resClear').onclick = () => { if (batchMode === 'paste') { pasteItems = []; noteOver.paste.clear(); } else if (batchMode === 'doc') { docMs = null; docItems = []; docUse.clear(); noteOver.doc.clear(); renderDocInfo(); } else fileItems = []; resSel[batchMode].clear(); renderResults(); };

/* =================== 文献库 =================== */
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
let lib = store.get('library', []);
lib.forEach(e => { if (!e.id) e.id = newId(); if (!Array.isArray(e.files)) e.files = []; if (!Array.isArray(e.tags)) e.tags = []; });
const sel = new Set();          // 选中的条目
const openFiles = new Set();    // 展开附件的条目
const openMeta = new Set();     // 展开标签与备注的条目
const NO_TAG = '\u0000none';
let libPage = 0, libPageSize = store.get('libPageSize', 50);
let libGroup = ['cat', 'lang'].includes(store.get('libGroup', '')) ? store.get('libGroup', '') : '', libFold = new Set(store.get('libFold', []));
let libQuery = '', libTag = '', dupMode = false, editingLibId = null, existsCache = {}, existsKey = '';
const tagsOf = e => (Array.isArray(e.tags) ? e.tags : []);
function addTag(e, t) { t = String(t || '').trim(); if (!t) return; if (!Array.isArray(e.tags)) e.tags = []; if (!e.tags.includes(t)) e.tags.push(t); }
function allTags() { const m = new Map(); lib.forEach(e => tagsOf(e).forEach(t => m.set(t, (m.get(t) || 0) + 1))); return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0], 'zh')); }
const libKey = (type, data) => type + '|' + U.toPlain(T.formatCitation(type, Object.assign({}, data, { lead: '', page: '', pin: '', note: '', intro: '', transfer: '' }), opts()).text);
let tombs = store.get('tombs', {});   // 删除记录：id → 删除时间（供同步使用）
const entrySig = e => JSON.stringify(Object.assign({}, e, { mt: undefined }));
let libSnap = new Map(lib.map(e => [e.id, entrySig(e)]));
/** 保存文献库；记录被修改条目的修改时间与被删除条目（同步合并时 quiet 为真，不算作本机修改） */
function saveLib(opt) {
  const quiet = opt && opt.quiet;
  if (!quiet) {
    const now = Date.now(), ids = new Set();
    for (const e of lib) { ids.add(e.id); if (libSnap.get(e.id) !== entrySig(e)) e.mt = now; }
    for (const id of libSnap.keys()) if (!ids.has(id)) tombs[id] = now;
  }
  libSnap = new Map(lib.map(e => [e.id, entrySig(e)]));
  store.set('library', lib); store.set('tombs', tombs); updateLibCount(); existsKey = '';
  if (!(opt && opt.noFile)) scheduleLibFile();
}
function findLib(type, data) { const k = libKey(type, data); return lib.find(e => libKey(e.type, e.data) === k) || null; }
function addToLib(type, data, quiet) {
  if (findLib(type, data)) { if (!quiet) toast('文献库中已有这条文献'); return null; }
  const e = { id: newId(), type, data: Object.assign({}, data), t: Date.now(), files: [], tags: [] };
  lib.unshift(e); saveLib(); return e;
}
function updateLibCount() { $$('[data-libcount]').forEach(x => x.textContent = lib.length ? lib.length : ''); }
function updateSaveBtn() { $('#saveLib').textContent = editingLibId && lib.some(x => x.id === editingLibId) ? '更新文献库条目' : '存入文献库'; }
const selected = () => lib.filter(e => sel.has(e.id));
const fmtSize = n => (n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : n >= 1024 ? Math.round(n / 1024) + ' KB' : (n || 0) + ' B');

/* ---------- 附件文件名（桌面版） ---------- */
const TOKENS = ['作者', '全部作者', '标题', '主标题', '年份', '来源', '类型'];
function tokenValues(e) {
  const d = e.data || {}, t = T.TYPES[e.type] || { lang: 'zh', label: '' };
  const raw = d.authors || d.reporter || d.organ || d.host || '';
  let first = '', all = '';
  if (t.lang === 'zh' || t.lang === 'ja') { const p = P.parseCNPeople(raw); first = p.list[0] ? p.list[0].name : ''; all = p.list.map(x => x.name).join('、') + (p.etal && p.list.length ? '等' : ''); }
  else { const p = P.parseWesternPeople(raw); first = p.list[0] ? P.surname(p.list[0]) : ''; all = p.list.map(P.surname).join(', '); }
  const title = U.stripBook(d.title || d.name || d.caseName || d.site || d.account || d.abbr || '');
  const mt = title.match(/^(.+?)(?:——|—|：|:\s)/);
  return { 作者: first, 全部作者: all, 标题: title, 主标题: mt && mt[1].length >= 2 ? mt[1] : title, 年份: U.yearOf(d.year || d.date || ''),
    来源: d.journal || d.publisher || d.paper || d.book || d.court || d.school || d.site || d.account || d.app || '', 类型: t.label.replace(/（.*?）/g, '').split('/')[0] };
}
function makeFileName(e, tpl) {
  const v = tokenValues(e);
  const clean = s => String(s || '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').replace(/\s+/g, ' ').trim().slice(0, 80);
  const out = (tpl || S.nameTpl || DEF_SET.nameTpl).replace(/\{([^{}]+)\}/g, (m, k) => (TOKENS.includes(k) ? clean(v[k]) : m))
    .split('/').map(seg => seg.replace(/([_\-\s.])\1+/g, '$1').replace(/^[_\-\s.]+|[_\-\s.]+$/g, '').slice(0, 120)).filter(Boolean).join('/');
  return out || '未命名文献';
}
const libDir = () => (D ? S.libDir || D.files.defaultDir : '');
async function attachFiles(e, paths) {
  let n = 0; const errs = [];
  for (const src of paths) {
    const orig = src.split(/[\\/]/).pop();
    const name = S.renameOnImport !== false ? makeFileName(e) : orig.replace(/\.[^.]+$/, '');
    const r = await D.files.import({ src, dir: libDir(), name, mode: S.importMode || 'copy' });
    if (r.error) errs.push(orig + '：' + r.error); else { e.files.push({ rel: r.rel, orig, size: r.size, t: Date.now() }); unGone(e, r.rel); n++; }
  }
  saveLib(); renderLibrary();
  if (errs.length) toast(`${errs.length} 个文件未能添加：${errs[0]}`); else if (n) toast(`已添加 ${n} 个附件`);
  return n;
}
async function renameFiles(entries) {
  let n = 0;
  for (const e of entries) {
    for (const f of e.files) {
      const r = await D.files.rename({ dir: libDir(), rel: f.rel, name: makeFileName(e) });
      if (!r.error && r.rel !== f.rel) { markGone(e, f.rel); f.rel = r.rel; unGone(e, r.rel); n++; }
    }
    if (e.note && e.note.rel) {
      const r = await D.files.rename({ dir: libDir(), rel: e.note.rel, name: noteName(e) });
      if (!r.error && r.rel !== e.note.rel) { markGone(e, e.note.rel); e.note.rel = r.rel; unGone(e, r.rel); n++; }
    }
  }
  saveLib(); renderLibrary(); return n;
}
/** 记下被删除或改名前的附件路径，供同步合并时识别（最多保留 50 条） */
const markGone = (e, rel) => { e.filesGone = [...(e.filesGone || []).filter(x => x !== rel), rel].slice(-50); };
const unGone = (e, rel) => { if (e.filesGone) { e.filesGone = e.filesGone.filter(x => x !== rel); if (!e.filesGone.length) delete e.filesGone; } };
async function removeAttachment(e, f) {
  if (!(await ask(`把附件“${f.rel.split('/').pop()}”移到${D.platform === 'darwin' ? '废纸篓' : '回收站'}？`))) return;
  await D.files.trash({ dir: libDir(), rel: f.rel });
  e.files = e.files.filter(x => x !== f); markGone(e, f.rel); saveLib(); renderLibrary();
}
async function deleteEntries(list) {
  if (!list.length) return;
  const nf = list.reduce((a, e) => a + (e.files || []).length + (D && e.note && e.note.rel ? 1 : 0), 0);
  const bin = D && D.platform === 'darwin' ? '废纸篓' : '回收站';
  if (!(await ask(`删除 ${list.length} 条文献？` + (nf ? `\n其中的 ${nf} 个附件和笔记文件会移到${bin}，可从${bin}恢复。` : '')))) return;
  if (D) for (const e of list) { for (const f of e.files || []) await D.files.trash({ dir: libDir(), rel: f.rel }); if (e.note && e.note.rel) await D.files.trash({ dir: libDir(), rel: e.note.rel }); }
  const ids = new Set(list.map(e => e.id));
  lib = lib.filter(e => !ids.has(e.id)); ids.forEach(id => { sel.delete(id); openFiles.delete(id); });
  if (ids.has(editingLibId)) { editingLibId = null; updateSaveBtn(); }
  saveLib(); renderLibrary();
}

/* =================== 同步 =================== */
let syncBusy = false, autoTimer = null, libFileMt = 0, libFileTimer = null;
const deviceId = (() => { let d = store.get('deviceId', ''); if (!d) { d = Math.random().toString(36).slice(2, 8); store.set('deviceId', d); } return d; })();
const davAuth = () => SY.basicAuth(S.davUser || '', (D && D.getSecret('davpass')) || '');
const davCfg = () => ({ server: S.davServer, folder: S.davFolder || '法学引注助手', auth: davAuth(), device: deviceId,
  what: { entries: !!S.davEntries, notes: !!S.davEntries && !!S.davNotes, files: !!S.davEntries && !!S.davFiles, settings: !!S.davSettings } });
const davCtx = progress => ({
  request: (method, url, o) => D.request({ url, method, headers: (o && o.headers) || {}, body: o && o.body }),
  upload: (url, rel) => D.files.davUpload({ url, auth: davAuth(), dir: libDir(), rel }),
  download: (url, rel) => D.files.davDownload({ url, auth: davAuth(), dir: libDir(), rel }),
  stat: async rels => (rels.length ? (await D.files.stat({ dir: libDir(), rels })) || {} : {}),
  trash: rel => D.files.trash({ dir: libDir(), rel }),
  progress,
});
function syncInfoText() {
  const i = store.get('syncInfo', null);
  if (!i) return '尚未同步';
  const d = new Date(i.time);
  return (i.ok ? '上次同步：' : '上次同步失败：') + `${d.getMonth() + 1}月${d.getDate()}日 ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` + (i.msg ? ' · ' + i.msg : '');
}
function updateSyncBtn() {
  const b = $('#libSync'); if (!b) return;
  b.hidden = !(D && S.davOn && S.davLink);
  b.title = syncInfoText();
}
async function runSync(manual) {
  if (!D || !S.davOn) return;
  if (!S.davLink || !S.davServer || !S.davUser) { if (manual) { toast('请先在设置中连接 WebDAV'); openSettings('gen'); } return; }
  if (syncBusy) { if (manual) toast('正在同步…'); return; }
  syncBusy = true;
  const btn = $('#libSync'); if (btn) spinOn(btn, '同步中');
  const say = m => { const i = $('#syncInfo'); if (i) i.textContent = m; if (btn) btn.title = m; };
  try {
    if (D.ensureSecret) await D.ensureSecret('davpass');
    const local = { entries: lib, tombs, settings: Object.fromEntries(SYNC_SET_KEYS.map(k => [k, S[k]])), setMt: store.get('setMt', 0) };
    const res = await SY.davSync(davCtx(say), davCfg(), local, store.get('syncState', { last: {} }));
    // 同步期间本机又有修改的，以较新的为准
    const m = S.davEntries ? SY.mergeLibs({ entries: lib, tombs }, { entries: res.entries, tombs: res.tombs }) : { entries: lib, tombs };
    lib = m.entries; lib.forEach(e => { if (!Array.isArray(e.files)) e.files = []; if (!Array.isArray(e.tags)) e.tags = []; }); tombs = m.tombs;
    saveLib({ quiet: true });
    if (res.settings) { SYNC_SET_KEYS.forEach(k => { if (k in res.settings) S[k] = res.settings[k]; }); saveSet(true); store.set('setMt', res.setMt); applyTheme(S.theme); }
    store.set('syncState', res.state);
    const st = res.stats, parts = [];
    if (st.added) parts.push(`新增 ${st.added} 条`); if (st.updated) parts.push(`更新 ${st.updated} 条`); if (st.removed) parts.push(`删除 ${st.removed} 条`);
    if (st.up) parts.push(`上传 ${st.up} 个文件`); if (st.down) parts.push(`下载 ${st.down} 个文件`);
    if (st.conflicts.length) parts.push(`${st.conflicts.length} 个冲突副本`);
    if (st.errors.length) parts.push(`${st.errors.length} 个文件失败`);
    store.set('syncInfo', { time: Date.now(), ok: !st.errors.length, msg: parts.join('，') || '没有变化' });
    if (manual || parts.length) toast('同步完成' + (parts.length ? '：' + parts.join('，') : '，没有变化'));
    if (st.errors.length) console.warn('同步失败的文件', st.errors);
    refreshAll(); renderLibrary();
  } catch (e) {
    store.set('syncInfo', { time: Date.now(), ok: false, msg: e.message });
    if (manual) toast('同步失败：' + e.message);
  }
  syncBusy = false;
  if (btn) spinOff(btn);
  const i = $('#syncInfo'); if (i) i.textContent = syncInfoText();
  updateSyncBtn();
}
function setupAutoSync() {
  clearInterval(autoTimer); autoTimer = null;
  if (!D || !S.davOn || !S.davLink || S.davAuto === 'off') return;
  const min = +S.davAuto; if (min) autoTimer = setInterval(() => runSync(false), min * 60000);
}

/* ---------- 库目录中的数据文件（供同步盘同步） ---------- */
async function libFileWriteRaw() {
  const w = await D.files.libdataWrite({ dir: libDir(), content: SY.libFileBody(lib, tombs) });
  if (w.error) toast('无法写入库目录中的文献库：' + w.error); else libFileMt = w.mtime;
}
/** 读取库目录中的数据文件和同步盘产生的冲突副本，与本机合并后写回 */
async function libFileSync(manual) {
  if (!D || !S.libInFolder) return;
  const r = await D.files.libdataRead({ dir: libDir() });
  if (r.error) { toast('无法读取库目录中的文献库：' + r.error); return; }
  let merged = { entries: lib, tombs }, n = 0;
  if (r.text) { try { merged = SY.mergeLibs(merged, SY.parseLibFile(r.text)); } catch (e) { toast('库目录中的文献库文件无法读取：' + e.message); return; } }
  for (const [name, text] of (await D.files.libdataConflicts({ dir: libDir() })) || []) {
    try { merged = SY.mergeLibs(merged, SY.parseLibFile(text)); await D.files.trash({ dir: libDir(), rel: name }); n++; } catch (e) { /* 忽略无法读取的副本 */ }
  }
  const changed = JSON.stringify(merged.entries) !== JSON.stringify(lib);
  lib = merged.entries; lib.forEach(e => { if (!Array.isArray(e.files)) e.files = []; if (!Array.isArray(e.tags)) e.tags = []; }); tombs = merged.tombs;
  saveLib({ quiet: true, noFile: true });
  await libFileWriteRaw();
  if (changed) renderLibrary();
  if (n) toast(`已合并 ${n} 个同步盘产生的冲突副本`);
  else if (manual) toast(r.text ? '已与库目录中的文献库合并' : '文献库已写入库目录');
}
function scheduleLibFile() {
  if (!D || !S.libInFolder) return;
  clearTimeout(libFileTimer);
  libFileTimer = setTimeout(async () => {
    const r = await D.files.libdataRead({ dir: libDir() });   // 其他设备已更新时先合并，避免覆盖
    if (!r.error && r.mtime && libFileMt && r.mtime !== libFileMt) await libFileSync(); else await libFileWriteRaw();
  }, 800);
}
if (D) window.addEventListener('focus', async () => {
  if (!S.libInFolder) return;
  const r = await D.files.libdataRead({ dir: libDir() });
  if (!r.error && r.mtime && r.mtime !== libFileMt) libFileSync();
});

/* ---------- 列表 ---------- */
let bibCache = null;
function libMatches(e) {
  if (libTag === NO_TAG ? tagsOf(e).length : libTag && !tagsOf(e).includes(libTag)) return false;
  if (!libQuery) return true;
  const q = libQuery.toLowerCase();
  return entryCite(e).plain.toLowerCase().includes(q) || (e.files || []).some(f => f.rel.toLowerCase().includes(q))
    || tagsOf(e).some(t => t.toLowerCase().includes(q)) || String(e.memo || '').toLowerCase().includes(q) || String(e.notePrev || e.noteText || '').toLowerCase().includes(q);
}
function renderTagFilter() {
  const tags = allTags(), box = $('#libTag');
  if (libTag && libTag !== NO_TAG && !tags.some(([t]) => t === libTag)) libTag = '';
  box.innerHTML = '';
  const none = lib.filter(e => !tagsOf(e).length).length;
  box.append(el('option', { value: '' }, '全部标签'), ...tags.map(([t, n]) => el('option', { value: t }, `${t}（${n}）`)), el('option', { value: NO_TAG }, `无标签（${none}）`));
  box.value = libTag; box.hidden = !lib.length;
  const dl = $('#tagList'); dl.innerHTML = ''; tags.forEach(([t]) => dl.append(el('option', { value: t })));
}
function renderLibrary() {
  updateLibCount(); renderTagFilter(); updateSyncBtn();
  const list = $('#libList'); list.innerHTML = '';
  $('#libDup').textContent = dupMode ? '返回列表' : '查找重复';
  if (dupMode) { renderDup(list); $('#libSelBar').hidden = true; $('#libPager').hidden = true; renderBib(); return; }
  for (const id of [...sel]) if (!lib.some(e => e.id === id)) sel.delete(id);
  const shown = lib.filter(e => T.TYPES[e.type] && libMatches(e));
  $('#libStat').textContent = lib.length ? lib.length + ' 条' : '';
  const all = $('#libAll');
  all.checked = shown.length > 0 && shown.every(e => sel.has(e.id));
  all.indeterminate = !all.checked && shown.some(e => sel.has(e.id));
  all.disabled = !shown.length;
  $('#libSelBar').hidden = !sel.size;
  $('#libSelInfo').textContent = `已选 ${sel.size} 条`;
  $$('[data-desktop]').forEach(b => { b.hidden = !D; });
  if (!lib.length) list.append(el('div', { class: 'empty' }, icon('books'), '还没有文献。单个引注、批量引注的结果可存入这里。'));
  else if (!shown.length) list.append(el('div', { class: 'empty', text: '没有匹配的文献。' }));
  const want = shown.filter(e => openFiles.has(e.id)).flatMap(e => e.files.map(f => f.rel));
  let exists = {};
  if (D && want.length) {
    const r = D.files.exists({ dir: libDir(), rels: want });
    if (r && typeof r.then === 'function') {   // Tauri：异步检查，结果变化时再刷新
      exists = existsCache;
      const key = libDir() + '|' + want.join('|');
      if (key !== existsKey) { existsKey = key; r.then(m => { existsCache = m || {}; if (want.some(x => existsCache[x] !== exists[x])) renderLibrary(); }); }
    } else exists = r || {};
  }
  if (D) checkNotes(shown);
  $('#libGroup').value = libGroup;
  // 先排出整份列表（分组标题 + 条目；折叠的组只有标题），再按条目数分页
  const units = [];
  const groups = libGroups(shown);
  if (!groups) shown.forEach(e => units.push({ e }));
  else for (const [key, name, items] of groups) {
    const fk = libGroup + ':' + key, folded = libFold.has(fk);
    units.push({ head: { fk, name, items, folded } });
    if (!folded) items.forEach(e => units.push({ e, fk }));
  }
  const nItems = units.filter(u => u.e).length, size = libPageSize || Infinity;
  const pages = Math.max(1, Math.ceil(nItems / size));
  if (libPage >= pages) libPage = pages - 1;
  const from = libPage * size, to = from + size;
  let idx = 0, lastHead = null, shownHead = null;
  const headRow = (h, cont) => {
    const gcb = el('input', { type: 'checkbox', class: 'chk', 'aria-label': '选择“' + h.name + '”中的全部文献', onchange: ev => { for (const e of h.items) { if (ev.target.checked) sel.add(e.id); else sel.delete(e.id); } renderLibrary(); } });
    gcb.checked = h.items.every(e => sel.has(e.id)); gcb.indeterminate = !gcb.checked && h.items.some(e => sel.has(e.id));
    const toggle = () => { if (libFold.has(h.fk)) libFold.delete(h.fk); else libFold.add(h.fk); store.set('libFold', [...libFold]); renderLibrary(); };
    return el('div', { class: 'lib-group' + (h.folded ? ' folded' : '') }, gcb,
      el('button', { class: 'gname', 'aria-expanded': String(!h.folded), onclick: toggle }, h.name, el('span', { class: 'count' }, String(h.items.length)), cont ? el('span', { class: 'cont' }, '（续）') : null));
  };
  for (let i = 0; i < units.length; i++) {
    const u = units[i];
    if (u.head) {
      lastHead = u.head;
      // 折叠的组：标题放在其后第一个条目所在的页（没有后续条目时放在最后一页）
      if (u.head.folded) { const onPage = (idx >= from && idx < to) || (idx >= nItems && libPage === pages - 1); if (onPage) list.append(headRow(u.head)); }
      continue;
    }
    if (idx >= from && idx < to) {
      if (lastHead && shownHead !== lastHead) { list.append(headRow(lastHead, idx > 0 && idx === from && units[i - 1] && !units[i - 1].head)); shownHead = lastHead; }
      list.append(libRow(u.e, exists));
    }
    idx++;
  }
  renderPager(pages, nItems);
  renderBib();
}
function renderPager(pages, n) {
  const box = $('#libPager'); box.innerHTML = '';
  box.hidden = dupMode || n <= 20;
  if (box.hidden) return;
  const go = p => { libPage = p; renderLibrary(); $('#libList').scrollIntoView({ block: 'start', behavior: 'smooth' }); };
  const sizeSel = el('select', { class: 'sm', 'aria-label': '每页条数', onchange: ev => { libPageSize = +ev.target.value; store.set('libPageSize', libPageSize); libPage = 0; renderLibrary(); } },
    [[20, '每页 20 条'], [50, '每页 50 条'], [100, '每页 100 条'], [0, '全部显示']].map(([v, l]) => el('option', { value: v }, l)));
  sizeSel.value = String(libPageSize);
  if (pages > 1) box.append(
    el('button', { class: 'btn ghost sm', disabled: libPage === 0, onclick: () => go(0) }, '首页'),
    el('button', { class: 'btn ghost sm', disabled: libPage === 0, onclick: () => go(libPage - 1) }, '上一页'),
    el('span', { class: 'pg-info' }, `第 ${libPage + 1} / ${pages} 页`),
    el('button', { class: 'btn ghost sm', disabled: libPage >= pages - 1, onclick: () => go(libPage + 1) }, '下一页'),
    el('button', { class: 'btn ghost sm', disabled: libPage >= pages - 1, onclick: () => go(pages - 1) }, '末页'));
  box.append(el('span', { class: 'muted' }, `共 ${n} 条`), sizeSel);
}
/** 文献库分类显示：按文献类别（著作、论文……）或语种分组；不分类时返回 null */
const LIB_LANGS = [['zh', '中文文献'], ['en', '英文文献'], ['ja', '日文文献'], ['other', '其他外文文献']];
const LIB_CATS = ['book', 'article', 'web', 'law', 'case', 'other'];
function libGroups(shown) {
  if (!libGroup || !shown.length) return null;
  const by = new Map();
  const keyOf = e => { const t = T.TYPES[e.type]; return libGroup === 'cat' ? (LIB_CATS.includes(t.cat) ? t.cat : 'other') : (['zh', 'en', 'ja'].includes(t.lang) ? t.lang : 'other'); };
  for (const e of shown) { const k = keyOf(e); if (!by.has(k)) by.set(k, []); by.get(k).push(e); }
  if (libGroup === 'cat') return LIB_CATS.filter(k => by.has(k)).map(k => [k, X.CAT_LABEL[k], by.get(k)]);
  return LIB_LANGS.filter(([k]) => by.has(k)).map(([k, n]) => [k, n, by.get(k)]);
}
/** 一条文献的引注；没有识别的条目用原文 */
const entryCite = e => { if (!e.src) return T.formatCitation(e.type, e.data, opts()); const t = X.stripNumber(e.src).body; return { text: t, plain: t, html: U.escHTML(t), warns: [] }; };
function libRow(e, exists) {
  const r = entryCite(e);
  const cb = el('input', { type: 'checkbox', class: 'chk', checked: sel.has(e.id), 'aria-label': '选择这条文献', onchange: ev => { if (ev.target.checked) sel.add(e.id); else sel.delete(e.id); renderLibrary(); } });
  const meta = el('div', { class: 'meta' }, el('span', { class: 'badge' + (e.src ? ' orange' : '') }, e.src ? '未识别' : T.TYPES[e.type].label),
    tagsOf(e).map(t => el('button', { class: 'tag' + (t === libTag ? ' on' : ''), title: '只看这个标签', onclick: () => { libTag = t === libTag ? '' : t; libPage = 0; sel.clear(); renderLibrary(); } }, t)));
  if (D) meta.append(el('button', { class: 'badge' + (e.files.length ? ' blue' : ''), style: 'border:0;cursor:pointer', onclick: () => { if (openFiles.has(e.id)) openFiles.delete(e.id); else openFiles.add(e.id); renderLibrary(); } }, icon('clip'), e.files.length ? `附件 ${e.files.length}` : '添加附件'));
  const acts = el('div', { class: 'acts' },
    el('button', { class: 'btn ghost sm', onclick: () => { if (openMeta.has(e.id)) openMeta.delete(e.id); else openMeta.add(e.id); renderLibrary(); } }, '标签'),
    el('button', { class: 'btn ghost sm' + (noteMissing(e) ? ' note-missing' : hasNote(e) ? ' has-note' : ''), title: noteMissing(e) ? '笔记文件已不在库目录中' : hasNote(e) ? '打开笔记' : '新建笔记', onclick: () => openNote(e) }, noteMissing(e) ? '笔记（文件缺失）' : hasNote(e) ? '笔记 ●' : '笔记'),
    ...(D && S.noteOpen === 'system' && hasNote(e) && !noteMissing(e) ? [el('button', { class: 'btn ghost sm danger icon-x', title: '删除笔记', 'aria-label': '删除笔记', onclick: () => deleteNote(e) }, '×')] : []),
    el('button', { class: 'btn ghost sm', onclick: () => copyRich(r.html, r.plain) }, '复制'),
    el('button', { class: 'btn ghost sm', onclick: () => loadIntoForm(e.type, e.data, e.src || '', e.id) }, '编辑'),
    el('button', { class: 'btn ghost sm danger', onclick: () => deleteEntries([e]) }, '删除'));
  const prev = noteMissing(e) ? '' : notePreview(e);
  const body = el('div', { style: 'min-width:0' }, el('div', { class: 't', html: r.html }), e.src ? el('div', { class: 'memo src', text: '以上为原文，没有拆分字段；点“编辑”补全后即可按格式输出' }) : null, prev && !openNotes.has(e.id) ? el('div', { class: 'memo', text: prev }) : null, meta, acts);
  if (openMeta.has(e.id)) body.append(metaPanel(e));
  if (openNotes.has(e.id)) body.append(notePanel(e));
  if (D && openFiles.has(e.id)) body.append(filesPanel(e, exists));
  const row = el('div', { class: 'row lib-row' + (sel.has(e.id) ? ' sel' : '') }, el('div', { class: 'cb' }, cb), body);
  if (D) {
    row.setAttribute('data-drop', '');
    row.addEventListener('desktop-drop', async ev => { const paths = ev.detail.paths || []; if (paths.length) { openFiles.add(e.id); await attachFiles(e, paths); } });
    row.addEventListener('dragover', ev => { if ([...ev.dataTransfer.types].includes('Files')) { ev.preventDefault(); row.classList.add('drop'); } });
    row.addEventListener('dragleave', () => row.classList.remove('drop'));
    row.addEventListener('drop', async ev => {
      ev.preventDefault(); row.classList.remove('drop');
      const paths = [...ev.dataTransfer.files].map(f => D.pathForFile(f)).filter(Boolean);
      if (paths.length) { openFiles.add(e.id); await attachFiles(e, paths); }
    });
  }
  return row;
}
function metaPanel(e) {
  const tagIn = el('input', { type: 'text', list: 'tagList', placeholder: '多个标签用逗号分隔，如：毕业论文，行政法', spellcheck: 'false' }); tagIn.value = tagsOf(e).join('，');
  const save = () => { e.tags = [...new Set(tagIn.value.split(/[,，;；、\n]+/).map(x => x.trim()).filter(Boolean))]; saveLib(); };
  tagIn.onchange = save;
  tagIn.onkeydown = ev => { if (ev.key === 'Enter') { save(); openMeta.delete(e.id); renderLibrary(); } };
  return el('div', { class: 'meta-panel' },
    el('label', {}, el('span', { class: 'lab' }, '标签'), tagIn),
    el('div', { class: 'btns' }, el('button', { class: 'btn tinted sm', onclick: () => { save(); openMeta.delete(e.id); renderLibrary(); } }, '完成')));
}

/* ---------- 笔记（Markdown）：桌面版为库目录中的 .md 文件，网页版保存在文献库中 ---------- */
const openNotes = new Set();          // 在本程序中展开编辑的笔记
const extNotes = new Set();           // 用外部应用打开过的笔记（回到本程序时刷新摘要）
const hasNote = e => !!((e.note && e.note.rel) || e.noteText || e.memo);
const noteName = e => (S.noteDir || '笔记') + '/' + makeFileName(e);
function noteSummary(md) {
  return String(md || '').split(/\n/).map(l => l.trim()).filter(l => l && !/^#{1,6}\s|^>\s?|^---+$/.test(l)).map(l => l.replace(/^(?:[-*+]|\d+[.)])\s+/, '')).join('；').replace(/[*_`]/g, '').slice(0, 160);
}
const notePreview = e => e.notePrev || noteSummary(e.noteText) || e.memo || '';
// 桌面版：笔记文件是否还在库目录中（异步检查，结果变化时刷新列表）
let noteExist = {}, noteExistKey = '';
const noteMissing = e => !!(D && e.note && e.note.rel && noteExist[e.note.rel] === false);
function checkNotes(shown) {
  const rels = shown.filter(e => e.note && e.note.rel).map(e => e.note.rel);
  const key = libDir() + '|' + rels.join('|');
  if (!rels.length || key === noteExistKey) return;
  noteExistKey = key;
  Promise.resolve(D.files.exists({ dir: libDir(), rels })).then(m => {
    const old = noteExist; noteExist = m || {};
    if (rels.some(r => old[r] !== noteExist[r])) renderLibrary();
  });
}
/** 删除笔记：笔记文件移到废纸篓 / 回收站，并去掉条目上的笔记记录 */
async function deleteNote(e) {
  const bin = D && D.platform === 'darwin' ? '废纸篓' : '回收站';
  const file = D && e.note && e.note.rel && !noteMissing(e);
  if (!(await ask('删除这条文献的笔记？' + (file ? `\n笔记文件会移到${bin}，可从${bin}恢复。` : '')))) return;
  if (D && e.note && e.note.rel) { if (file) await D.files.trash({ dir: libDir(), rel: e.note.rel }); markGone(e, e.note.rel); }
  delete e.note; delete e.notePrev; delete e.noteText; delete e.memo;
  openNotes.delete(e.id); extNotes.delete(e.id); noteExistKey = '';
  saveLib(); renderLibrary(); toast('笔记已删除');
}
function noteTemplate(e) {
  const r = T.formatCitation(e.type, e.data, opts());
  const title = U.stripBook(e.data.title || e.data.name || e.data.caseName || '') || '笔记';
  return `# ${title}\n\n> ${r.plain}\n\n` + (e.memo ? e.memo + '\n' : '');
}
async function ensureNoteFile(e) {
  if (e.note && e.note.rel && noteMissing(e)) {   // 文件已被删除：按原路径重新创建
    const w = await D.files.noteWrite({ dir: libDir(), rel: e.note.rel, content: noteTemplate(e) });
    if (w.error) { toast('无法创建笔记：' + w.error); return null; }
    noteExist[e.note.rel] = true; return e.note.rel;
  }
  if (e.note && e.note.rel) return e.note.rel;
  const r = await D.files.noteCreate({ dir: libDir(), name: noteName(e), content: e.noteText || noteTemplate(e) });
  if (r.error) { toast('无法创建笔记：' + r.error); return null; }
  e.note = { rel: r.rel }; unGone(e, r.rel); e.notePrev = noteSummary(e.noteText || noteTemplate(e)); delete e.memo; delete e.noteText; saveLib();
  return r.rel;
}
async function openNote(e) {
  if (D && S.noteOpen === 'system' && !noteMissing(e)) {
    const rel = await ensureNoteFile(e); if (!rel) return;
    const err = await D.files.open({ dir: libDir(), rel });
    if (err) toast('无法打开：' + err); else extNotes.add(e.id);
    renderLibrary(); return;
  }
  if (openNotes.has(e.id)) openNotes.delete(e.id); else openNotes.add(e.id);
  renderLibrary();
}
/** 极简 Markdown 预览：标题、引用、列表、粗体、斜体、行内代码、链接 */
function mdHTML(md) {
  const inline = t => esc(t).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>').replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
  const out = []; let list = null;
  const close = () => { if (list) { out.push('</' + list + '>'); list = null; } };
  for (const line of String(md || '').split(/\n/)) {
    let m;
    if ((m = line.match(/^(#{1,6})\s+(.*)$/))) { close(); out.push(`<h${Math.min(6, m[1].length + 2)}>${inline(m[2])}</h${Math.min(6, m[1].length + 2)}>`); }
    else if ((m = line.match(/^\s*[-*+]\s+(.*)$/))) { if (list !== 'ul') { close(); out.push('<ul>'); list = 'ul'; } out.push('<li>' + inline(m[1]) + '</li>'); }
    else if ((m = line.match(/^\s*\d+[.)]\s+(.*)$/))) { if (list !== 'ol') { close(); out.push('<ol>'); list = 'ol'; } out.push('<li>' + inline(m[1]) + '</li>'); }
    else if ((m = line.match(/^>\s?(.*)$/))) { close(); out.push('<blockquote>' + inline(m[1]) + '</blockquote>'); }
    else if (!line.trim()) close();
    else { close(); out.push('<p>' + inline(line) + '</p>'); }
  }
  close();
  return out.join('');
}
function notePanel(e) {
  const ta = el('textarea', { class: 'note-ta', rows: 9, spellcheck: 'false', placeholder: '用 Markdown 写笔记：# 标题、- 列表、**加粗**、> 引用' });
  const view = el('div', { class: 'note-view' });
  const state = el('span', { class: 'muted tiny' });
  let timer = null, loaded = false, mode = 'edit';
  const save = async () => {
    clearTimeout(timer); timer = null;
    const text = ta.value;
    if (D) {
      const rel = (e.note && e.note.rel) || await ensureNoteFile(e); if (!rel) return;
      const r = await D.files.noteWrite({ dir: libDir(), rel, content: text });
      state.textContent = r.error ? '保存失败：' + r.error : '已保存';
    } else { e.noteText = text; delete e.memo; state.textContent = '已保存'; }
    e.notePrev = noteSummary(text); saveLib();
  };
  ta.oninput = () => { state.textContent = '正在编辑…'; clearTimeout(timer); timer = setTimeout(save, 600); };
  ta.onkeydown = ev => { if ((ev.metaKey || ev.ctrlKey) && ev.key === 's') { ev.preventDefault(); save(); } };
  const toggle = el('button', { class: 'btn ghost sm', onclick: () => { mode = mode === 'edit' ? 'view' : 'edit'; ta.hidden = mode !== 'edit'; view.hidden = mode === 'edit'; view.innerHTML = mdHTML(ta.value); toggle.textContent = mode === 'edit' ? '预览' : '编辑'; } }, '预览');
  view.hidden = true;
  (async () => {
    if (D && e.note && e.note.rel) {
      try { ta.value = await D.files.noteRead({ dir: libDir(), rel: e.note.rel }); }
      catch (err) { ta.value = noteTemplate(e); state.textContent = String(err).includes('不存在') ? '笔记文件已被删除：编辑后会重新创建，或点“删除笔记”去掉这条记录' : String(err); }
    } else ta.value = e.noteText || noteTemplate(e);
    loaded = true; if (!ta.value.trim()) ta.value = noteTemplate(e);
  })();
  const btns = [toggle];
  if (D) btns.push(
    el('button', { class: 'btn ghost sm', onclick: async () => { if (timer) await save(); const rel = await ensureNoteFile(e); if (!rel) return; await save(); const err = await D.files.open({ dir: libDir(), rel }); if (err) toast('无法打开：' + err); else { extNotes.add(e.id); openNotes.delete(e.id); renderLibrary(); } } }, '用默认应用打开'),
    el('button', { class: 'btn ghost sm', onclick: async () => { const rel = await ensureNoteFile(e); if (rel) D.files.reveal({ dir: libDir(), rel }); } }, D.platform === 'darwin' ? '在访达中显示' : '在文件夹中显示'));
  if (hasNote(e)) btns.push(el('button', { class: 'btn ghost sm danger', onclick: () => { clearTimeout(timer); timer = null; deleteNote(e); } }, '删除笔记'));
  return el('div', { class: 'note-panel' }, ta, view,
    el('div', { class: 'btns' }, el('button', { class: 'btn tinted sm', onclick: async () => { if (loaded && timer) await save(); openNotes.delete(e.id); renderLibrary(); } }, '完成'), ...btns, el('span', { class: 'spacer' }), state));
}
// 用外部应用编辑后回到本程序：刷新笔记摘要
window.addEventListener('focus', async () => {
  if (D && $('#pg-lib').classList.contains('on')) { noteExistKey = ''; renderLibrary(); }   // 在访达中删除了笔记文件等情况
  if (!D || !extNotes.size) return;
  let changed = false;
  for (const id of extNotes) {
    const e = lib.find(x => x.id === id); if (!e || !e.note) continue;
    try { const p = noteSummary(await D.files.noteRead({ dir: libDir(), rel: e.note.rel })); if (p !== e.notePrev) { e.notePrev = p; changed = true; } } catch (err) { /* 忽略 */ }
  }
  if (changed) { saveLib(); renderLibrary(); }
});

/* ---------- 查找与合并重复条目 ---------- */
const normTitle = s => String(s || '').toLowerCase().replace(/<[^>]+>/g, '').replace(/[\s\p{P}\p{S}]/gu, '');
function findDups() {
  const items = lib.filter(e => T.TYPES[e.type]).map(e => {
    const raw = U.stripBook(e.data.title || e.data.name || e.data.caseName || '');
    const main = raw.split(/——|—|：|:\s|\?\s|？/)[0];
    const au = normTitle(String(e.data.authors || '').split(/[、,，;；&]|\sand\s/)[0]);
    return { e, t: normTitle(raw), m: normTitle(main), au, y: U.yearOf(e.data.year || e.data.date || '') };
  }).filter(x => x.t.length >= 4);
  const parent = new Map(items.map(x => [x.e.id, x.e.id]));
  const find = id => { while (parent.get(id) !== id) { parent.set(id, parent.get(parent.get(id))); id = parent.get(id); } return id; };
  const blocks = new Map();
  items.forEach(x => { const k = x.t.slice(0, 4); if (!blocks.has(k)) blocks.set(k, []); blocks.get(k).push(x); });
  for (const b of blocks.values()) for (let i = 0; i < b.length; i++) for (let j = i + 1; j < b.length; j++) {
    const a = b[i], c = b[j];
    const sameMain = a.m.length >= 4 && a.m === c.m && a.au && a.au === c.au;   // 一条有副标题、一条没有
    if ((a.t === c.t || sameMain || ON.sim(a.t, c.t) >= 0.9) && (!a.y || !c.y || a.y === c.y)) parent.set(find(a.e.id), find(c.e.id));
  }
  const groups = new Map();
  items.forEach(x => { const r = find(x.e.id); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(x.e); });
  return [...groups.values()].filter(g => g.length > 1);
}
const fullness = e => Object.values(e.data || {}).filter(v => U.clean(String(v || ''))).length + (e.files || []).length + (hasNote(e) ? 1 : 0);
const pickBase = g => g.slice().sort((a, b) => fullness(b) - fullness(a) || (a.t || 0) - (b.t || 0))[0];
function mergeEntries(g) {
  const base = pickBase(g);
  for (const e of g) {
    if (e === base) continue;
    for (const [k, v] of Object.entries(e.data || {})) if (U.clean(String(v || '')) && !U.clean(String(base.data[k] || ''))) base.data[k] = v;
    base.files.push(...(e.files || []));
    tagsOf(e).forEach(t => addTag(base, t));
    if (e.memo && e.memo !== base.memo) base.memo = [base.memo, e.memo].filter(Boolean).join('\n');
    if (!base.note && e.note) { base.note = e.note; base.notePrev = e.notePrev; }
    if (e.noteText) base.noteText = [base.noteText, e.noteText].filter(Boolean).join('\n\n');
    if (!base.doi && e.doi) base.doi = e.doi;
  }
  const gone = new Set(g.filter(e => e !== base).map(e => e.id));
  lib = lib.filter(e => !gone.has(e.id)); gone.forEach(id => { sel.delete(id); openFiles.delete(id); openMeta.delete(id); openNotes.delete(id); });
  if (gone.has(editingLibId)) { editingLibId = null; updateSaveBtn(); }
  saveLib(); renderLibrary(); toast(`已合并为 1 条`);
}
function renderDup(list) {
  const groups = findDups();
  list.append(el('div', { class: 'dup-head' }, groups.length ? `找到 ${groups.length} 组可能重复的文献（标题相同或高度相似，或作者与主标题相同，且年份一致）。合并时保留信息最完整的一条，并补入其他条目的空缺信息、附件、标签和备注。` : '没有发现重复的文献。'));
  for (const g of groups) {
    const base = pickBase(g);
    list.append(el('div', { class: 'dup-group' },
      g.map(e => el('div', { class: 'dup-item' + (e === base ? ' base' : '') },
        el('div', { class: 't', html: T.formatCitation(e.type, e.data, opts()).html }),
        el('div', { class: 'meta' }, el('span', { class: 'badge' + (e === base ? ' green' : '') }, e === base ? '保留' : '并入'), el('span', { class: 'badge' }, T.TYPES[e.type].label),
          e.files.length ? el('span', { class: 'badge blue' }, `附件 ${e.files.length}`) : null, tagsOf(e).map(t => el('span', { class: 'tag' }, t))))),
      el('div', { class: 'btns' }, el('button', { class: 'btn tinted sm', onclick: async () => { if (await ask(`把这 ${g.length} 条合并为 1 条？`)) mergeEntries(g); } }, '合并这一组'))));
  }
}

/* ---------- 联网补全选中的条目 ---------- */
async function checkSelected() {
  const list = selected().filter(e => /article|book|chapter|thesis/.test(e.type));
  const skipped = sel.size - list.length;
  if (!list.length) return toast('联网补全适用于图书、论文和学位论文');
  const btn = $('#selCheck'); spinOn(btn, '补全中');
  let done = 0, filled = 0, miss = 0, fail = 0;
  await pool(list, 2, async e => {
    try {
      const r = await ON.verify({ type: e.type, data: Object.assign({}, e.data), conf: 'mid', notes: [], doi: e.doi });
      if (r.checked && r.type === e.type) {
        const before = JSON.stringify(e.data); e.data = r.data; if (r.doi) e.doi = r.doi;
        if (JSON.stringify(e.data) !== before) filled++;
      } else if ((r.notes || []).some(n => /未能联网/.test(n))) fail++; else miss++;
    } catch (x) { fail++; }
    done++; $('#libSelInfo').textContent = `联网补全 ${done}/${list.length}`;
  });
  spinOff(btn); saveLib(); renderLibrary();
  toast(`补全了 ${filled} 条` + (list.length - filled - miss - fail ? `，${list.length - filled - miss - fail} 条信息一致` : '') + (miss ? `，${miss} 条没有可靠匹配` : '') + (fail ? `，${fail} 条查询失败` : '') + (skipped ? `；跳过 ${skipped} 条法规、案例等` : ''));
}

function filesPanel(e, exists) {
  const box = el('div', { class: 'files' });
  for (const f of e.files) {
    const ok = exists[f.rel] !== false;
    box.append(el('div', { class: 'file' + (ok ? '' : ' missing') }, icon('doc'),
      el('button', { class: 'fname-btn', title: ok ? f.rel : '文件不在本地库目录中', onclick: async () => { const err = await D.files.open({ dir: libDir(), rel: f.rel }); if (err) toast('无法打开：' + err); } }, f.rel.split('/').pop()),
      el('span', { class: 'muted tiny' }, ok ? fmtSize(f.size) : '文件不存在'),
      el('span', { class: 'spacer' }),
      ok ? el('button', { class: 'btn ghost sm', onclick: () => D.files.reveal({ dir: libDir(), rel: f.rel }) }, D.platform === 'darwin' ? '在访达中显示' : '在文件夹中显示') : null,
      el('button', { class: 'btn ghost sm danger', onclick: () => removeAttachment(e, f) }, '移除')));
  }
  box.append(el('div', { class: 'file-add' },
    el('button', { class: 'btn tinted sm', onclick: async () => { const ps = await D.files.chooseFiles(); if (ps && ps.length) await attachFiles(e, ps); } }, '添加文件…'),
    e.files.length ? el('button', { class: 'btn ghost sm', onclick: async () => { const n = await renameFiles([e]); toast(n ? `已重命名 ${n} 个附件` : '文件名已符合当前格式'); } }, '按格式重命名') : null,
    el('span', { class: 'muted tiny' }, '也可以把文件拖到这条文献上')));
  return box;
}
/* ---------- 参考文献（第22条）：跟随选择；未选择时跟随当前筛选 ---------- */
const bibSrc = () => (sel.size ? selected() : lib.filter(e => T.TYPES[e.type] && libMatches(e)));
/** 分组标题样式：示例随分组方式变化 */
function headOpts() {
  const ex = { lang: ['中文文献'], cat: ['著作'], catlang: ['著作', '中文文献'], langcat: ['中文文献', '著作'], flat: ['中文论文'] }[S.bibGroup] || ['中文文献'];
  const plain = ex.join(' › '), cn = '一、' + ex[0] + (ex[1] ? ' › （一）' + ex[1] : '');
  return [['plain', plain], ['cn', cn], ['none', '不显示']];
}
function renderBibOpts() {
  const box = $('#bibOpts'); box.innerHTML = '';
  const pick = (k, label, choices, hide) => {
    if (hide) return null;
    const cur = String(S[k]);
    return el('label', { class: 'opt' }, el('span', {}, label), el('select', { class: 'sm', onchange: ev => { S[k] = ev.target.value; saveSet(); renderBib(); } },
      choices.map(([v, t]) => el('option', { value: v, selected: cur === v }, t))));
  };
  box.append(...[
    pick('bibGroup', '分组', [['lang', '按语种'], ['cat', '按文献类别'], ['catlang', '按类别，再按语种'], ['langcat', '按语种，再按类别'], ['flat', '语种＋类别（平铺）'], ['none', '不分组']]),
    pick('bibSort', '排序', [['name', '作者拼音 / 字母'], ['year', '发表时间']]),
    pick('bibNum', '编号', E.NUM_STYLES),
    pick('bibRestart', '编号方式', S.bibGroup === 'catlang' || S.bibGroup === 'langcat'
      ? [['0', '连续编号'], ['top', '每个一级分组重新编号'], ['inner', '每个最小分组重新编号']]
      : [['0', '连续编号'], ['top', '每组重新编号']], S.bibNum === 'none' || S.bibGroup === 'none'),
    pick('bibHead', '分组标题', headOpts(), S.bibGroup === 'none')].filter(Boolean));
  if (S.bibNum !== 'none') {
    const preview = el('span', { class: 'num-preview' });
    const showPrev = () => { preview.textContent = '示例：' + [1, 2, 3].map(n => E.numMark(n + Math.max(0, (+S.bibNumStart || 1) - 1), S.bibNum, numCfg())).join('  '); };
    const row = el('div', { class: 'num-custom' });
    if (S.bibNum === 'custom') {
      const fmtIn = el('input', { type: 'text', class: 'sm', spellcheck: 'false', 'aria-label': '编号格式', oninput: e => { S.bibNumFmt = e.target.value; saveSet(); showPrev(); renderBibBody(); } }); fmtIn.value = numCfg().fmt;
      row.append(el('label', { class: 'opt' }, el('span', {}, '编号格式'), fmtIn),
        el('label', { class: 'opt' }, el('span', {}, '数字样式'), el('select', { class: 'sm', onchange: e => { S.bibNumDigits = e.target.value; saveSet(); showPrev(); renderBibBody(); } },
          E.DIGIT_STYLES.map(([v, t]) => el('option', { value: v, selected: v === numCfg().digits }, t)))));
    }
    const startIn = el('input', { type: 'number', min: 1, class: 'sm num-start', 'aria-label': '起始编号', oninput: e => { S.bibNumStart = Math.max(1, parseInt(e.target.value, 10) || 1); saveSet(); showPrev(); renderBibBody(); } }); startIn.value = S.bibNumStart || 1;
    row.append(el('label', { class: 'opt' }, el('span', {}, '起始编号'), startIn), preview);
    if (S.bibNum === 'custom') row.append(el('span', { class: 'muted tiny' }, '# 代表序号，如“［#］”“第#条”“#）”'));
    showPrev(); box.append(row);
  }
}
function renderBib() { renderBibOpts(); renderBibBody(); }
const numCfg = () => ({ fmt: S.bibNumFmt == null ? '[#]' : S.bibNumFmt, digits: S.bibNumDigits || 'arabic' });
function renderBibBody() {
  const src = bibSrc();
  $('#bibScope').textContent = !lib.length ? '' : sel.size ? `已选 ${sel.size} 条` : libTag || libQuery ? `筛选出 ${src.length} 条` : `全部 ${lib.length} 条`;
  const box = $('#bibOut'); box.innerHTML = '';
  if (!src.length) { box.append(el('div', { class: 'muted small', text: lib.length ? '没有符合条件的文献。' : '文献库为空。' })); bibCache = null; return; }
  const g = X.bibliography(src, Object.assign(opts(), { bibGroup: S.bibGroup, bibSort: S.bibSort }));
  const two = S.bibGroup === 'catlang' || S.bibGroup === 'langcat';
  const restart = S.bibRestart === 'inner' && two ? 'inner' : S.bibRestart && S.bibRestart !== '0' ? 'top' : '';
  const secs = E.layoutBib(g, { num: S.bibNum, restart, heading: S.bibHead, start: S.bibNumStart, custom: numCfg() });
  for (const sec of secs) {
    if (sec.title) box.append(el('h4', { text: sec.title }));
    if (sec.sub) box.append(el('h5', { text: sec.sub }));
    sec.items.forEach(it => box.append(el('p', { class: it.mark ? 'num' : '' }, it.mark ? el('span', { class: 'mk', text: it.mark }) : null, el('span', { html: U.toHTML(it.text) }))));
  }
  bibCache = { secs, entries: src };
}
function exportBib(fmt) {
  if (!bibCache) return toast('没有可导出的文献');
  const { secs, entries } = bibCache;
  if (fmt === 'docx') saveDocx('参考文献.docx', E.bibParas(secs, '参考文献'), '参考文献');
  else if (fmt === 'txt') download('参考文献.txt', '\ufeff' + E.bibText(secs) + '\n', 'text/plain;charset=utf-8');
  else if (fmt === 'md') download('参考文献.md', E.bibMarkdown(secs, '参考文献'), 'text/markdown;charset=utf-8');
  else if (fmt === 'ris') download('参考文献.ris', E.toRIS(entries), 'application/x-research-info-systems');
  else if (fmt === 'bib') download('参考文献.bib', E.toBibTeX(entries), 'application/x-bibtex');
}
const bibMenu = $('#bibMenu');
const closeMenu = () => { bibMenu.classList.remove('on'); $('#bibExp').setAttribute('aria-expanded', 'false'); };
$('#bibExp').onclick = ev => { ev.stopPropagation(); const on = !bibMenu.classList.contains('on'); bibMenu.classList.toggle('on', on); $('#bibExp').setAttribute('aria-expanded', String(on)); };
$$('#bibExpPop button').forEach(b => b.onclick = () => { closeMenu(); exportBib(b.dataset.fmt); });
document.addEventListener('click', ev => { if (!bibMenu.contains(ev.target)) closeMenu(); });
document.addEventListener('keydown', ev => { if (ev.key === 'Escape') closeMenu(); });
$('#libTag').onchange = ev => { libTag = ev.target.value; libPage = 0; sel.clear(); renderLibrary(); };
$('#libGroup').onchange = ev => { libGroup = ev.target.value; libPage = 0; store.set('libGroup', libGroup); renderLibrary(); };
$('#libDup').onclick = () => { dupMode = !dupMode; renderLibrary(); };
$('#selTag').onclick = () => {
  const t = $('#selTagIn').value.trim(); if (!t) return toast('请先输入标签名');
  selected().forEach(e => addTag(e, t)); saveLib(); $('#selTagIn').value = ''; renderLibrary(); toast(`已给 ${sel.size} 条加上标签“${t}”`);
};
$('#selTagIn').onkeydown = ev => { if (ev.key === 'Enter') $('#selTag').click(); };
$('#selCheck').onclick = checkSelected;
$('#libSearch').oninput = e => { libQuery = e.target.value.trim(); libPage = 0; renderLibrary(); };
$('#libAll').onchange = e => { const shown = lib.filter(x => T.TYPES[x.type] && libMatches(x)); shown.forEach(x => (e.target.checked ? sel.add(x.id) : sel.delete(x.id))); renderLibrary(); };
$('#selNone').onclick = () => { sel.clear(); renderLibrary(); };
$('#selCopy').onclick = () => { const rs = selected().map(entryCite); copyRich(rs.map(r => '<p>' + r.html + '</p>').join(''), rs.map(r => r.plain).join('\n')); };
$('#selExport').onclick = () => download(`法学引注助手-文献库-${sel.size}条.json`, JSON.stringify({ app: 'legal-citation-helper', version: 2, items: selected() }, null, 2), 'application/json');
$('#selDelete').onclick = () => deleteEntries(selected());
$('#selRename').onclick = async () => { const list = selected().filter(e => e.files.length); if (!list.length) return toast('选中的文献没有附件'); const n = await renameFiles(list); toast(n ? `已重命名 ${n} 个附件` : '文件名已符合当前格式'); };
$('#bibCopy').onclick = () => bibCache ? copyRich(E.bibHTML(bibCache.secs), E.bibText(bibCache.secs)) : toast('没有可复制的文献');
$('#libSync').onclick = () => runSync(true);
$('#libExportAll').onclick = () => download('法学引注助手-文献库.json', JSON.stringify({ app: 'legal-citation-helper', version: 2, items: lib }, null, 2), 'application/json');
$('#libImport').onchange = async e => {
  const f = e.target.files[0]; if (!f) return;
  try {
    const j = JSON.parse(await f.text()); let n = 0;
    (Array.isArray(j) ? j : j.items || []).forEach(x => {
      if (!x || !T.TYPES[x.type]) return;
      const en = addToLib(x.type, x.data, true);
      if (en) { if (D && Array.isArray(x.files)) en.files = x.files; if (Array.isArray(x.tags)) en.tags = x.tags.map(String); if (x.memo) en.memo = String(x.memo); if (x.src) en.src = String(x.src); if (x.doi) en.doi = String(x.doi); if (x.noteText) en.noteText = String(x.noteText); if (D && x.note && x.note.rel) { en.note = { rel: String(x.note.rel) }; en.notePrev = x.notePrev || ''; } n++; }
    });
    saveLib(); renderLibrary(); toast(`已导入 ${n} 条`);
  } catch (err) { toast('文件格式不正确'); }
  e.target.value = '';
};

/* =================== 规则速查 =================== */
const GENERAL_RULES = [
  { t: '引注的基本原则（第1—3条）', items: ['必要和适度：业内周知的知识无须引注；避免一句多注、连续一句一注；同一脚注所引文献一般不超过5个。', '真实、相关、权威：未经查核的文献不得引用；使用人工智能工具所获的文献信息尤须谨慎；有纸质文献的一般不引网络文献；一般引用最初刊发的文献和修订后的版本。', '准确、完整、简洁：图书以版权页为准，论文以首页为准。'] },
  { t: '引注方式与符号位置（第4、7条）', items: ['采用页下脚注；符号用阿拉伯数字，可带圆圈或六角括号；作者介绍、译者注建议用星号*。', '对全句的引用，符号置于句末标点之后；对部分内容，置于该部分标点之后；对特定字词，置于该字词之后、其他文字或标点之前。'] },
  { t: '原文引用与概括引用（第5、6条）', items: ['原文引用加引号，不得任意更改；概括引用不加引号，不得歪曲原意。', '对引文作省略、夹注、改写、加粗等处理时，必须区分原文和作者添附。', '大段引用可独立成段、整段缩进，不另加引号。'] },
  { t: '引领词（第8条）', items: ['直接引用一般省略“见”；概括引用用“参见”；法条、案例可不用引领词。', '不同出处互相印证用“又见”；提及其他相关文献用“另见”。', '来源于期刊、报纸、网络及文集的，来源前标“载”。', '无法查阅原初文献的，用“转引自”标注二手文献。'] },
  { t: '编辑作品与多条文献（第9、10条）', items: ['编著作品以整本书为被引文献，再标篇章页码；汇编作品以文章为被引文献，再标文集信息。', '同一注释多条同类文献，一般按时间顺序排列，用分号隔开。', '多语种文献并列：引领词用首条文献语言，各条结尾分号用该语种符号，结尾句号用最后一条的语种符号。'] },
  { t: '再次引用（第13条）', items: ['首次引用必须完整；不建议定稿前或投稿时使用略写。', '略写写明前注序号、作者、文献名称，必要时标页码；外籍、古代作者不加国籍和朝代，外籍可只写姓；三人以上写第一作者加“等”；可略写副标题。', '可进一步写作“某某书”“某某文”；紧邻且相同写“同上注”，外文写“Ibid.”。'], ex: ['〔37〕同前注〔16〕，耶林：《为权利而斗争》，第3页。'] },
  { t: '文中夹注与图表说明（第14、15条）', items: ['常见经典古籍、外国人名术语、反复引用的页码可在正文夹注。', '图表来源以“图形来源”“表格来源”引出；自制图表的数据出处以“数据来源”引出。'] },
  { t: '标题、摘要、关键词、作者介绍（第16—23条）', items: ['标题不用“A：B——C”式三重标题，不加引注。', '摘要200～300字，不分段，不用第一人称，不加引注；关键词3～5个，不带引号书名号。', '作者介绍写最主要身份和最高学位；一篇论文原则上只标注一个课题项目。'] },
  { t: '标点符号（第24条）', items: ['区分单书名号〈〉与尖括号<>、短横线-与一字线—、中圆点·与下脚点.；中英文标点不混用。', '序数括号后不加顿号；并列书名号间不加顿号；发文字号年份用六角括号〔〕。'] },
  { t: '统计数据（第92—94条）', items: ['除业内周知的事实外，统计数据应标明出处；自行检索计算的应说明来源和检索方法。', '精确程度应与样本和数据质量相称；图的标题在图下，表的标题在表上。'] },
  { t: '外文文献通则（第95—98条）', items: ['外文文献信息一般不翻译；有中文译本的优先引用或提示中文译本。', '人名“名从主人”，按自然顺序，不写成“Alford, William P.”；华人作者姓在前的，姓氏大写或小型大写，如 HE Haibo。', '报刊名称一般写全称，慎用简称。'], ex: () => [['ZHANG Li', 'HE Haibo', 'SHANG-GUAN Piliang'].map(n => U.toHTML(P.fmtWesternPeople(P.parseWesternPeople(n), 'en', null, opts()))).join('；')] },
];
/** 在已排好格式的示例中高亮搜索词（只改文字，不动斜体等格式） */
function markIn(node, q) {
  if (!q) return node;
  const w = document.createTreeWalker(node, NodeFilter.SHOW_TEXT), hits = [];
  while (w.nextNode()) if (w.currentNode.nodeValue.includes(q)) hits.push(w.currentNode);
  for (const t of hits) { const f = document.createDocumentFragment(); t.nodeValue.split(q).forEach((x, i) => { if (i) f.append(el('mark', {}, q)); f.append(x); }); t.replaceWith(f); }
  return node;
}
function renderRules() {
  const q = $('#ruleSearch').value.trim();
  const box = $('#ruleList2'); box.innerHTML = '';
  const hl = s => { const h = esc(s); return q ? h.split(esc(q)).join('<mark>' + esc(q) + '</mark>') : h; };
  const secs = GENERAL_RULES.map(g => ({ title: g.t, items: g.items, ex: typeof g.ex === 'function' ? g.ex() : g.ex || [] }));
  for (const id of T.ORDER) { const t = T.TYPES[id]; secs.push({ title: t.label, sub: t.group, items: t.rules, ex: [T.formatCitation(id, t.example, opts()).html], type: id }); }
  let shown = 0;
  for (const s of secs) {
    if (q && !(s.title + (s.sub || '') + s.items.join('') + s.ex.map(x => x.replace(/<[^>]+>/g, '')).join('')).includes(q)) continue;
    shown++;
    const card = el('div', { class: 'card rule-card' },
      el('div', { class: 'card-head' }, el('span', { class: 'title', html: hl(s.title) }), s.sub ? el('span', { class: 'badge' }, s.sub) : null, el('span', { class: 'spacer' }),
        s.type ? el('button', { class: 'btn ghost sm', onclick: () => { formData = Object.assign({}, T.TYPES[s.type].example); lastSource = ''; setType(s.type, true); showPage('gen'); } }, '用此类型') : null),
      el('div', { class: 'card-body' }, el('ul', {}, s.items.map(i => el('li', { html: hl(i) }))), s.ex.map(x => markIn(el('div', { class: 'ex', html: x }), q))));
    box.append(card);
  }
  if (!shown) box.append(el('div', { class: 'empty', text: '没有匹配的规则。' }));
}
$('#ruleSearch').oninput = renderRules;

/* ---------- 启动 ---------- */
function refreshAll() { renderForm(false); updatePreview(); renderResults(); renderRules(); if ($('#pg-lib').classList.contains('on')) renderLibrary(); }
renderTypeSelect(); renderForm(true); updatePreview(); renderRules(); updateLibCount(); setBatchMode(batchMode); updateAIButtons();
if (D) {
  (async () => {
    if (S.libInFolder) await libFileSync();
    if (S.davOn && S.davAuto !== 'off') setTimeout(() => runSync(false), 1500);
    setupAutoSync();
  })();
}
if (S.updateCheck) setTimeout(() => checkUpdate(false), 3000);
if (store.get('introSeen', false) !== INTRO_KEY) setTimeout(showIntro, 400);   // 首次打开、内容有更新时显示注意事项
const lastPage = store.get('page', 'gen'); if (lastPage !== 'gen' && $('#pg-' + lastPage)) showPage(lastPage);
})();
