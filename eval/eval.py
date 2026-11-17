#!/usr/bin/env python3
"""Score the tool against an editor's picks.
  python eval/eval.py --pred outputs/promos_ranked.json --gold eval/gold.csv
gold.csv columns: episode,start,end   (mm:ss or seconds; one row per promo a human editor would post)
Reports, for several k: recall@k (share of gold promos matched by a top-k prediction) and
precision@k (share of top-k predictions that match some gold promo). Match = time overlap >= 50% of the shorter clip."""
import argparse, csv, json


def sec(v):
    v = str(v).strip()
    if ':' in v:
        m, s = v.split(':'); return int(m) * 60 + float(s)
    return float(v)


def overlap(a0, a1, b0, b1):
    return max(0.0, min(a1, b1) - max(a0, b0)) / max(0.01, min(a1 - a0, b1 - b0))


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('--pred', required=True); ap.add_argument('--gold', required=True)
    ap.add_argument('--thr', type=float, default=0.5); a = ap.parse_args()
    raw = json.load(open(a.pred))
    pred = []
    for p in raw:   # accepts run.py output or the web app's output
        if 'segments' in p:
            s = p['segments'][0]; pred.append((p['episode'], sec(s['start']), sec(s['end'])))
        else:
            pred.append((p['episode'], sec(p['start']), sec(p['end'])))
    gold = [(int(r['episode']), sec(r['start']), sec(r['end'])) for r in csv.DictReader(open(a.gold))]
    hit = lambda g, p: g[0] == p[0] and overlap(g[1], g[2], p[1], p[2]) >= a.thr
    print(f'{len(gold)} gold promos, {len(pred)} predicted')
    for k in (5, 10, 20, len(pred)):
        top = pred[:k]
        rec = sum(any(hit(g, p) for p in top) for g in gold) / len(gold)
        prec = sum(any(hit(g, p) for g in gold) for p in top) / len(top)
        print(f'  top-{k:<3} recall {rec:.2f}   precision {prec:.2f}')
    missed = [g for g in gold if not any(hit(g, p) for p in pred)]
    print('Missed gold promos (study these, they are your failure analysis):', missed or 'none')


if __name__ == '__main__':
    main()
