#!/usr/bin/env python3
"""Converts a Common Paper standard-terms Markdown file (CC BY 4.0) to the numbered plain text in samples/library/.
Changes made: Markdown/HTML markup removed, curly quotes made straight, nested list items written with their
section numbers (1.1, 1.2 ...). Wording and numbering are otherwise unchanged. Usage: convert-common-paper.py SRC.md TITLE DST.txt"""
import re, sys
def plain(s):
    s = re.sub(r'<span[^>]*>(.*?)</span>', r'\1', s)
    s = re.sub(r'\*\*(.*?)\*\*', r'\1', s)
    s = s.replace('“','"').replace('”','"').replace('’',"'").replace('‘',"'")
    s = re.sub(r'\[([^\]]+)\]\([^)]+\)', r'\1', s)
    return re.sub(r'[ \t]+', ' ', s).strip()
def convert(md, title):
    out = [title, '']
    top = 0; sub = 0
    for line in md.split('\n'):
        if not line.strip() or line.startswith('#'): continue
        m = re.match(r'^(\s*)(\d+)\.\s+(.*)$', line)
        if not m:
            out[-1] += ' ' + plain(line); continue
        ind, body = len(m.group(1)), m.group(3)
        if ind == 0:
            top += 1; sub = 0
            h = re.match(r'<span class="header_2">(.*?)</span>\s*$', body)
            if h: out += ['', f'{top}. {plain(h.group(1))}']
            else:
                h2 = re.match(r'\*\*(.+?)\*\*\.\s*(.*)$', body)
                if h2: out += ['', f'{top}. {plain(h2.group(1))}. {plain(h2.group(2))}']
                else: out += [f'{top}.1 {plain(body)}']
        else:
            sub += 1
            out.append(f'{top}.{sub} {plain(body)}')
    return '\n'.join(out).strip() + '\n'
src, title, dst = sys.argv[1:4]
open(dst, 'w').write(convert(open(src).read(), title))
