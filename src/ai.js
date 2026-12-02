/* ==========================================================
 * AI 拆解：由大模型把文字拆成字段，再由程序按手册格式化
 * Claude 走 Anthropic Messages API；其他服务商走 OpenAI 兼容接口
 * ========================================================== */
(function (root) {
'use strict';
const X = root.CiteParse;

/* 默认模型（2026 年 12 月据各家官方文档核对）。
 * caps(model)：已知的思考档位 { off: 能否关闭, levels: 服务商的档位名（空数组表示只有开关）, known }；
 * 能从接口读到档位的，以读到的为准（见 readCaps）；params(model, lv)：某一档对应的参数，lv 为 'off' 或服务商的档位名、'on' */
const LMH = ['low', 'high', 'max'], OPEN = ['low', 'medium', 'high', 'xhigh', 'max'];
const PROVIDERS = {
  deepseek: { label: 'DeepSeek', proto: 'openai', base: 'https://api.deepseek.com/v1', model: 'deepseek-flash', models: ['deepseek-flash', 'deepseek-v4-pro'], keyHint: 'sk-…',
    caps: m => ({ off: true, levels: LMH, known: /^deepseek-(flash|v4)/.test(m) }), params: (m, lv) => (lv === 'off' ? { thinking: { type: 'disabled' } } : Object.assign({ thinking: { type: 'enabled' } }, lv === 'on' ? {} : { reasoning_effort: lv })) },
  qwen: { label: '通义千问（阿里云百炼）', proto: 'openai', base: 'https://dashscope.aliyuncs.com/compatible-mode/v1', model: 'qwen3.8-flash', models: ['qwen3.8-flash', 'qwen3.7-plus', 'qwen3.8-max', 'qwen-flash', 'qwen-plus'], keyHint: 'sk-…',
    caps: m => ({ off: !/qwq|deepseek-r1|glm-5\.3|thinking/i.test(m), levels: [], known: /^qwen/.test(m) }), params: (m, lv) => ({ enable_thinking: lv !== 'off' }) },
  moonshot: { label: 'Kimi（月之暗面）', proto: 'openai', base: 'https://api.moonshot.cn/v1', model: 'kimi-k3.1-pro', models: ['kimi-k3.1-pro', 'kimi-k3.1-pro-highspeed', 'kimi-k3'], keyHint: 'sk-…', noTemp: true,
    caps: m => ({ off: false, levels: LMH, known: /^kimi-k3/.test(m) }), params: (m, lv) => (lv === 'off' || lv === 'on' ? {} : { reasoning_effort: lv }) },
  zhipu: { label: '智谱 GLM', proto: 'openai', base: 'https://open.bigmodel.cn/api/paas/v4', model: 'glm-4.7-flash', models: ['glm-4.7-flash', 'glm-5.3-flash', 'glm-5.3', 'glm-5.4'], keyHint: '',
    caps: m => (/^glm-5\.[34]/i.test(m) ? { off: false, levels: LMH, known: true } : /^glm-5\.2/i.test(m) ? { off: true, levels: ['high', 'max'], known: true } : { off: true, levels: [], known: /^glm-(4\.[5-9]|5)/i.test(m) }), params: (m, lv) => (lv === 'off' ? { thinking: { type: 'disabled' } } : /^glm-5\.[34]/i.test(m) ? (lv === 'on' ? {} : { reasoning_effort: lv }) : Object.assign({ thinking: { type: 'enabled' } }, lv === 'on' ? {} : { reasoning_effort: lv })) },
  openai: { label: 'OpenAI', proto: 'openai', base: 'https://api.openai.com/v1', model: 'gpt-6-luna', models: ['gpt-6-luna', 'gpt-6.2-sol', 'gpt-6.2-astra'], keyHint: 'sk-…', noTemp: true,
    caps: m => ({ off: !/^gpt-6-astra|^gpt-6\.[12]-/i.test(m), levels: OPEN, known: /^gpt-6/i.test(m) }), params: (m, lv) => (lv === 'on' ? {} : { reasoning_effort: lv === 'off' ? 'none' : lv }) },
  anthropic: { label: 'Anthropic', proto: 'anthropic', base: 'https://api.anthropic.com', model: 'claude-haiku-5-5', models: ['claude-haiku-5-5', 'claude-sonnet-5-5', 'claude-opus-5-5'], keyHint: 'sk-ant-…',
    caps: m => ({ off: /haiku-5-5/.test(m) ? 'disabled' : /sonnet-5-5/.test(m) ? 'between_tools' : false, levels: ['low', 'medium', 'high', 'max'], known: /^claude-(haiku|sonnet|opus)-5-5/.test(m) }), params: (m, lv) => ({ effort: lv === 'off' || lv === 'on' ? 'low' : lv }) },
  custom: { label: '自定义（OpenAI 兼容接口）', proto: 'openai', base: 'http://localhost:11434/v1', model: '', models: [], keyHint: '本地服务可留空',
    caps: () => ({ off: null, levels: LMH, known: false }), params: (m, lv) => (lv === 'off' || lv === 'on' ? {} : { reasoning_effort: lv }) },
};
const LEVEL_NAME = { off: '关闭', low: '低', high: '高', max: '最高' };
const NEAR = { low: ['low', 'minimal', 'medium', 'high', 'xhigh', 'max'], high: ['high', 'medium', 'xhigh', 'max', 'low'], max: ['max', 'xhigh', 'high', 'medium', 'low'] };
/** 某个模型的档位：接口读到的优先，其次内置表 */
function capsOf(cfg) {
  const p = PROVIDERS[cfg.provider]; if (!p) return { off: null, levels: [], known: false };
  const b = p.caps(cfg.model || p.model), r = cfg.caps;
  return r ? { off: r.off == null ? b.off : r.off, levels: r.levels || b.levels, known: true, read: true, none: r.none } : b;
}
/** 用户选的档（off/low/high/max）在这个模型上实际使用的档：{ lv, exact, note } */
function resolveEffort(cfg, want) {
  const c = capsOf(cfg); want = want || 'off';
  if (c.none) return { lv: '', exact: true, note: '这个模型没有思考功能' };
  if (want === 'off') {
    if (c.off || c.off == null) return { lv: 'off', exact: true, note: c.off == null ? '无法确认该模型能否关闭思考，不附加参数' : '' };
    return { lv: c.levels[0] || '', exact: false, note: '该模型不能关闭思考' + (c.levels.length ? `，使用最低的一档“${c.levels[0]}”` : '') };
  }
  if (!c.levels.length) return { lv: 'on', exact: c.known, note: c.known ? '该模型不分强度，低、高、最高相同' : '无法确认该模型的档位，按“开启思考”处理' };
  const lv = NEAR[want].find(x => c.levels.includes(x)) || c.levels[c.levels.length - 1];
  return { lv, exact: lv === want, note: !c.known ? '无法确认该模型的档位，服务商不接受时自动换档或去掉这个参数' : lv === want ? '' : `该模型没有“${LEVEL_NAME[want]}”这一档，使用相近的“${lv}”` };
}
/** 某一档是否可选（已知该模型没有这一档的不可选） */
function hasLevel(cfg, want) {
  const c = capsOf(cfg);
  if (c.none) return want === 'off';
  if (!c.known) return true;
  if (want === 'off') return c.off !== false;
  return !c.levels.length || c.levels.includes(want);
}
/* 各家已下线、或已不在官方列表中的旧模型：改用现在的默认模型 */
const RETIRED = { deepseek: /^deepseek-(chat|reasoner)$/, moonshot: /^(moonshot-v1|kimi-k2|kimi-latest|kimi-thinking)/, zhipu: /^glm-4-(flash|plus)$/ };
const retired = (provider, model) => !!(RETIRED[provider] && RETIRED[provider].test(String(model || '')));

class AIError extends Error {}
function friendly(status, body) {
  const msg = (body && (body.error && (body.error.message || body.error.type))) || (typeof body === 'string' ? body.slice(0, 200) : '');
  if (status === 401 || status === 403) return 'API 密钥无效或没有权限（' + status + '）。' + (msg ? '服务商返回：' + msg : '');
  if (status === 404) return '接口地址或模型名称不存在（404）。请检查 Base URL 和模型名。' + (msg ? '服务商返回：' + msg : '');
  if (status === 429) return '请求太频繁或额度不足（429），请稍后再试。' + (msg ? '服务商返回：' + msg : '');
  if (status >= 500) return '服务商暂时出错（' + status + '），请稍后再试。';
  return '请求失败（' + status + '）。' + (msg ? '服务商返回：' + msg : '');
}
async function post(url, headers, body) {
  if (root.desktop && root.desktop.request) {   // 桌面版：由程序本身发出请求，不受网页跨域限制
    let r;
    try { r = await root.desktop.request({ url, method: 'POST', headers, body: JSON.stringify(body) }); }
    catch (e) { throw new AIError('无法连接到 ' + new URL(url).host + '，请检查网络或接口地址。'); }
    if (r.error) throw new AIError('无法连接到 ' + new URL(url).host + '：' + r.error);
    let json = null; try { json = JSON.parse(r.text); } catch (e) { /* 非 JSON */ }
    return { ok: r.status >= 200 && r.status < 300, status: r.status, json, text: r.text };
  }
  let res;
  try { res = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body) }); }
  catch (e) { throw new AIError('无法连接到 ' + new URL(url).host + '。可能是网络问题，或该服务商不允许网页直接调用。可改用桌面版，或换用其他服务商。'); }
  const text = await res.text();
  let json = null; try { json = JSON.parse(text); } catch (e) { /* 非 JSON */ }
  return { ok: res.ok, status: res.status, json, text };
}

async function getJSON(url, headers) {
  if (root.desktop && root.desktop.request) { const r = await root.desktop.request({ url, method: 'GET', headers }); if (r.error || r.status !== 200) return null; try { return JSON.parse(r.text); } catch (e) { return null; } }
  const r = await fetch(url, { headers }); return r.ok ? r.json() : null;
}
/** 从模型列表接口读取思考档位（DeepSeek、Anthropic 等提供）；读不到返回 null */
async function readCaps(cfg) {
  const p = PROVIDERS[cfg.provider]; if (!p) return null;
  const base = (cfg.base || p.base).replace(/\/+$/, ''), ant = p.proto === 'anthropic';
  const headers = ant ? { 'x-api-key': cfg.key, 'anthropic-version': '2026-10-21', 'anthropic-dangerous-direct-browser-access': 'true' } : cfg.key ? { Authorization: 'Bearer ' + cfg.key } : {};
  let j = null; try { j = await getJSON(base + (ant ? '/v1/models?limit=100' : '/models'), headers); } catch (e) { return null; }
  const m = ((j && (j.data || j.models)) || []).find(x => x && (x.id === (cfg.model || p.model) || x.name === (cfg.model || p.model)));
  if (!m) return null;
  const ce = m.capabilities && m.capabilities.effort, ct = m.capabilities && m.capabilities.thinking;
  if (ce || ct) {
    const on = k => ce && ce[k] && ce[k].supported, levels = ce && ce.supported === false ? [] : ['low', 'medium', 'high', 'xhigh', 'max'].filter(on), ty = (ct && ct.types) || {};
    return { levels: ce ? levels : undefined, off: ct ? (ty.disabled && ty.disabled.supported ? 'disabled' : ty.between_tools && ty.between_tools.supported ? 'between_tools' : false) : undefined, none: !!(ct && ct.supported === false && !(levels || []).length) };
  }
  if (m.effort && Array.isArray(m.effort.supported_levels)) return { levels: m.effort.supported_levels.slice() };
  if (m.supports_reasoning === false) return { levels: [], off: true, none: true };
  return null;
}

/* ---------- Anthropic Messages API ---------- */
async function callAnthropic(cfg, content, sys, schema) {
  const url = cfg.base.replace(/\/+$/, '') + '/v1/messages';
  const model = cfg.model;
  const supportsFallback = /^claude-(opus-5-5|opus-5|sonnet-5-5|fable-5)/.test(model);
  const attempts = [
    { effort: true, format: true, cache: true, fallback: supportsFallback },
    { effort: true, format: true, cache: false, fallback: false },
    { effort: false, format: true, cache: false, fallback: false },
    { effort: false, format: false, cache: false, fallback: false },
  ];
  const ef = resolveEffort(cfg, cfg.effort), off = capsOf(cfg).off;
  let last;
  for (const a of attempts) {
    const body = { model, max_tokens: /^(high|xhigh|max)$/.test(ef.lv) ? 16000 : 8000, system: sys || X.AI_SYSTEM(), messages: [{ role: 'user', content }] };
    const oc = {};
    if (a.effort && ef.lv) { oc.effort = PROVIDERS.anthropic.params(model, ef.lv).effort; if (ef.lv === 'off' && typeof off === 'string') body.thinking = { type: off }; }
    if (a.format) oc.format = { type: 'json_schema', schema: schema || X.AI_SCHEMA() };
    if (Object.keys(oc).length) body.output_config = oc;
    if (a.cache) body.cache_control = { type: 'ephemeral' };
    const headers = { 'content-type': 'application/json', 'x-api-key': cfg.key, 'anthropic-version': '2026-10-21', 'anthropic-dangerous-direct-browser-access': 'true' };
    if (a.fallback) { body.fallbacks = 'default'; headers['anthropic-beta'] = 'server-side-fallback-2026-07-01'; }
    const r = await post(url, headers, body);
    if (r.ok) {
      const j = r.json || {};
      if (j.usage) { const u = j.usage, hit = u.cache_read_input_tokens || 0; used(cfg, (u.input_tokens || 0) + hit + (u.cache_creation_input_tokens || 0), hit, u.output_tokens || 0); } else used(cfg);
      if (j.stop_reason === 'refusal') throw new AIError('模型拒绝处理这段内容（refusal）。请改用规则处理或手动填写。');
      const txt = (j.content || []).filter(b => b.type === 'text').map(b => b.text).join('');
      if (!txt) throw new AIError('模型没有返回内容' + (j.stop_reason === 'max_tokens' ? '（输出被截断）' : ''));
      return txt;
    }
    last = r;
    if (r.status !== 400) break;   // 只有参数不兼容（400）才降级重试
  }
  throw new AIError(friendly(last.status, last.json || last.text));
}

/* ---------- OpenAI 兼容接口 ---------- */
async function callOpenAI(cfg, content, sys) {
  const url = cfg.base.replace(/\/+$/, '') + '/chat/completions';
  if (!cfg.model) throw new AIError('请在设置中填写模型名称');
  const headers = { 'content-type': 'application/json' };
  if (cfg.key) headers.Authorization = 'Bearer ' + cfg.key;
  const text = typeof content === 'string' ? content : content.filter(b => b.type === 'text').map(b => b.text).join('\n');
  const pv = PROVIDERS[cfg.provider] || {}, ef = resolveEffort(cfg, cfg.effort), known = capsOf(cfg).known;
  // 思考参数：先按所选档；不接受时换相近的档（档位不确定的模型），再不行就去掉这个参数
  const P = lv => (pv.params && lv ? pv.params(cfg.model, lv) : {}), key = x => JSON.stringify(x);
  const thinks = [P(ef.lv)];
  if (!known && ef.lv && ef.lv !== 'off' && ef.lv !== 'on') for (const lv of ['high', 'medium', 'low', 'on']) thinks.push(P(lv));
  if (Object.keys(thinks[0]).length) thinks.push({});
  const uniq = thinks.filter((x, i) => thinks.findIndex(y => key(y) === key(x)) === i);
  const attempts = [{ json: true, temp: true, think: uniq[0] }, { json: true, temp: false, think: uniq[0] }, { json: false, temp: false, think: uniq[0] }, ...uniq.slice(1).map(t => ({ json: true, temp: false, think: t })), { json: false, temp: false, think: uniq[uniq.length - 1] }]
    .filter((a, i, all) => all.findIndex(b => a.json === b.json && (a.temp && !pv.noTemp) === (b.temp && !pv.noTemp) && key(a.think) === key(b.think)) === i);
  let last;
  for (const a of attempts) {
    const body = { model: cfg.model, messages: [{ role: 'system', content: sys || X.AI_SYSTEM() }, { role: 'user', content: text }] };
    if (a.temp && !pv.noTemp) body.temperature = 0;
    Object.assign(body, a.think);
    if (a.json) body.response_format = { type: 'json_object' };
    const r = await post(url, headers, body);
    if (r.ok) {
      if (key(a.think) !== key(uniq[0])) cfg.effortNote = '服务商不接受所选的思考强度，已自动调整' + (Object.keys(a.think).length ? '为相近的一档' : '为默认');
      const u = r.json && r.json.usage;
      if (u) used(cfg, u.prompt_tokens || 0, u.prompt_cache_hit_tokens || (u.prompt_tokens_details && u.prompt_tokens_details.cached_tokens) || 0, u.completion_tokens || 0); else used(cfg);
      const c = r.json && r.json.choices && r.json.choices[0] && r.json.choices[0].message;
      if (!c || !String(c.content || '').trim()) throw new AIError('模型没有返回内容');
      return c.content;
    }
    last = r;
    if (r.status !== 400 && r.status !== 422) break;
  }
  throw new AIError(friendly(last.status, last.json || last.text));
}

/** 用量回调：每次成功的请求一次；in 为输入总量（含缓存命中 hit），没有提供用量时为 null */
function used(cfg, input, hit, out) { if (api.onUsage) { try { api.onUsage({ provider: cfg.provider, model: cfg.model, in: input == null ? null : input, hit: hit || 0, out: out || 0 }); } catch (e) { /* 记录失败不影响处理 */ } } }
const log = [];   // 最近的请求：{ t, ms, ok, n, msg }，只在内存中，不含内容
const sleep = ms => new Promise(r => setTimeout(r, ms));
/** 网络波动、返回空内容、返回内容不完整、服务繁忙时自动重试（最多两次） */
async function callModel(cfg, content, sys, schema, post) {
  const t0 = Date.now(), rec = { t: t0, ms: 0, ok: false, n: 0, msg: '' };
  log.unshift(rec); log.length = Math.min(log.length, 12);
  for (;;) {
    rec.n++;
    try { const r = await callOnce(cfg, content, sys, schema, post); rec.ok = true; rec.ms = Date.now() - t0; if (cfg.effortNote) rec.msg = (rec.msg ? rec.msg + '；' : '') + cfg.effortNote; return r; }
    catch (e) {
      rec.ms = Date.now() - t0; rec.msg = (rec.msg ? rec.msg + '；' : '') + e.message;
      if (rec.n >= 3 || /密钥|余额|额度|401|402|403|404|模型名称|服务商|refusal|未知的文献类型.*undefined/.test(e.message)) throw e;
      await sleep(800 * rec.n);
    }
  }
}
async function callOnce(cfg, content, sys, schema, post) {
  const p = PROVIDERS[cfg.provider];
  if (!p) throw new AIError('请先在设置中选择 AI 服务商');
  const c = Object.assign({}, cfg, { base: cfg.base || p.base, model: cfg.model || p.model });
  Object.defineProperty(c, 'effortNote', { set: v => { cfg.effortNote = v; }, get: () => cfg.effortNote });
  if (p.proto === 'anthropic' && !c.key) throw new AIError('请先在设置中填写 API 密钥');
  const txt = p.proto === 'anthropic' ? await callAnthropic(c, content, sys, schema) : await callOpenAI(c, content, sys);
  let obj;
  try { obj = X.extractJSON(txt); } catch (e) { throw new AIError('AI 返回的内容无法解析为 JSON，请重试'); }
  if (post) return post(obj);
  try { return X.normalizeAI(obj); } catch (e) { throw new AIError(e.message); }
}

/** 自然语言 / 一条引注 → 字段 */
function parseText(cfg, text, hint, remark) {
  let msg = '请拆解下面这条文献信息：\n' + text;
  if (remark) msg += '\n\n（' + remark + '）';
  if (hint) msg += '\n\n（规则程序的初步识别，可能有误，仅供参考：' + JSON.stringify({ type: hint.type, fields: hint.data }) + '）';
  return callModel(cfg, msg, undefined, undefined, obj => X.checkAI(X.normalizeAI(obj), text));
}
const SEG_SYSTEM = `你是法学脚注整理助手。用户给出一条脚注，其中可能既有说明性文字，又有一条或几条文献引注。任务：按原文顺序把它切成若干段，区分“说明”和“引注”。
规则：
1. kind 为 "text"：说明、评论、解释等文字。kind 为 "cite"：一条文献引注（一段只含一个文献）。
2. 引注前的引导语（如“关于这一问题，参见”“转引自”“类似的研究还有”“See”）放在该段的 pre；没有则为空字符串。
3. pre 与 text 必须逐字照抄原文，不得改写、翻译、增删任何文字；各段的 pre 与 text 依次相连应等于原文。
4. 不确定是不是引注的，归入 text。
只输出 JSON：{"segments":[{"kind":"text|cite","pre":"","text":""}]}`;
const SEG_SCHEMA = { type: 'object', additionalProperties: false, required: ['segments'], properties: { segments: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['kind', 'pre', 'text'], properties: { kind: { type: 'string', enum: ['text', 'cite'] }, pre: { type: 'string' }, text: { type: 'string' } } } } } };
/** 把混合脚注切成说明与引注；与原文对不上时返回 null */
function segment(cfg, text) { return callModel(cfg, '脚注原文：\n' + text, SEG_SYSTEM, SEG_SCHEMA, obj => X.checkSegments(text, obj && obj.segments)); }
/** 文献文件 → 字段 */
function parseDoc(cfg, doc, hint) {
  const parts = ['下面是一份文献文件的内容，请识别这份文献本身的著录信息（不是它引用的其他文献）。', '文件名：' + doc.name];
  if (doc.info && (doc.info.Title || doc.info.Author)) parts.push('文件属性：标题=' + (doc.info.Title || '') + '；作者=' + (doc.info.Author || ''));
  if (doc.htmlMeta) {
    const keep = Object.entries(doc.htmlMeta).filter(([k]) => /^(citation_|dc\.|og:|author|description|__)/.test(k)).slice(0, 30);
    if (keep.length) parts.push('网页元数据：' + keep.map(([k, v]) => k + '=' + [].concat(v).join(' | ')).join('\n'));
  }
  if (doc.structured && doc.structured.length) parts.push('题录记录：' + JSON.stringify(doc.structured[0].data));
  const body = String(doc.text || '').slice(0, 8000);
  if (hint) parts.push('规则程序的初步识别（可能有误，仅供参考）：' + JSON.stringify({ type: hint.type, fields: hint.data }));
  const p = PROVIDERS[cfg.provider] || {};
  if (body.trim().length < 80 && doc.kind === 'pdf' && doc.buf && p.proto === 'anthropic' && doc.buf.byteLength < 20 * 1024 * 1024) {
    // 扫描版 PDF 抽不出文字：把 PDF 原件交给 Claude 阅读
    let bin = ''; const u8 = new Uint8Array(doc.buf); for (let i = 0; i < u8.length; i += 0x8000) bin += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
    return callModel(cfg, [{ type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: btoa(bin) } }, { type: 'text', text: parts.join('\n') + '\n（文字层为空，请直接阅读所附 PDF 的首页。）' }]);
  }
  parts.push('正文开头（截取）：\n' + body);
  return callModel(cfg, parts.join('\n'));
}
async function test(cfg) {
  const r = await parseText(cfg, '王名扬 美国行政法 中国法制出版社 1995');
  return r;
}

const api = root.CiteAI = { capsOf, resolveEffort, hasLevel, readCaps, LEVEL_NAME, retired, log, PROVIDERS, segment, parseText, parseDoc, test, AIError };
})(typeof globalThis !== 'undefined' ? globalThis : this);
