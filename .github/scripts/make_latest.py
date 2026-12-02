"""生成程序内更新用的 latest.json：版本号、更新说明、各平台更新包的地址与签名。

用法：python make_latest.py <产物目录> <更新说明>
"""
import datetime
import json
import pathlib
import sys

REPO = 'https://github.com/Shiningforya/Legal-Citation-Helper'
out, notes = pathlib.Path(sys.argv[1]), sys.argv[2]
ver = json.loads(pathlib.Path('desktop-tauri/src-tauri/tauri.conf.json').read_text(encoding='utf-8'))['version']
files = {
    'darwin-aarch64': f'Legal-Citation-Helper_{ver}_macos_arm64.app.tar.gz',
    'windows-x86_64': f'Legal-Citation-Helper_{ver}_windows_x64-setup.exe',
}
platforms = {}
for key, name in files.items():
    assert (out / name).is_file(), f'缺少 {name}'
    platforms[key] = {
        'url': f'{REPO}/releases/download/v{ver}/{name}',
        'signature': (out / f'{name}.sig').read_text(encoding='utf-8').strip(),
    }
latest = {
    'version': ver,
    'notes': notes,
    'pub_date': datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'),
    'platforms': platforms,
}
(out / 'latest.json').write_text(json.dumps(latest, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
print(ver, list(platforms))
