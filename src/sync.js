/* ==========================================================
 * 同步（桌面版）：WebDAV（坚果云、NAS 等）与“库目录中的数据文件”共用的合并逻辑
 *   服务器上：<远程文件夹>/index.json 记录条目、删除记录与每个文件的版本；
 *             <远程文件夹>/files/<库目录中的相对路径> 存放附件与笔记
 *   每次同步：取 index.json（1 次请求）→ 合并 → 只传输有变化的文件 → 写回 index.json
 * 网络与文件操作由调用方提供（ctx），本模块不直接访问它们，便于测试
 * ========================================================== */
(function (root) {
'use strict';

const TOMB_KEEP = 180 * 86400000;   // 删除记录保留 180 天
const mtOf = e => +(e && (e.mt || e.t)) || 0;
const clone = o => JSON.parse(JSON.stringify(o));

/**
 * 合并两份文献库：{ entries, tombs }
 * 同一条目取较新的一份；对方在此之后新加的附件、对方独有的笔记一并保留；
 * 删除记录晚于条目最后修改时间的，条目视为已删除
 */
function mergeLibs(A, B, now) {
  now = now || Date.now();
  const tombs = {};
  for (const src of [A.tombs || {}, B.tombs || {}]) for (const [id, t] of Object.entries(src)) if (now - t < TOMB_KEEP) tombs[id] = Math.max(tombs[id] || 0, t);
  const a = new Map((A.entries || []).map(e => [e.id, e])), b = new Map((B.entries || []).map(e => [e.id, e]));
  const out = [];
  let added = 0, updated = 0, removed = 0;
  for (const id of new Set([...a.keys(), ...b.keys()])) {
    const x = a.get(id), y = b.get(id);
    let m;
    if (x && y) {
      const win = mtOf(y) > mtOf(x) ? y : x, lose = win === x ? y : x;
      m = clone(win);
      // 附件取两边的并集，去掉任一边明确删除或改名前的路径（filesGone）
      const gone = new Set([...(x.filesGone || []), ...(y.filesGone || [])]);
      m.files = (m.files || []).filter(f => !gone.has(f.rel));
      for (const f of lose.files || []) if (!gone.has(f.rel) && !m.files.some(g => g.rel === f.rel)) m.files.push(clone(f));
      if (gone.size) m.filesGone = [...gone].slice(-50);
      if (m.note && gone.has(m.note.rel)) delete m.note;
      if (!m.note && lose.note && !gone.has(lose.note.rel)) { m.note = clone(lose.note); m.notePrev = lose.notePrev || ''; }
      if (win === y && JSON.stringify(x) !== JSON.stringify(m)) updated++;
    } else m = clone(x || y);
    if (tombs[id] && tombs[id] >= mtOf(m)) { if (x) removed++; continue; }
    if (!x) added++;
    out.push(m);
  }
  out.sort((p, q) => (q.t || 0) - (p.t || 0));
  return { entries: out, tombs, stats: { added, updated, removed } };
}

/** 条目引用的文件：附件与笔记 */
function wantedRels(entries, what) {
  const s = new Set();
  for (const e of entries) {
    if (what.files) (e.files || []).forEach(f => f.rel && s.add(f.rel));
    if (what.notes && e.note && e.note.rel) s.add(e.note.rel);
  }
  return s;
}
const isNoteRel = (entries, rel) => entries.some(e => e.note && e.note.rel === rel);

/**
 * 规划文件传输。stat: 本地 { rel: [size, mtime] }；last: 上次同步后的记录 { rel: { rev, size, mtime } }；
 * remote: 服务器记录 { rel: { rev, size } }；scope: 本次负责的文件（按同步内容筛选）
 */
function planFiles(wanted, stat, last, remote, scope) {
  const acts = [];
  const all = new Set([...wanted, ...Object.keys(remote), ...Object.keys(last)]);
  for (const rel of all) {
    if (!scope(rel)) continue;
    const l = stat[rel], r = remote[rel], s = last[rel];
    if (!wanted.has(rel)) {
      if (r) acts.push({ op: 'delRemote', rel });
      if (s && l) acts.push({ op: 'trashLocal', rel });
      acts.push({ op: 'forget', rel });
      continue;
    }
    const localChanged = l && (!s || l[0] !== s.size || l[1] !== s.mtime);
    const remoteChanged = r && (!s || r.rev !== s.rev);
    if (l && !r) acts.push({ op: 'upload', rel });
    else if (!l && r) acts.push({ op: 'download', rel });
    else if (!l && !r) acts.push({ op: 'missing', rel });
    else if (!s) acts.push(l[0] === r.size ? { op: 'adopt', rel } : { op: 'conflict', rel });
    else if (localChanged && remoteChanged) acts.push({ op: 'conflict', rel });
    else if (localChanged) acts.push({ op: 'upload', rel });
    else if (remoteChanged) acts.push({ op: 'download', rel });
  }
  return acts;
}
const pad = n => String(n).padStart(2, '0');
function conflictRel(rel, now) {
  const d = new Date(now);
  const tag = `（冲突副本 云端 ${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}${pad(d.getMinutes())}）`;
  const i = rel.lastIndexOf('.'), j = rel.lastIndexOf('/');
  return i > j + 1 ? rel.slice(0, i) + tag + rel.slice(i) : rel + tag;
}

/* ---------- WebDAV ---------- */
const ABSENT = [404, 409, 410];
function basicAuth(user, pass) {
  const bytes = new TextEncoder().encode(user + ':' + pass);
  let bin = ''; bytes.forEach(b => { bin += String.fromCharCode(b); });
  return 'Basic ' + btoa(bin);
}
const encPath = p => String(p).split('/').filter(Boolean).map(encodeURIComponent).join('/');
function davBase(server, folder) {
  let s = String(server || '').trim();
  if (!/^https?:\/\//i.test(s)) throw new Error('服务器地址应以 https:// 开头');
  if (!s.endsWith('/')) s += '/';
  const f = encPath(folder || '');
  return { server: s, base: s + (f ? f + '/' : ''), folders: String(folder || '').split('/').filter(Boolean) };
}
function davError(st, what) {
  if (st === 401) return '账号或密码不正确（坚果云请使用“安全选项 → 第三方应用管理”中生成的应用密码）';
  if (st === 403) return '没有权限访问这个位置（' + what + '）';
  if (st === 404) return '找不到服务器上的位置，请检查服务器地址';
  if (st === 503 || st === 429) return '请求过于频繁，服务器暂时拒绝（坚果云免费版每 30 分钟约 600 次请求），请稍后再试';
  if (st === 507) return '云端空间不足';
  return '服务器返回 ' + st + '（' + what + '）';
}

/** 测试连接：PROPFIND 服务器根目录 */
async function davTest(ctx, cfg) {
  const { server } = davBase(cfg.server, cfg.folder);
  const r = await ctx.request('PROPFIND', server, { headers: { Authorization: cfg.auth, Depth: '0', 'Content-Type': 'application/xml; charset=utf-8' }, body: '<?xml version="1.0" encoding="utf-8"?><d:propfind xmlns:d="DAV:"><d:prop><d:resourcetype/></d:prop></d:propfind>' });
  if (r.error) throw new Error('无法连接服务器：' + r.error);
  if (r.status !== 207 && r.status !== 200) throw new Error(davError(r.status, '连接'));
  return true;
}

/**
 * 执行一次同步
 * cfg: { server, folder, auth, what: { entries, notes, files, settings }, device }
 * local: { entries, tombs, settings, setMt }；state: { last }
 * ctx: { request(method, url, { headers, body }) → { status, text, etag, error },
 *        upload(url, rel), download(url, rel) → { status, error }, stat(rels) → { rel: [size, mtime] },
 *        trash(rel), progress(msg) }
 */
async function davSync(ctx, cfg, local, state, attempt) {
  const now = Date.now();
  const { base, server, folders } = davBase(cfg.server, cfg.folder);
  const H = extra => Object.assign({ Authorization: cfg.auth }, extra || {});
  const say = m => ctx.progress && ctx.progress(m);
  const stats = { up: 0, down: 0, delRemote: 0, trashed: 0, conflicts: [], missing: [], errors: [] };

  // 1. 取 index.json
  say('读取云端记录…');
  let r = await ctx.request('GET', base + 'index.json', { headers: H() });
  if (r.error) throw new Error('无法连接服务器：' + r.error);
  let remote = { entries: [], tombs: {}, files: {} }, etag = null, exists = false;
  if (r.status === 200) {
    try { remote = Object.assign(remote, JSON.parse(r.text)); } catch (e) { throw new Error('云端的 index.json 已损坏，请在服务器上删除或改名后再同步'); }
    etag = r.etag || null; exists = true;
  }
  // 文件不存在：多数服务器返回 404；坚果云在所在文件夹也不存在时返回 409
  else if (!ABSENT.includes(r.status)) throw new Error(davError(r.status, '读取 index.json'));
  const stamp = exists ? (remote.updated || 0) + '|' + (remote.device || '') : '';

  // 2. 确保远程文件夹存在
  const made = new Set();
  const mkcol = async (url, top) => {
    if (made.has(url)) return;
    const m = await ctx.request('MKCOL', url, { headers: H() });
    if (m.error) throw new Error('无法创建云端文件夹：' + m.error);
    if (![201, 200, 405, 301].includes(m.status)) {
      if (top && [403, 409].includes(m.status)) throw new Error(`服务器不允许自动创建文件夹（${m.status}）。请先在网盘中新建文件夹“${folders.join('/')}”，再同步`);
      throw new Error(davError(m.status, '创建云端文件夹'));
    }
    made.add(url);
  };
  if (!exists) { let u = server; for (const f of folders) { u += encodeURIComponent(f) + '/'; await mkcol(u, true); } }

  // 3. 合并条目
  let entries = local.entries, tombs = local.tombs || {}, mergeStats = { added: 0, updated: 0, removed: 0 };
  if (cfg.what.entries) {
    const m = mergeLibs({ entries: local.entries, tombs: local.tombs }, { entries: remote.entries, tombs: remote.tombs }, now);
    entries = m.entries; tombs = m.tombs; mergeStats = m.stats;
  }
  // 4. 设置：取较新的一份
  let settings = null, setMt = local.setMt || 0;
  if (cfg.what.settings && remote.settings && (remote.setMt || 0) > setMt) { settings = remote.settings; setMt = remote.setMt; }

  // 5. 文件
  const files = Object.assign({}, remote.files || {});
  const last = Object.assign({}, (state && state.last) || {});
  if (cfg.what.entries && (cfg.what.files || cfg.what.notes)) {
    const allEntries = entries;
    const wanted = wantedRels(allEntries, cfg.what);
    const scope = rel => (isNoteRel(allEntries, rel) || (last[rel] && last[rel].note) || (files[rel] && files[rel].note) ? cfg.what.notes : cfg.what.files);
    const stat = await ctx.stat([...new Set([...wanted, ...Object.keys(last)])]);
    const acts = planFiles(wanted, stat, last, files, scope);
    const url = rel => base + 'files/' + encPath(rel);
    const ensureDirs = async rel => {
      let u = base; await mkcol(u + 'files/'); u += 'files/';
      const segs = rel.split('/'); segs.pop();
      for (const sg of segs) { u += encodeURIComponent(sg) + '/'; await mkcol(u); }
    };
    const rev = () => now.toString(36) + '-' + cfg.device;
    let i = 0;
    for (const a of acts) {
      i++;
      const note = isNoteRel(allEntries, a.rel);
      try {
        if (a.op === 'upload' || a.op === 'conflict') {
          if (a.op === 'conflict') {   // 云端版本另存为冲突副本，本地版本为准
            const c = conflictRel(a.rel, now);
            say(`保存冲突副本 ${i}/${acts.length}`);
            const d = await ctx.download(url(a.rel), c);
            if (!d.error && d.status === 200) stats.conflicts.push(c);
          }
          say(`上传 ${i}/${acts.length}：${a.rel.split('/').pop()}`);
          await ensureDirs(a.rel);
          const u = await ctx.upload(url(a.rel), a.rel);
          if (u.error || ![200, 201, 204].includes(u.status)) throw new Error(u.error || davError(u.status, '上传'));
          const st = (await ctx.stat([a.rel]))[a.rel] || [u.size || 0, 0];
          files[a.rel] = { rev: rev(), size: st[0], note };
          last[a.rel] = { rev: files[a.rel].rev, size: st[0], mtime: st[1], note };
          stats.up++;
        } else if (a.op === 'download') {
          say(`下载 ${i}/${acts.length}：${a.rel.split('/').pop()}`);
          const d = await ctx.download(url(a.rel), a.rel);
          if (d.error || d.status !== 200) throw new Error(d.error || davError(d.status, '下载'));
          const st = (await ctx.stat([a.rel]))[a.rel] || [0, 0];
          last[a.rel] = { rev: files[a.rel].rev, size: st[0], mtime: st[1], note };
          stats.down++;
        } else if (a.op === 'adopt') {
          const st = stat[a.rel];
          last[a.rel] = { rev: files[a.rel].rev, size: st[0], mtime: st[1], note };
        } else if (a.op === 'delRemote') {
          const d = await ctx.request('DELETE', url(a.rel), { headers: H() });
          if (!d.error && [200, 204, ...ABSENT].includes(d.status)) { delete files[a.rel]; stats.delRemote++; }
        } else if (a.op === 'trashLocal') {
          await ctx.trash(a.rel); stats.trashed++;
        } else if (a.op === 'forget') delete last[a.rel];
        else if (a.op === 'missing') stats.missing.push(a.rel);
      } catch (e) { stats.errors.push(a.rel.split('/').pop() + '：' + e.message); }
    }
  }

  // 6. 写回 index.json：先确认期间没有其他设备写入（有的话重新来一次；部分服务器不支持 If-Match，故自行检查）
  say('写入云端记录…');
  if (!(attempt > 2)) {
    const chk = await ctx.request('GET', base + 'index.json', { headers: H() });
    let now2 = '';
    if (chk.status === 200) { try { const j = JSON.parse(chk.text); now2 = (j.updated || 0) + '|' + (j.device || ''); } catch (e) { now2 = 'bad'; } }
    if (!chk.error && (chk.status === 200 || ABSENT.includes(chk.status)) && now2 !== stamp) return davSync(ctx, cfg, local, { last }, (attempt || 0) + 1);
  }
  const index = { app: 'legal-citation-helper', v: 1, updated: now, device: cfg.device,
    entries: cfg.what.entries ? entries : remote.entries, tombs: cfg.what.entries ? tombs : remote.tombs || {}, files,
    settings: cfg.what.settings ? (settings || local.settings) : remote.settings, setMt: cfg.what.settings ? setMt : remote.setMt || 0 };
  const cond = etag ? { 'If-Match': etag } : exists ? {} : { 'If-None-Match': '*' };
  r = await ctx.request('PUT', base + 'index.json', { headers: H(Object.assign({ 'Content-Type': 'application/json; charset=utf-8' }, cond)), body: JSON.stringify(index) });
  if (r.status === 412 && !(attempt > 1)) return davSync(ctx, cfg, local, { last }, (attempt || 0) + 1);
  if (r.status === 412) r = await ctx.request('PUT', base + 'index.json', { headers: H({ 'Content-Type': 'application/json; charset=utf-8' }), body: JSON.stringify(index) });
  if (r.error || ![200, 201, 204].includes(r.status)) throw new Error(r.error ? '写入失败：' + r.error : davError(r.status, '写入 index.json'));

  return { entries, tombs, settings, setMt, state: { last, lastSync: now }, stats: Object.assign(stats, mergeStats) };
}

/* ---------- 库目录中的数据文件 ---------- */
const libFileBody = (entries, tombs) => JSON.stringify({ app: 'legal-citation-helper', kind: 'library', v: 1, updated: Date.now(), entries, tombs }, null, 1);
function parseLibFile(text) {
  const j = JSON.parse(text);
  if (!j || !Array.isArray(j.entries)) throw new Error('不是文献库数据文件');
  return { entries: j.entries, tombs: j.tombs || {} };
}

root.CiteSync = { mergeLibs, planFiles, wantedRels, conflictRel, basicAuth, davBase, davTest, davSync, davError, libFileBody, parseLibFile };
})(typeof globalThis !== 'undefined' ? globalThis : this);
