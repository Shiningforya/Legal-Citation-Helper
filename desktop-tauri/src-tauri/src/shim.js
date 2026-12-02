/* 桌面版（Tauri）桥接：在页面脚本之前注入，提供 window.desktop */
(function () {
  'use strict';
  const INIT = window.__DESKTOP_INIT__ || {};
  const inv = (cmd, args) => window.__TAURI_INTERNALS__.invoke(cmd, args || {});
  const cache = INIT.store || {};
  const secrets = INIT.secrets || {};
  const pending = new Set(INIT.secretPending || []);   // macOS：旧版保存在钥匙串中、尚未转存的密钥

  async function readAsFile(p) {
    const buf = await inv('read_file', { path: p });
    const f = new File([buf], p.split(/[\\/]/).pop());
    Object.defineProperty(f, '__path', { value: p });
    return f;
  }

  window.desktop = {
    shell: 'tauri',
    platform: INIT.platform,
    secretEncrypted: INIT.platform !== 'darwin',
    storeGet: (k, d) => (Object.prototype.hasOwnProperty.call(cache, k) ? cache[k] : d),
    storeSet: (k, v) => {
      if (v === null || v === undefined) delete cache[k]; else cache[k] = v;
      inv('store_set', { key: k, value: v === undefined ? null : v }).catch(e => console.error(e));
    },
    getSecret: k => secrets[k] || '',
    secretPending: k => pending.has(k),
    // 用到密钥前调用：旧版钥匙串中的密钥只在这时读取一次
    ensureSecret: async k => {
      if (pending.has(k)) {
        pending.delete(k);
        try { const v = await inv('secret_migrate', { key: k }); if (v && !secrets[k]) secrets[k] = v; } catch (e) { console.error(e); }
      }
      return secrets[k] || '';
    },
    setSecret: (k, v) => {
      pending.delete(k);
      if (v) secrets[k] = v; else delete secrets[k];
      inv('secret_set', { key: k, value: v || '' }).catch(e => console.error(e));
      return true;
    },
    request: req => inv('net_request', { req }),
    pathForFile: f => (f && f.__path) || '',
    readAsFile,
    pickFilesAsFiles: async () => Promise.all((await inv('pick_files')).map(readAsFile)),
    confirm: message => inv('confirm_dialog', { message }),
    openReleasePage: url => inv('open_release_page', { url }),
    // 应用内更新：download 下载并校验更新包（回调报告进度），install 安装并重启
    update: {
      check: () => inv('update_check'),   // { version, notes, line }：没有新版本时 version 为空
      download: async onProgress => {
        const ev = window.__TAURI__ && window.__TAURI__.event;
        const off = ev ? await ev.listen('update-progress', e => onProgress(e.payload)) : () => {};
        try { return await inv('update_download'); } finally { off(); }
      },
      install: () => inv('update_install'),
    },
    ocr: png => window.__TAURI_INTERNALS__.invoke('ocr_image', png),   // 系统自带的文字识别（macOS Vision / Windows OCR）
    saveFile: (name, content) => (content instanceof Uint8Array
      ? window.__TAURI_INTERNALS__.invoke('save_bytes', content, { headers: { 'x-name': encodeURIComponent(name) } })
      : inv('save_file', { name, content })),
    files: {
      defaultDir: INIT.defaultDir,
      chooseDir: current => inv('choose_dir', { current: current || '' }),
      chooseFiles: () => inv('pick_files'),
      import: a => inv('file_import', { a }),
      rename: a => inv('file_rename', { a }),
      open: a => inv('file_open', { a }),
      reveal: a => inv('file_reveal', { a }),
      openDir: dir => inv('open_dir', { dir: dir || '' }),
      trash: a => inv('file_trash', { a }),
      exists: a => inv('file_exists', { a }),   // 异步
      move: a => inv('file_move', { a }),
      noteCreate: a => inv('note_create', { a }),
      noteWrite: a => inv('note_write', { a }),
      noteRead: a => inv('note_read', { a }),
      stat: a => inv('file_stat', { a }),
      davUpload: a => inv('dav_upload', { a }),
      davDownload: a => inv('dav_download', { a }),
      libdataRead: a => inv('libdata_read', { a }),
      libdataWrite: a => inv('libdata_write', { a }),
      libdataConflicts: a => inv('libdata_conflicts', { a }),
    },
  };

  // 系统拖放：把文件路径交给鼠标下方带 data-drop 属性的元素
  // macOS 上 wry 给出的坐标已是逻辑点（虽标为物理像素），不能再除以缩放比例；Windows 上为物理像素
  let cur = null;
  const at = pos => {
    const k = INIT.platform === 'darwin' ? 1 : (window.devicePixelRatio || 1);
    const el = document.elementFromPoint(pos.x / k, pos.y / k);
    const hit = el && el.closest('[data-drop]');
    if (hit) return hit;
    // 没有落在目标上时，交给当前页面上可见的拖放区（批量页的“导入文件”“检查书稿”）
    return [...document.querySelectorAll('[data-drop-fallback]')].find(x => x.offsetParent !== null) || null;
  };
  const mark = t => {
    if (t === cur) return;
    if (cur) cur.classList.remove('over', 'drop');
    cur = t;
    if (t) t.classList.add(t.id === 'drop' ? 'over' : 'drop');
  };
  function hook() {
    const ev = window.__TAURI__ && window.__TAURI__.event;
    if (!ev) return setTimeout(hook, 50);
    ev.listen('tauri://drag-over', e => mark(at(e.payload.position)));
    ev.listen('tauri://drag-leave', () => mark(null));
    ev.listen('tauri://drag-drop', e => {
      const t = at(e.payload.position); mark(null);
      if (t) t.dispatchEvent(new CustomEvent('desktop-drop', { detail: { paths: e.payload.paths } }));
    });
  }
  hook();

  async function syncSmoke(D, dav) {
    const SY = window.CiteSync, r = {};
    const auth = SY.basicAuth(dav.user, dav.pass);
    const A = INIT.smoke + '/libA', B = INIT.smoke + '/libB';
    const ctx = dir => ({
      request: (method, url, o) => D.request({ url, method, headers: (o && o.headers) || {}, body: o && o.body }),
      upload: (url, rel) => D.files.davUpload({ url, auth, dir, rel }),
      download: (url, rel) => D.files.davDownload({ url, auth, dir, rel }),
      stat: async rels => (rels.length ? (await D.files.stat({ dir, rels })) || {} : {}),
      trash: rel => D.files.trash({ dir, rel }),
    });
    const cfg = dev => ({ server: dav.server, folder: '自检 同步', auth, device: dev, what: { entries: true, notes: true, files: true, settings: true } });
    r.test = await SY.davTest(ctx(A), cfg('A'));
    const imp = await D.files.import({ src: INIT.smoke + '/download (1).pdf', dir: A, name: '论文/泮伟江_2017_二值代码', mode: 'copy' });
    const note = await D.files.noteCreate({ dir: A, name: '笔记/泮伟江_2017_二值代码', content: '# 笔记\n\n- 要点' });
    const t = Date.now();
    const entries = [{ id: 's1', type: 'cn_article', data: { authors: '泮伟江', title: '法律的二值代码性与复杂性化约', journal: '环球法律评论', year: '2017', issue: '4' }, t, mt: t, tags: ['自检'],
      files: [{ rel: imp.rel, orig: 'download (1).pdf', size: imp.size, t }], note: { rel: note.rel } }];
    const ra = await SY.davSync(ctx(A), cfg('A'), { entries, tombs: {}, settings: { bibNum: 'square' }, setMt: t }, { last: {} });
    r.A = ra.stats.up + ' 个文件上传';
    const rb = await SY.davSync(ctx(B), cfg('B'), { entries: [], tombs: {}, settings: {}, setMt: 0 }, { last: {} });
    const st = await D.files.stat({ dir: B, rels: [imp.rel, note.rel] });
    r.B = rb.entries.length + ' 条条目，下载 ' + rb.stats.down + ' 个文件，附件 ' + (st[imp.rel] ? st[imp.rel][0] + ' 字节' : '缺失') + '，笔记 ' + (st[note.rel] ? '有' : '缺失') + '，设置 ' + (rb.settings && rb.settings.bibNum);
    r.pdfSame = st[imp.rel] && st[imp.rel][0] === imp.size;
    // 库目录中的数据文件与冲突副本
    const w = await D.files.libdataWrite({ dir: A, content: SY.libFileBody(entries, {}) });
    const rd = await D.files.libdataRead({ dir: A });
    await D.files.import({ src: A + '/法学引注助手-文献库.json', dir: A, name: '法学引注助手-文献库 (冲突副本)', mode: 'copy' });
    const cf = await D.files.libdataConflicts({ dir: A });
    r.libdata = (w.mtime > 0) + ' / 读回 ' + SY.parseLibFile(rd.text).entries.length + ' 条 / 冲突副本 ' + cf.map(c => c[0]).join(',');
    return r;
  }
  async function ocrEval(D, rows) {
    const X = window.CiteParse, F = window.CiteFiles;
    const norm = s => String(s || '').normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{S}]/gu, '');
    const canonJ = s => norm((X.canonJournal ? X.canonJournal(String(s || '').normalize('NFKC')) : { name: s }).name || s);
    const fields = ['title', 'author', 'journal', 'year', 'issue'];
    const res = {};
    for (const mode of ['file', 'bare']) res[mode] = { n: 0, ocr: 0, ok: Object.fromEntries(fields.map(f => [f, 0])), silent: [], flaggedOk: 0 };
    for (const r of rows) {
      let file; try { file = await D.readAsFile(r.path); } catch (e) { continue; }
      inv('smoke_progress', { msg: `${rows.indexOf(r) + 1}/${rows.length} ${r.path.split('/').pop().slice(0, 30)}` });
      for (const mode of ['file', 'bare']) {
        const st = res[mode]; st.n++;
        let m = null;
        try { const doc = await F.readFile(new File([file], mode === 'file' ? r.path.split('/').pop() : 'download.pdf'), { onOcr: () => inv('smoke_progress', { msg: '  OCR ' + mode }) }); if (doc.ocr) st.ocr++; m = X.metaFromDoc(doc); } catch (e) { inv('smoke_progress', { msg: '  错误 ' + (e && e.message) }); continue; }
        const d = (m && m.data) || {}, uns = new Set(((m && m.unsure) || []).map(u => u.k));
        const ok = { title: !!d.title && norm(d.title) === norm(r.title), author: !!d.authors && norm(String(d.authors).split(/[、,，;；]/)[0]) === norm(String(r.authors).split('、')[0]),
          journal: !!d.journal && canonJ(d.journal) === canonJ(r.journal), year: String(d.year || '') === String(r.year || ''), issue: !r.issue || String(d.issue || '').replace(/^0+/, '') === String(r.issue).replace(/^0+/, '') };
        fields.forEach(f => { if (ok[f]) st.ok[f]++; });
        if (mode === 'file' && !ok.title) (st.wrongTitle = st.wrongTitle || []).push(`${d.title || '（无）'} ← 应为 ${r.title}${uns.has('title') ? '（已标待确认）' : ''}`);
        for (const [f, k] of [['title', 'title'], ['author', 'authors'], ['journal', 'journal'], ['year', 'year'], ['issue', 'issue']]) {
          if (!d[k]) continue;
          if (!ok[f] && !uns.has(k)) st.silent.push(`${f}：${r.path.split('/').pop().slice(0, 26)} → ${d[k]}（应为 ${f === 'author' ? r.authors : r[f]}）`);
          if (ok[f] && uns.has(k)) st.flaggedOk++;
        }
      }
    }
    for (const mode of ['file', 'bare']) { const st = res[mode]; st.pct = fields.map(f => `${f} ${Math.round(100 * st.ok[f] / Math.max(1, st.n))}%`).join('  '); st.silentCount = st.silent.length; st.silent = st.silent.slice(0, 15); delete st.ok; }
    return res;
  }
  // 开发自检（仅在设置了 LCI_SMOKE 环境变量时运行，只操作该临时目录）
  if (INIT.smoke) window.addEventListener('load', () => setTimeout(async () => {
    const D = window.desktop, out = { desktop: true, platform: D.platform };
    try {
      document.getElementById('qIn').value = '泮伟江. 《法律的二值代码性与复杂性化约》. 环球法律评论 39, 期 4 (2017): 46～59.';
      document.getElementById('qGo').click();
      out.cite = document.getElementById('citeOut').innerText;
      out.logo = !!document.querySelector('.app-icon svg');
      const dir = INIT.smoke + '/lib', src = INIT.smoke + '/download (1).pdf';
      out.import = await D.files.import({ src, dir, name: '泮伟江_2017_法律的二值代码性', mode: 'copy' });
      out.dup = await D.files.import({ src, dir, name: '泮伟江_2017_法律的二值代码性', mode: 'copy' });
      out.renamed = await D.files.rename({ dir, rel: out.import.rel, name: '论文/泮伟江_改名后' });
      out.exists = await D.files.exists({ dir, rels: [out.renamed.rel, 'nope.pdf'] });
      out.escape = await D.files.rename({ dir, rel: '../../etc/passwd', name: 'x' });
      out.moved = await D.files.move({ from: dir, to: INIT.smoke + '/lib2', rels: [out.renamed.rel] });
      const f = await D.readAsFile(src); out.readFile = f.size + ' bytes, path ' + !!D.pathForFile(f);
      const lib = await CiteFiles.loadPdfJs(); out.pdfjs = !!lib.getDocument;
      const r = await D.request({ url: 'https://api.crossref.org/works/10.2307/794586', method: 'GET', headers: {} });
      out.netRequest = r.status;
      const v = await CiteOnline.verify({ type: 'en_article', data: { authors: 'Charles A. Reich', title: 'The New Property' }, conf: 'mid', notes: [] });
      out.online = CiteTypes.formatCitation(v.type, v.data).plain;
      // 同步自检：自检目录中有 dav.json（{ "server": "http://127.0.0.1:端口/", "user", "pass" }）时运行
      let dav = null; try { dav = JSON.parse(await (await D.readAsFile(INIT.smoke + '/dav.json')).text()); } catch (e) { /* 没有则跳过 */ }
      if (dav) out.sync = await syncSmoke(D, dav);
      // 识别评测：自检目录中有 ocr-eval.json（[{ path, title, authors, journal, year, issue }]）时运行
      let ev = null; try { ev = JSON.parse(await (await D.readAsFile(INIT.smoke + '/ocr-eval.json')).text()); } catch (e) { /* 没有则跳过 */ }
      if (ev) out.ocrEval = await ocrEval(D, ev);
    } catch (e) { out.error = String(e && e.message || e); }
    inv('smoke_report', { report: out });
  }, 600));
})();
