#!/usr/bin/env python3
"""Build the CUAD evaluation subset (rules-only path) from CUADv1.json.

Usage: python3 -I scripts/cuad-subset.py /path/to/CUADv1.json
Source: https://github.com/TheAtticusProject/cuad/raw/main/data.zip (CC BY 4.0).

Selection and split are fixed BEFORE any tuning and do not look at engine output:
  * contracts of 4,000-50,000 characters (the size range a single upload is meant for),
  * excluding the three contracts already used in the hand-labelled external set,
  * ordered by SHA-1 of the CUAD title, first 40 -> dev, next 40 -> test (split by contract).
Only the expert annotations of the target categories (see TARGET) are kept.
"""
import hashlib, json, sys

TARGET = [
    'Uncapped Liability', 'Cap On Liability', 'Liquidated Damages', 'Termination For Convenience',
    'Renewal Term', 'Notice Period To Terminate Renewal', 'Non-Compete', 'Exclusivity',
    'No-Solicit Of Customers', 'Ip Ownership Assignment', 'Minimum Commitment', 'Change Of Control',
    'Most Favored Nation', 'Covenant Not To Sue',
]
USED = ('DataCallTechnologies_20060918', 'BLACKBOXSTOCKSINC', 'XACCT Technologies')

data = json.load(open(sys.argv[1]))['data']
pool = [d for d in data if 4000 <= len(d['paragraphs'][0]['context']) <= 50000 and not d['title'].startswith(USED)]
pool.sort(key=lambda d: hashlib.sha1(d['title'].encode()).hexdigest())
out = {'source': 'CUAD v1 (The Atticus Project), CC BY 4.0, https://www.atticusprojectai.org/cuad',
       'selection': __doc__.strip(), 'targetCategories': TARGET, 'poolSize': len(pool), 'contracts': []}
for i, d in enumerate(pool[:80]):
    ctx = d['paragraphs'][0]['context']
    spans = []
    for q in d['paragraphs'][0]['qas']:
        cat = q['id'].split('__')[-1]
        if cat in TARGET:
            for a in q['answers']:
                spans.append({'category': cat, 'start': a['answer_start'], 'text': a['text']})
    out['contracts'].append({'title': d['title'], 'split': 'dev' if i < 40 else 'test',
                             'sha256': hashlib.sha256(ctx.encode()).hexdigest(), 'text': ctx, 'spans': spans})
json.dump(out, open('samples/external/cuad-eval-subset.json', 'w'), indent=0)
print(len(pool), 'eligible;', sum(len(c['spans']) for c in out['contracts']), 'target spans in 80 contracts')
