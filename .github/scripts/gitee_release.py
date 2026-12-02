"""把一个版本的发布文件传到 Gitee 发行版（国内下载线路）。

用法：GITEE_TOKEN=… python gitee_release.py <标签> <文件目录> <更新说明>
只新建发行版、补传缺少的文件，不删除任何内容；同名且大小相同的文件跳过。
"""
import json
import os
import pathlib
import sys
import urllib.error
import urllib.parse
import urllib.request
import uuid

OWNER_REPO = 'Shiningforya/Legal-Citation-Helper'
API = f'https://gitee.com/api/v5/repos/{OWNER_REPO}'
TOKEN = os.environ['GITEE_TOKEN']
UA = {'User-Agent': 'legal-citation-helper-ci'}


def call(method, path, form=None, file=None, timeout=300):
    """令牌放在表单里，不出现在地址中"""
    data, headers = None, dict(UA)
    if file is not None:
        b = uuid.uuid4().hex
        parts = [f'--{b}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode() for k, v in {'access_token': TOKEN, **(form or {})}.items()]
        parts.append(f'--{b}\r\nContent-Disposition: form-data; name="file"; filename="{file.name}"\r\nContent-Type: application/octet-stream\r\n\r\n'.encode() + file.read_bytes() + b'\r\n')
        data = b''.join(parts) + f'--{b}--\r\n'.encode()
        headers['Content-Type'] = f'multipart/form-data; boundary={b}'
    elif form is not None:
        data = urllib.parse.urlencode({'access_token': TOKEN, **form}).encode()
    req = urllib.request.Request(API + path, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            t = r.read().decode('utf-8', 'replace')
            return r.status, json.loads(t) if t.strip() else None
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode('utf-8', 'replace')[:300].replace(TOKEN, '***')


def main():
    tag, folder, notes = sys.argv[1], pathlib.Path(sys.argv[2]), sys.argv[3]
    code, rel = call('GET', f'/releases/tags/{tag}')
    if not (code == 200 and isinstance(rel, dict) and rel.get('id')):
        code, rel = call('POST', '/releases', {'tag_name': tag, 'name': tag, 'body': notes or tag, 'prerelease': 'false', 'target_commitish': 'main'})
        if code not in (200, 201):
            sys.exit(f'建立发行版失败：{code} {rel}')
        print('已建立发行版', tag)
    rid = rel['id']
    code, have = call('GET', f'/releases/{rid}/attach_files?per_page=100')
    have = {a['name']: a.get('size') for a in have} if code == 200 and isinstance(have, list) else {}
    failed = 0
    for f in sorted(p for p in folder.iterdir() if p.is_file()):
        if have.get(f.name) == f.stat().st_size:
            print('已存在，跳过', f.name)
            continue
        for attempt in range(3):
            code, r = call('POST', f'/releases/{rid}/attach_files', {}, f)
            if code in (200, 201):
                print('已上传', f.name, f.stat().st_size, r.get('browser_download_url', '') if isinstance(r, dict) else '')
                break
            print(f'上传失败（第 {attempt + 1} 次）', f.name, code, r)
        else:
            failed += 1
    if failed:
        sys.exit(f'{failed} 个文件没有传上')


main()
