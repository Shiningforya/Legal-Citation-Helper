#!/usr/bin/env python3
"""从 CSSCI 目录（../CSSCI 25-26.md）提取法学、综合性社会科学、高校学报期刊名，生成 core0-journals.js"""
import io, os, re, json
here = os.path.dirname(os.path.abspath(__file__))
t = io.open(os.path.join(here, '..', 'CSSCI 25-26.md'), encoding='utf-8').read()
heads = re.findall(r'\n（[一二三四五六七八九十]+）(\S+)', t)
bodies = re.split(r'\n（[一二三四五六七八九十]+）', t)[1:]
WANT = {'法学': 'law', '综合性社会科学': 'general', '高校学报': 'univ'}
TAIWAN = {'月旦法学', '政大法学评论', '中研院法学期刊'}
items = []
for h, body in zip(heads, bodies):
    if h not in WANT: continue
    for line in body.split('\n'):
        if not re.match(r'\s*1\s', line): continue
        for p in re.split(r'(?:(?<=\s)|(?<=\))|(?<=）)|^)\s*\d{1,3}\s+', line.strip()):
            p = p.strip()
            if p and '藏文' not in p: items.append((WANT[h], p))
def canon(n):
    n = re.sub(r'\s*\(\s*', '（', n); n = re.sub(r'\s*\)\s*', '）', n)
    n = n.replace('。', '·')
    return n
journals, alias, bares = {}, {}, {}
for cat, raw in items:
    c = canon(raw)
    if c == '法律科学（西北政法大学学报）':      # 第43条：有别名的写主要名称
        alias[c] = '法律科学'; c = '法律科学'
    if c == '月旦法学': alias['月旦法学杂志'] = c
    journals[c] = {'cat': cat, 'tw': c in TAIWAN}
    m = re.match(r'^(.+?学报)（(.+)）$', c)
    if m:
        bare = m.group(1)
        bares.setdefault(bare, []).append(c)  # 北京大学学报 → 北京大学学报（哲学社会科学版）
        v = m.group(2)
        for full, short in (('哲学社会科学版', '哲社版'), ('人文社会科学版', '人文社科版'), ('社会科学版', '社科版')):
            if v == full: alias[bare + '（' + short + '）'] = c
for b, lst in bares.items():
    if len(lst) == 1: alias[b] = lst[0]
# 手册推荐使用的法学期刊（非 CSSCI 或集刊）
for extra in ['北大法律评论', '人民司法', '法学评论', '中国法律评论', '中国应用法学', '台大法学论丛']:
    journals.setdefault(extra, {'cat': 'law', 'tw': extra == '台大法学论丛'})
alias['国立台湾大学法学论丛'] = '台大法学论丛'
js = '/* 自动生成：python3 gen_journals.py（来源：CSSCI 来源期刊目录 2025—2026 法学、综合性社会科学、高校学报） */\n'
js += '(function (root) {\n\'use strict\';\n'
js += 'const JOURNALS = ' + json.dumps(journals, ensure_ascii=False) + ';\n'
js += 'const JOURNAL_ALIAS = ' + json.dumps(alias, ensure_ascii=False) + ';\n'
js += 'root.CiteJournals = { JOURNALS, JOURNAL_ALIAS };\n})(typeof globalThis !== \'undefined\' ? globalThis : this);\n'
io.open(os.path.join(here, 'core0-journals.js'), 'w', encoding='utf-8').write(js)
print(len(journals), 'journals,', len(alias), 'aliases')
