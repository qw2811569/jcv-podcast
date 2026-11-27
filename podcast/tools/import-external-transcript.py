#!/usr/bin/env python3
"""Prepare one JP-101 mlx-whisper transcript for the existing append-only client."""

import argparse
from decimal import Decimal
import hashlib
import json
import os
from pathlib import Path
import re
import stat
import sys
import tempfile
import unicodedata
from urllib.parse import urlsplit


EPISODES = ('ep34', 'ep35', 'ep37', 'ep40', 'ep46', 'ep47', 'ep48', 'ep53')
HEADING = '# 逐字稿（未校對 · 來源音檔身分未確認 · 含 0 支短影音標記 · ASR 初稿未聽校）'
UNKNOWN = 'unknown'
# High-confidence one-way indicators only; shared forms such as 后/台/只 are not evidence.
SIMPLIFIED = frozenset(
    '义习乡书买乱产亲仅从仓仪们众优会伦伟传伤体债偿儿党兰关兴养写军农冲决况冻净减'
    '几击划创剑剂剧办务动势区华协单卖卢卫却厂历厉压厌县参双发变叙叶号叹听启员呛'
    '呐响哑喷团围园图圆圣场坏块坚坛坝坟垫墙壮声处备复够头夹夺奥妆妇妈娱婴学宁'
    '实审宪宫宽宾对寻导寿将尝层属岁岛岭峡币帅师帐帜帮干并广庄庆库应庙废开异张'
    '弥弹强归录彻径忆态怀怜总恋恶恼悦悬惊惯愿戏户执扩扫扬扰抚护报拨择挂挤挥捞'
    '损换据掷掺揽搀携摄摆摇撑敌数断无旧时显晋晒晓晕暂术机杀杂权条来杨极构枪柜'
    '标栋栏样桥桨梦检楼榄欢欧歼殴毁毕毙气汇汉汤沟沧沪泪泻洁测济浑浓润涨涌涛'
    '涡涣涧涩渊渐渔湾湿溃满滤滨滩潇潜澜濑灭灯灵灾炉点烂烛烟烦烧热焕爱爷牵牺'
    '犹状独狭狮猎猪猫献环现玛琐电画畅痉瘫疗皱监盖盘睁瞒矿码砖础确碟礼祸种积'
    '称稳穷窍窑窜窍窝窥窦竞笃笋笔笺笼签简箩篮篱类粮紧纠红纤纱纲纳纵纷纸纹纺'
    '纽线织终组细绅绍经绑结绕绘给绚绝统继绣绩绪续绳维绵综绿缀缆缓缔编缘缚缝'
    '缠缩缴网罗罚罢职联肠肤肿胀胁胆胜胶脉脏脑脚脱脸腊腻腾舆舰舱艳艺节芜芦苇'
    '苍苏苹茎荐荚荣荤荧药莹获萝营萨葱蒋蓝蔷蔼虏虑虫虾蚀蚁蚕蛮衔补衬袜袭装'
    '裤见观规视览觉触誉计订认讨让训议讯记讲许论讶访设证评识诉词译试诗诚话诞'
    '诡询该详诫语误诱说请诸诺读课谁调谅谈谊谋谍谎谐谓谢谣谨谱谴贝贞负贡财责'
    '贤败账货质贩贪贫贬购贮贯贰贴贵贷贸费贺贻贼贾贿资赃赋赌赏赐赔赖赚赛赞'
    '赠赡赵赶趋跃践跷跻踊踌踪蹑躏车轨轩转轮软轰轴轻载轿较辅辆辈辉辊辐辑输辕'
    '辖辙辞边辽达过迈运还这进远违连迟适选逊递逻遗邮邹郑邻酝酱酿释鉴钉针钓钙'
    '钝钟钠钢钥钦钧钩钱钳钻铁铃铅铜铝铭铲银铸铺链销锁锂锈锅锤锦键锯锻镀镁'
    '镜镭镰镶长门闪闭问闯闲间闷闸闹闻阁阅阔队阳阴阵阶际陆陈陕险随隐隶难雏'
    '雳雾霉静韧韩韵页顶顷项顺须顽顾顿颁颂预颅领颈频颗题颜额颠颤风飘飞饥饭'
    '饮饰饱饲饵饶饺饼饿馅馆馈馋馒马驯驰驱驳驴驶驻驾驼骂骄骑骗骤骚骡髓鬓鱼'
    '鲁鲍鲜鲤鳄鳞鸟鸡鸣鸭鸽鹅鹏鹤鹦鹰麦黄齐齿龄龙龟'
) - set('划挂干撑规碟荐藍霉髓')
HAN = re.compile(r'[\u3400-\u4dbf\u4e00-\u9fff\U00020000-\U000323af]')
MAX_INPUT = 32 * 1024 * 1024
META_FIELDS = ('engine', 'model', 'initial_prompt', 'source_audio_url', 'source_audio_sha256')


def sha256(data):
    return hashlib.sha256(data).hexdigest()


def read_input(path):
    # Fixed input names; reject symlinks, devices and actively changing files.
    with os.fdopen(os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK), 'rb') as stream:
        before = os.fstat(stream.fileno())
        if not stat.S_ISREG(before.st_mode) or before.st_size > MAX_INPUT:
            raise ValueError(f'{path.name}: expected a regular file <= 32 MiB')
        data = stream.read(MAX_INPUT + 1)
        after = os.fstat(stream.fileno())
        if len(data) != before.st_size or (before.st_mtime_ns, before.st_ctime_ns) != (after.st_mtime_ns, after.st_ctime_ns):
            raise ValueError(f'{path.name}: input changed while reading')
    return data


def parse_json(raw, label):
    def unique(pairs):
        result = {}
        for key, value in pairs:
            if key in result:
                raise ValueError('duplicate JSON key')
            result[key] = value
        return result

    def reject_constant(_):
        raise ValueError('non-finite JSON number')

    try:
        obj = json.loads(raw.decode('utf-8'), parse_float=Decimal,
                         parse_constant=reject_constant, object_pairs_hook=unique)
    except (ValueError, RecursionError) as exc:
        raise ValueError(f'{label}: invalid JSON (UTF-8, unique keys, finite numbers required)') from exc
    return obj


def json_object(raw, label):
    obj = parse_json(raw, label)
    if not isinstance(obj, dict):
        raise ValueError(f'{label}: expected a JSON object')
    return obj


def validate_episode(data, episode, label, *, required=False):
    if 'episode' not in data and not required:
        return
    value = data.get('episode')
    if not ((type(value) is int and value == int(episode[2:])) or value == episode):
        raise ValueError(f'{label}: episode mismatch (expected {episode})')


def payload(text, label):
    if not isinstance(text, str):
        raise ValueError(f'{label}: expected text')
    text = text.strip()
    if not text or not any(c.isalnum() for c in text):
        raise ValueError(f'{label}: empty narration')
    if any(unicodedata.category(c) in ('Cc', 'Cf', 'Cs', 'Zl', 'Zp') for c in text):
        raise ValueError(f'{label}: embedded control character or line break')
    if any(marker in text for marker in ('奎叔：', '~~', '〔ASR·待確認〕')):
        raise ValueError(f'{label}: reserved Notion transcript markup')
    if len(text.encode('utf-16-le')) // 2 > 1991:
        raise ValueError(f'{label}: line exceeds the Notion transcript limit')
    return text


def timing(value, label):
    if type(value) not in (int, Decimal) or not 0 <= value <= 6000:
        raise ValueError(f'{label}: expected numeric seconds in [0, 6000]')
    return Decimal(value)


def sample_traditional(text):
    han = HAN.findall(text)
    if len(han) < 30:
        raise ValueError('traditional check: fewer than 30 Han characters')
    count = min(len(han), 4000)
    simplified = sum(han[i * (len(han) - 1) // (count - 1)] in SIMPLIFIED for i in range(count))
    if simplified * 100 > 2 * count:
        raise ValueError(f'traditional check: {simplified}/{count} simplified indicators (>2%)')
    return {'sampled_han': count, 'simplified_indicators': simplified, 'max_percent': 2}


def metadata(result, supplied):
    values = {}
    for key in META_FIELDS:
        left, right = result.get(key), supplied.get(key)
        known = [value for value in (left, right) if value is not None and value != UNKNOWN]
        if any(not isinstance(value, str) or not value.strip() or len(value) > 8192 or
               any(unicodedata.category(c) == 'Cs' for c in value) for value in known):
            raise ValueError(f'invalid provenance: {key}')
        if len(set(known)) > 1:
            raise ValueError(f'conflicting provenance: {key}')
        values[key] = known[0] if known else UNKNOWN
    if values['engine'] not in (UNKNOWN, 'mlx-whisper'):
        raise ValueError('provenance engine is not mlx-whisper')
    values['engine'] = 'mlx-whisper'  # This intake is designated for the MacBook mlx-whisper run.
    digest = values['source_audio_sha256']
    if digest != UNKNOWN and not re.fullmatch(r'[0-9a-f]{64}', digest):
        raise ValueError('invalid source audio SHA-256')
    url = values['source_audio_url']
    if url != UNKNOWN:
        try:
            parsed = urlsplit(url)
            cdn_version = (parsed.netloc == 'm.cdn.firstory.me' and
                           re.fullmatch(r'v=[0-9]{13}', parsed.query))
            valid = bool(parsed.hostname) and parsed.scheme == 'https' and not (
                parsed.username is not None or parsed.password is not None or ('?' in url and not cdn_version)
                or '#' in url or '\\' in url
                or re.search(r'[^\x21-\x7e]', url))
        except ValueError:
            valid = False
        if not valid:
            raise ValueError('source audio URL must be public HTTPS without credentials or fragment (only Firstory CDN version query allowed)')
    return values


def intake(input_dir, episode):
    json_name, text_name, meta_name, array_name, producer_name = (
        episode + suffix for suffix in ('.json', '.txt', '.provenance.json', '.segments.json', '.meta.json'))
    native = any(os.path.lexists(input_dir / n) for n in (json_name, meta_name))
    producer = any(os.path.lexists(input_dir / n) for n in (array_name, producer_name))
    if native and producer:
        raise ValueError('ambiguous intake: both native MLX and MacBook handoff filenames')
    inputs = {text_name: read_input(input_dir / text_name)}
    supplied, engine_details = {}, None
    if producer:
        for name in (array_name, producer_name):
            inputs[name] = read_input(input_dir / name)
        segments = parse_json(inputs[array_name], array_name)
        m = json_object(inputs[producer_name], producer_name)
        validate_episode(m, episode, producer_name, required=True)
        if (not isinstance(segments, list) or type(m.get('segments')) is not int or m['segments'] != len(segments)
                or m.get('machine_transcript_unreviewed') is not True or not isinstance(m.get('title'), str)
                or not m['title'].startswith(f'EP.{episode[2:]}｜')):
            raise ValueError(f'{producer_name}: episode title, segment count or review status mismatch')
        engine_details = m.get('engine', UNKNOWN)
        if (engine_details != UNKNOWN and (not isinstance(engine_details, str) or
                not re.fullmatch(r'mlx-whisper(?: [0-9][0-9A-Za-z.+-]*(?: \([^\r\n()]{1,150}\))?)?',
                                 engine_details))):
            raise ValueError(f'{producer_name}: unsupported engine')
        result = {'episode': m['episode'], 'segments': segments}
        supplied = {'engine': 'mlx-whisper', 'model': m.get('model'), 'initial_prompt': m.get('initial_prompt'),
                    'source_audio_url': m.get('audio_url'), 'source_audio_sha256': m.get('audio_sha256')}
        return inputs, array_name, text_name, result, supplied, engine_details
    inputs[json_name] = read_input(input_dir / json_name)
    result = json_object(inputs[json_name], json_name)
    validate_episode(result, episode, json_name)
    if os.path.lexists(input_dir / meta_name):
        inputs[meta_name] = read_input(input_dir / meta_name)
        supplied = json_object(inputs[meta_name], meta_name)
        validate_episode(supplied, episode, meta_name, required=True)
    return inputs, json_name, text_name, result, supplied, engine_details


def convert(input_dir, episode, output_root):
    input_dir, output_root = input_dir.resolve(strict=True), output_root.resolve()
    if output_root.is_relative_to(input_dir):
        raise ValueError('staging cannot be created in the raw inputs directory')
    destination = output_root / episode
    if os.path.lexists(destination):
        raise ValueError(f'staging already exists: {episode}')
    inputs, json_name, text_name, result, supplied, engine_details = intake(input_dir, episode)
    if result.get('language', 'zh') not in ('zh', 'zh-TW', 'zh-Hant'):
        raise ValueError('mlx language is not Chinese (zh/zh-TW/zh-Hant)')
    segments = result.get('segments')
    if not isinstance(segments, list) or len(segments) < 10:
        raise ValueError('at least 10 segments required by the writer timecode sample')
    lines, timeline, skipped = [], [], []
    previous_end = Decimal(0)
    for i, segment in enumerate(segments, 1):
        label = f'segment {i}'
        if not isinstance(segment, dict):
            raise ValueError(f'{label}: expected a JSON object')
        start, end = (timing(segment.get(key), f'{label}.{key}') for key in ('start', 'end'))
        if start < previous_end or end < start:
            raise ValueError(f'{label}: timestamps overlap, reverse or have zero duration')
        previous_end = end
        raw_text = segment.get('text')
        if start == end:
            if isinstance(raw_text, str) and not raw_text.strip():
                skipped.append(i)
                continue
            raise ValueError(f'{label}: timestamps overlap, reverse or have zero duration')
        minute, second = divmod(int(start), 60)
        text = payload(raw_text, label)
        lines.append(f'[{minute:02}:{second:02}] {text}')
        timeline.append({'start_seconds': str(start), 'end_seconds': str(end), 'text': text})
    if len(timeline) < 10:
        raise ValueError('at least 10 narration segments required after skipping empty zero-duration markers')

    # MLX TXT writers can wrap lines or emit one segment per line. Ignore whitespace only.
    def compact(text):
        return ''.join(text.split())

    joined = ''.join(segment['text'] for segment in timeline)
    try:
        plain = inputs[text_name].decode('utf-8-sig')
    except UnicodeDecodeError as exc:
        raise ValueError('transcript TXT must be UTF-8') from exc
    if compact(plain) != compact(joined):
        timed_lines = plain.strip().splitlines()
        if len(timed_lines) != len(lines) or any(
                not re.match(r'^\[\d{2}:[0-5]\d\] ', given) or compact(given) != compact(wanted)
                for given, wanted in zip(timed_lines, lines)):
            raise ValueError('transcript TXT and JSON segment text differ (including any TXT timecodes)')
    if 'text' in result and (not isinstance(result['text'], str) or compact(result['text']) != compact(joined)):
        raise ValueError('JSON top-level text and segment text differ')
    traditional = sample_traditional(joined)
    narration = ('\n'.join(lines) + '\n').encode('utf-8')
    canonical = (HEADING + '\n\n').encode('utf-8') + narration
    if len(canonical) > 128 * 1024:
        raise ValueError('canonical exceeds 128 KiB JP-101 transfer limit')
    provenance = {
        'schema': 'jp101-external-transcript/v1',
        'episode': episode,
        'episode_binding': 'matching intake basenames' + (' and asserted metadata' if 'episode' in result or supplied else ''),
        'review_status': 'asr_draft',
        'audio_identity_verified': False,
        **metadata(result, supplied),
        'engine_details': engine_details or UNKNOWN,
        'input_timing_filename': json_name,
        'input_text_filename': text_name,
        'inputs_sha256': {name: sha256(raw) for name, raw in inputs.items()},
        'segments': len(timeline),
        'skipped_empty_zero_duration_segment_numbers': skipped,
        'traditional_sample': traditional,
    }

    def json_bytes(data):
        return (json.dumps(data, ensure_ascii=False, indent=2) + '\n').encode('utf-8')

    outputs = {'transcript.notion.md': canonical, 'source-narration.txt': narration,
               'timeline.json': json_bytes({'episode': episode, 'segments': timeline}),
               'provenance.json': json_bytes(provenance)}
    output_root.mkdir(mode=0o700, parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix=f'.{episode}-', dir=output_root) as temp:
        work = Path(temp) / episode
        work.mkdir(mode=0o700)
        for name, data in outputs.items():
            (work / name).write_bytes(data)
        (work / 'SHA256SUMS').write_text(
            ''.join(f'{sha256(data)}  {name}\n' for name, data in outputs.items()), encoding='ascii')
        if os.path.lexists(destination):
            raise ValueError(f'staging already exists: {episode}')
        work.rename(destination)
    return provenance


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--episode', required=True, choices=EPISODES)
    parser.add_argument('--input-dir', required=True, type=Path)
    parser.add_argument('--staged-root', required=True, type=Path)
    args = parser.parse_args()
    try:
        receipt = convert(args.input_dir, args.episode, args.staged_root)
    except OSError as exc:
        # Do not echo arbitrary paths or file contents on failure.
        print(f'REJECTED {args.episode}: {type(exc).__name__} (errno={exc.errno})', file=sys.stderr)
        return 2
    except ValueError as exc:
        print(f'REJECTED {args.episode}: {exc}', file=sys.stderr)
        return 2
    sample = receipt['traditional_sample']
    print(f'STAGED {args.episode} segments={receipt["segments"]} '
          f'simplified={sample["simplified_indicators"]}/{sample["sampled_han"]} READ_ONLY writes 0')
    return 0


if __name__ == '__main__':
    sys.exit(main())
