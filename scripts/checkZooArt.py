"""Preflight packed zoo poses. Run before accepting any new or edited exhibit art."""
import argparse
import hashlib
import json
from pathlib import Path
from PIL import Image, ImageDraw, ImageChops

ZOO = Path(__file__).resolve().parents[1] / "public/Games/Animal Champion/zoo"
CELL = 256


def islands(alpha):
    mask = alpha.point(lambda value: 255 if value >= 48 else 0)
    groups = []
    while mask.getbbox():
        box = mask.getbbox()
        x = box[0]
        y = next(y for y in range(box[1], box[3]) if mask.getpixel((x, y)))
        ImageDraw.floodfill(mask, (x, y), 128)
        group = mask.point(lambda v: 255 if v == 128 else 0)
        groups.append((group.histogram()[255], group.getbbox()))
        mask.paste(0, mask=group)
    return sorted(groups, reverse=True)


def check(strip):
    failures, poses = [], []
    if strip.size != (CELL * 4, CELL) or 'A' not in strip.getbands():
        return ['expected four transparent 256px cells']
    for index in range(4):
        frame = strip.crop((CELL * index, 0, CELL * (index + 1), CELL))
        alpha = frame.getchannel('A')
        groups = islands(alpha)
        box = alpha.point(lambda v: 255 if v >= 24 else 0).getbbox()
        if not box or not groups:
            failures.append(f'pose {index + 1} is empty')
            continue
        if min(box[0], box[1], CELL - box[2], CELL - box[3]) < 5:
            failures.append(f'pose {index + 1} reaches its cell guard band: {box}')
        if any(area >= 15 for area, _ in groups[1:]):
            failures.append(f'pose {index + 1} has detached artwork: {groups[1:3]}')
        if any(ImageChops.difference(alpha, other).getbbox() is None for other in poses):
            failures.append(f'pose {index + 1} duplicates a silhouette')
        poses.append(alpha)

    return failures


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--sheet', type=Path, help='optional large contact sheet for anatomy review')
    parser.add_argument('--record-reviewed', action='store_true', help='record accepted packed art after visual review')
    args = parser.parse_args()
    hashes = {}
    catalog = json.loads((ZOO / 'catalog.json').read_text())
    report = []
    sheet = Image.new('RGB', (4 * CELL + 150, len(catalog) * CELL), '#20303a') if args.sheet else None
    for row, animal in enumerate(catalog):
        path = ZOO / 'art' / (animal['id'] + '.webp')
        strip = Image.open(path)
        hashes[animal['id']] = hashlib.sha256(path.read_bytes()).hexdigest()
        report.extend(f"{animal['id']}: {failure}" for failure in check(strip))
        if sheet:
            y = row * CELL
            draw = ImageDraw.Draw(sheet)
            draw.text((8, y + 115), animal['id'], fill='white')
            for i in range(4):
                x = 150 + i * CELL
                draw.rectangle((x, y, x + CELL - 1, y + CELL - 1), fill=['#c6bdac', '#364854'][i % 2])
            sheet.paste(strip, (150, y), strip)
    if sheet:
        args.sheet.parent.mkdir(parents=True, exist_ok=True)
        sheet.save(args.sheet)
    print('\n'.join(report) if report else f'{len(catalog) * 4} poses passed the zoo art preflight.')
    if args.record_reviewed and not report:
        target = Path(__file__).with_name('zoo-reviewed-art.json')
        target.write_text(json.dumps(hashes, indent=2) + '\n', encoding='utf8')
    return bool(report)


if __name__ == '__main__':
    raise SystemExit(main())
