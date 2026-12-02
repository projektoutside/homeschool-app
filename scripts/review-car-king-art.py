"""Verify registration and outline readability. Print a candidate lock only after visual review."""
import argparse
import hashlib
import json
from pathlib import Path

from PIL import Image, ImageChops, ImageFilter, ImageStat

root = Path(__file__).resolve().parents[1] / 'public/Games/CarKingFinal/garage'
art = root / 'art'
catalog = json.loads((root / 'catalog.json').read_text(encoding='utf-8'))
rigs = json.loads((root / 'rigs.json').read_text(encoding='utf-8'))
parser = argparse.ArgumentParser()
parser.add_argument('--candidate', action='store_true', help='Print the computed manifest for review')
args = parser.parse_args()

def checksum(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()

def verify_car(car):
    key = car['id']
    folder = art / key
    body = Image.open(folder / 'body.webp').convert('RGBA')
    mask = Image.open(folder / 'paint.webp').convert('RGBA')
    assert body.size == mask.size == (1200, 540), key
    for im in (body, mask):
        assert im.getchannel('A').getextrema() == (0, 255), key
    assert not ImageChops.subtract(mask.getchannel('A'), body.getchannel('A')).getbbox(), key
    wheels = rigs[key]['wheels']
    nose = body.getchannel('A').point(lambda value: 255 if value > 180 else 0).getbbox()[2]
    assert nose == rigs[key]['nose'], (key, 'Race nose differs from the visible front bumper')
    assert len(wheels) == 2 and wheels[0][0] < wheels[1][0], key
    for index, (x, y, radius, rim) in enumerate(wheels):
        assert 0 < rim < radius and y + radius == 495 and radius < x < 1200-radius, key
        assert Image.open(folder / f'tire{index}.webp').size == (2*radius+1, 2*radius+1), key
        assert Image.open(folder / f'rim{index}.webp').size == (2*rim+1, 2*rim+1), key
    for name in ('wing', 'splitter', 'skirt'):
        x, y, w, h = rigs[key][name]
        assert 0 <= x < x+w <= 1200 and 0 <= y < y+h <= 540, (key,name)
    thumb = Image.open(folder / 'stock.webp').convert('RGBA')
    silhouette = thumb.getchannel('A').point(lambda p: 255 if p >= 200 else 0)
    contour = ImageChops.subtract(silhouette, silhouette.filter(ImageFilter.MinFilter(3)))
    luminance = ImageStat.Stat(thumb.convert('L'), mask=contour).mean[0]
    assert luminance < 113, (key, 'Outer ink line is too light', luminance)
    record = { 'year': car['year'], 'model': car['name'], 'files': {p.name:checksum(p) for p in sorted(folder.glob('*.webp'))} }
    quiz = root / 'quiz' / f'{key}.webp'
    if quiz.exists():
        assert Image.open(quiz).size == (960, 540), key
        record['quiz'] = checksum(quiz)
    return record

lock = {
    'direction': 'approved-anime-realism-v1',
    'reference': checksum(art/'approved-reference.webp'),
    'registration': hashlib.sha256((root/'rigs.json').read_text(encoding='utf-8').encode('utf-8')).hexdigest(),
    'sharedArt': {p.name: checksum(p) for p in sorted(art.glob('*.webp'))},
    'cars': {car['id']: verify_car(car) for car in catalog['cars'] + catalog.get('retiredCars', [])},
}
if args.candidate:
    print(json.dumps(lock, indent=2, ensure_ascii=False))
else:
    assert lock == json.loads((root/'style-lock.json').read_text(encoding='utf-8')), 'Art differs from the reviewed lock'
    print(f"Verified {len(lock['cars'])} outlined vehicle rigs, transparency, hubs, silhouette contrast and shared artwork.")
