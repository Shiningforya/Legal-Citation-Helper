#!/usr/bin/env python3
"""把 src/ 下的样式与脚本内联为单个离线 HTML：../法学引注助手.html"""
import io, os, re
here = os.path.dirname(os.path.abspath(__file__))
read = lambda n: io.open(os.path.join(here, n), encoding='utf-8').read()
core = ['core0-journals.js', 'core1-util.js', 'core2-people.js', 'core3-types-zh.js', 'core4-types-foreign.js', 'core5-parse.js', 'core5b-journal.js', 'core5c-more.js', 'core5d-mixed.js', 'core5e-forms.js', 'core6-loose.js', 'core6b-docmeta.js', 'core6c-pdfmeta.js', 'core6d-thesis.js', 'core7-export.js', 'core8-manuscript.js', 'files.js', 'ai.js', 'online.js', 'sync.js']
js = '\n'.join(read(f) for f in core) + '\n' + read('ui.js')
assert '</script' not in js.lower()
import urllib.parse
logo = read('logo-l.svg')                                   # 由 desktop/scripts/logo.js 生成的“L”小标志
inner = re.search(r'<svg x=[^>]*>(.*)</svg></svg>$', logo, re.S).group(1)
html = read('template.html').replace('/*__CSS__*/', read('style.css')).replace('/*__JS__*/', js)
html = html.replace('<!--__LOGO_L__-->', '<svg viewBox="0 10 210 210" aria-hidden="true">' + inner + '</svg>')
html = html.replace('__FAVICON__', 'data:image/svg+xml,' + urllib.parse.quote(logo))
# 版本号取自桌面版配置，供“检查更新”比较
import json
version = json.load(io.open(os.path.join(here, '..', 'desktop-tauri', 'src-tauri', 'tauri.conf.json'), encoding='utf-8'))['version']
html = html.replace('__APP_VERSION__', version)
out = os.path.join(here, '..', '法学引注助手.html')
io.open(out, 'w', encoding='utf-8').write(html)
print('written', os.path.normpath(out), len(html.encode('utf-8')) // 1024, 'KB')
# 桌面版资源：desktop-tauri/app/index.html + 本地 pdf.js（离线可用）
import shutil
pdfjs = os.path.join(here, 'vendor', 'pdfjs')
for d in ('desktop-tauri', 'desktop'):
    if not os.path.isdir(os.path.join(here, '..', d)): continue
    app_dir = os.path.join(here, '..', d, 'app')
    os.makedirs(os.path.join(app_dir, 'vendor', 'pdfjs'), exist_ok=True)
    io.open(os.path.join(app_dir, 'index.html'), 'w', encoding='utf-8').write(html)
    for f in ('pdf.min.js', 'pdf.worker.min.js'):
        shutil.copy(os.path.join(pdfjs, f), os.path.join(app_dir, 'vendor', 'pdfjs', f))
    print('desktop resources updated:', d)
