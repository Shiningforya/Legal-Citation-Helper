"""生成 GitHub Pages 的下载页：python make_index.py <文件目录>"""
import html
import json
import pathlib
import sys

site = pathlib.Path(sys.argv[1])
latest = json.loads((site / 'latest.json').read_text(encoding='utf-8'))
ver, notes = latest['version'], latest['notes']
name = f'Legal-Citation-Helper_{ver}_'
items = [('macOS（Apple 芯片）', name + 'macos_arm64.dmg', ''), ('Windows', name + 'windows_x64-setup.exe', ''), ('网页版（单个 HTML 文件）', name + 'web.html', ' download')]
links = ''
for label, f, attr in items:
    assert (site / f).is_file(), f'缺少 {f}'
    links += f'<li><a href="{f}"{attr}>{label}</a></li>'
(site / 'index.html').write_text(f'''<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>法学引注助手</title>
<style>:root{{color-scheme:light dark}}body{{font:16px/1.7 system-ui,sans-serif;max-width:640px;margin:12vh auto;padding:0 20px}}h1{{font-size:26px;margin:0 0 4px}}small{{opacity:.7}}li{{margin:6px 0}}</style></head>
<body><h1>法学引注助手 {ver}</h1><p><small>{html.escape(notes)}</small></p><ul>{links}</ul>
<p>项目主页：<a href="https://github.com/Shiningforya/Legal-Citation-Helper">GitHub</a> · <a href="https://gitee.com/Shiningforya/Legal-Citation-Helper">Gitee</a></p></body></html>
''', encoding='utf-8')
print('index.html', ver)
