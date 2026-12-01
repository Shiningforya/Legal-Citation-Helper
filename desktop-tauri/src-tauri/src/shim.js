/* 桌面版（Tauri）桥接：在页面脚本之前注入，提供 window.desktop */
(function () {
  'use strict';
  const INIT = window.__DESKTOP_INIT__ || {};
  const inv = (cmd, args) => window.__TAURI_INTERNALS__.invoke(cmd, args || {});
  const cache = INIT.store || {};
  const secrets = INIT.secrets || {};

  async function readAsFile(p) {
    const buf = await inv('read_file', { path: p });
    const f = new File([buf], p.split(/[\\/]/).pop());
    Object.defineProperty(f, '__path', { value: p });
    return f;
  }

  window.desktop = {
    shell: 'tauri',
    platform: INIT.platform,
    secretEncrypted: true,
    storeGet: (k, d) => (Object.prototype.hasOwnProperty.call(cache, k) ? cache[k] : d),
    storeSet: (k, v) => {
      if (v === null || v === undefined) delete cache[k]; else cache[k] = v;
      inv('store_set', { key: k, value: v === undefined ? null : v }).catch(e => console.error(e));
    },
    getSecret: k => secrets[k] || '',
    setSecret: (k, v) => {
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
    } catch (e) { out.error = String(e && e.message || e); }
    inv('smoke_report', { report: out });
  }, 600));
})();
