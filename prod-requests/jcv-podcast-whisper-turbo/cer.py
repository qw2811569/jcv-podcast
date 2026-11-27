"""Read aligned UTF-8 narration excerpts; report only character counts."""
import argparse
import json
from pathlib import Path
import unicodedata


def normalize(text, converter):
    text = converter.convert(unicodedata.normalize('NFKC', text).casefold())
    return ''.join(c for c in text if unicodedata.category(c)[0] in 'LMN')


def distance(ref, hyp):
    row = list(range(len(hyp) + 1))
    for i, a in enumerate(ref, 1):
        new = [i]
        for j, b in enumerate(hyp, 1):
            new.append(min(row[j] + 1, new[-1] + 1, row[j-1] + (a != b)))
        row = new
    return row[-1]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('files', nargs=6, type=Path, metavar='PATH',
                        help='ref1 turbo1 ref2 turbo2 ref3 turbo3 (plain narration, no timestamps)')
    args = parser.parse_args()
    from opencc import OpenCC
    converter = OpenCC('s2twp')
    segments = []
    for ref, hyp in zip(args.files[::2], args.files[1::2]):
        a, b = (normalize(path.read_text(encoding='utf-8-sig'), converter) for path in (ref, hyp))
        if not a or max(len(a), len(b)) > 5000:
            parser.error('reference must be non-empty; excerpts must have at most 5000 characters')
        segments.append({'reference_chars': len(a), 'edits': distance(a, b)})
    n = sum(x['reference_chars'] for x in segments)
    edits = sum(x['edits'] for x in segments)
    print(json.dumps({'segments': segments, 'reference_chars': n, 'edits': edits,
                      'cer_percent': round(100 * edits / n, 3),
                      'cer_pass': n >= 600 and 100 * edits <= 12 * n and
                      all(100 * x['edits'] <= 20 * x['reference_chars'] for x in segments)}))


if __name__ == '__main__':
    main()
