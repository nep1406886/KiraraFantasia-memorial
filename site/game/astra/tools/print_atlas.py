"""Make single-ink landscape plates from the game's existing scene paintings."""
from pathlib import Path

from PIL import Image, ImageChops, ImageFilter, ImageOps


ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT.parents[1] / 'asset/img/rl/ui'
OUT = ROOT / 'assets/atlas'
SCENES = {'rose': 'field', 'script': 'study', 'clock': 'forge', 'tide': 'sea',
          'moon': 'town', 'crown': 'library'}


def print_plate(scene):
    with Image.open(SOURCE / f'scene_{scene}.webp') as source:
        gray = ImageOps.fit(source.convert('L'), (720, 340), centering=(.5, .48))
    gray = ImageOps.autocontrast(gray, cutoff=1)
    blurred = gray.filter(ImageFilter.GaussianBlur(2))
    edges = ImageChops.subtract(blurred, gray, scale=.32)
    tone, contour = gray.load(), edges.load()
    plate = Image.new('L', gray.size)
    pixels = plate.load()
    for y in range(gray.height):
        for x in range(gray.width):
            shade = 255 - tone[x, y]
            hatch = 55 if shade > 68 and (x + 2*y) % 7 == 0 else 0
            cross = 49 if shade > 150 and (2*x - y) % 9 == 0 else 0
            pixels[x, y] = 255 - min(220, int(shade*.24 + contour[x,y]*.92 + hatch + cross))
    return ImageOps.colorize(plate, '#314641', '#f1e8cc')


if __name__ == '__main__':
    OUT.mkdir(exist_ok=True)
    for district, scene in SCENES.items():
        print_plate(scene).save(OUT / f'{district}.webp', quality=87, method=6)
