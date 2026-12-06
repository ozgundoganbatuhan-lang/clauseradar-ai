#!/usr/bin/env python3
"""Expert spans for the 13 clause types added in round 7 ("clause spotter"), on the SAME 80 contracts and the SAME
dev/test split as samples/external/cuad-eval-subset.json (selection and split do not depend on categories).

Usage: python3 -I scripts/cuad-subset-new.py /path/to/CUADv1.json
Writes samples/external/cuad-eval-spans-new.json (spans only, keyed by contract sha256; texts stay in the v1 file).
The category list below was fixed on 2026-12-06 BEFORE any rule for these categories was written.
"""
import hashlib, json, sys

NEW = [
    'License Grant', 'Anti-Assignment', 'Audit Rights', 'No-Solicit Of Employees', 'Insurance', 'Warranty Duration',
    'Post-Termination Services', 'Volume Restriction', 'Rofr/Rofo/Rofn', 'Joint Ip Ownership', 'Source Code Escrow',
    'Third Party Beneficiary', 'Non-Disparagement',
]
v1 = json.load(open('samples/external/cuad-eval-subset.json'))
want = {c['sha256']: c['split'] for c in v1['contracts']}
data = json.load(open(sys.argv[1]))['data']
out = {'source': v1['source'], 'note': __doc__.strip(), 'newCategories': NEW, 'contracts': []}
for d in data:
    ctx = d['paragraphs'][0]['context']
    h = hashlib.sha256(ctx.encode()).hexdigest()
    if h not in want:
        continue
    spans = []
    for q in d['paragraphs'][0]['qas']:
        cat = q['id'].split('__')[-1]
        if cat in NEW:
            for a in q['answers']:
                spans.append({'category': cat, 'start': a['answer_start'], 'text': a['text']})
    out['contracts'].append({'sha256': h, 'split': want[h], 'spans': spans})
assert len(out['contracts']) == 80, len(out['contracts'])
json.dump(out, open('samples/external/cuad-eval-spans-new.json', 'w'), indent=0)
for s in ('dev', 'test'):
    print(s, sum(len(c['spans']) for c in out['contracts'] if c['split'] == s), 'new-category spans')
