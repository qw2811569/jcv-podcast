"""Render the captured terminal screen; this reads no task API or product."""
from pathlib import Path
import hashlib
import json
import re
import sys
import unicodedata

root = Path(__file__).resolve().parent
raw = (root / 'tui.raw').read_bytes()
source_raw_bytes = len(raw)
if '--assistant-frame-offset' in sys.argv:
    offset = int(sys.argv[sys.argv.index('--assistant-frame-offset')+1])
    position = raw.rfind(b'Assistant')
    assert position >= 0
    frame_end = position-1
    for _ in range(offset+1):
        frame_end = raw.find(b'\x1b[?25l', frame_end+1)
        assert frame_end >= 0
    raw = raw[:frame_end+len(b'\x1b[?25l')]
elif '--last-assistant-frame' in sys.argv:
    position = raw.rfind(b'Assistant')
    assert position >= 0
    frame_end = raw.find(b'\x1b[?25l', position)
    assert frame_end >= 0
    raw = raw[:frame_end + len(b'\x1b[?25l')]
elif '--middle-final-frame' in sys.argv:
    position = raw.rfind(b'Assistant')
    position = raw.find(b'Testing', position)
    assert position >= 0
    frame_end = raw.find(b'\x1b[?25l', position)
    assert frame_end >= 0
    raw = raw[:frame_end + len(b'\x1b[?25l')]
elif '--last-testing-frame' in sys.argv:
    position = raw.rfind(b'Testing')
    assert position >= 0
    frame_end = raw.find(b'\x1b[?25l', position)
    assert frame_end >= 0
    raw = raw[:frame_end + len(b'\x1b[?25l')]
text = raw.decode(errors='replace')
csi = re.compile(r'\x1b\[([0-?]*)([ -/]*)([@-~])')
grid = [[' '] * 240 for _ in range(60)]
x = y = i = 0
while i < len(text):
    char = text[i]
    if char == '\x1b':
        if i + 1 >= len(text):
            break
        if text[i + 1] == '[':
            match = csi.match(text, i)
            if not match:
                i += 1
                continue
            parameters, _, operation = match.groups()
            args = [int(value) if value else 0 for value in parameters.split(';')] if parameters and not parameters.startswith(('?', '>', '<')) else []
            count = args[0] if args and args[0] else 1
            if operation in ('H', 'f'):
                y = max(0, min(59, count - 1))
                x = max(0, min(239, (args[1] if len(args) > 1 and args[1] else 1) - 1))
            elif operation == 'J':
                mode = args[0] if args else 0
                if mode == 2:
                    grid = [[' '] * 240 for _ in range(60)]
                elif mode == 0:
                    grid[y][x:] = [' '] * (240 - x)
                    for row in range(y + 1, 60):
                        grid[row] = [' '] * 240
            elif operation == 'K':
                mode = args[0] if args else 0
                if mode == 2:
                    grid[y] = [' '] * 240
                elif mode == 1:
                    grid[y][:x + 1] = [' '] * (x + 1)
                else:
                    grid[y][x:] = [' '] * (240 - x)
            elif operation == 'A':
                y = max(0, y - count)
            elif operation == 'B':
                y = min(59, y + count)
            elif operation == 'C':
                x = min(239, x + count)
            elif operation == 'D':
                x = max(0, x - count)
            i = match.end()
            continue
        if text[i + 1] == ']':
            ends = [position for position in (text.find('\x07', i + 2), text.find('\x1b\\', i + 2)) if position >= 0]
            if not ends:
                break
            end = min(ends)
            i = end + (2 if text[end:end + 2] == '\x1b\\' else 1)
            continue
        i += 2
        continue
    if char == '\r':
        x = 0
    elif char == '\n':
        y = min(59, y + 1)
    elif ord(char) >= 32:
        zero_width = unicodedata.combining(char) or char == '\u200d' or 0xfe00 <= ord(char) <= 0xfe0f
        emoji_presentation = i + 1 < len(text) and text[i + 1] == '\ufe0f'
        width = 0 if zero_width else 2 if emoji_presentation or unicodedata.east_asian_width(char) in 'WF' else 1
        if width == 0 and x > 0:
            grid[y][x - 1] += char
        elif width and x < 240:
            grid[y][x] = char
            if width == 2 and x + 1 < 240:
                grid[y][x + 1] = ''
            x = min(240, x + width)
    i += 1
screen = '\n'.join(''.join(row).rstrip() for row in grid) + '\n'
name = sys.argv[1] if len(sys.argv) > 1 else 'screen-end.txt'
assert '/' not in name and name.endswith('.txt')
(root / name).write_text(screen)
print(screen)
print(json.dumps({'source_raw_bytes': source_raw_bytes, 'raw_bytes_rendered': len(raw), 'raw_sha256_rendered': hashlib.sha256(raw).hexdigest(), 'screen_file': name, 'screen_sha256': hashlib.sha256(screen.encode()).hexdigest()}))
