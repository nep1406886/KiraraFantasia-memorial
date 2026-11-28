"""Derive side-view architectural materials from the existing original paintings.

Run after bake_scenery.py. Only original pixels are transformed; polygons isolate
painted foliage instead of enlarging small map icons. Sources remain auditable.
"""
import hashlib
import json
from pathlib import Path
from PIL import Image, ImageDraw, ImageChops

ROOT = Path(__file__).resolve().parents[4]
OUT = ROOT / 'site/game/astra/assets/scenery'


def main():
    manifest = json.loads((OUT / 'manifest.json').read_text('utf-8'))

    def save(name, image, source, **metadata):
        image = image.convert('RGBA')
        image.save(OUT / (name + '.webp'), 'WEBP', quality=94, method=6)
        manifest[name] = dict(file=name+'.webp', width=image.width, height=image.height,
            source=source, sha256=hashlib.sha256((ROOT/source).read_bytes()).hexdigest(), **metadata)

    def rectify(name, source, size, quad):
        image = Image.open(ROOT/source)
        save(name, image.transform(size, Image.Transform.QUAD, quad, Image.Resampling.BICUBIC),
            source, sourceQuad=quad)

    study = 'site/asset/img/rl/ui/scene_study.webp'
    forge = 'site/asset/img/rl/ui/scene_forge.webp'
    # Front planes, in UL/LL/LR/UR order. Shelves sit behind the walkable floor.
    rectify('shelves', study, (140, 428), (1180,493,1168,921,1308,921,1320,493))
    # Wide wall sections retain the original tools, brickwork and painted light.
    # At runtime they are recessed bays behind the fighters, at human scale.
    for name,source,box in [
        ('forge-bay',forge,(0,220,1250,1220)),
        ('study-bay',study,(0,220,1560,1020)),
    ]:
        image=Image.open(ROOT/source).crop(box)
        image.thumbnail((780,625),Image.Resampling.LANCZOS)
        save(name,image,source,sourceCrop=box)
    # Full-size original meadow painting; remove the sky/path around the flowers.
    title = 'site/asset/img/rl/ui/title.webp'
    image = Image.open(ROOT/title).convert('RGBA')
    crop = (10, 900, 700, 1180)
    flowers = image.crop(crop)
    polygon = [(0,114),(45,92),(65,110),(112,69),(150,81),(185,43),
        (220,57),(251,23),(293,43),(332,9),(366,36),(401,22),(438,53),
        (470,37),(515,69),(551,53),(597,83),(629,71),(674,119),
        (690,147),(690,280),(0,280)]
    mask = Image.new('L', flowers.size)
    ImageDraw.Draw(mask).polygon(polygon, fill=255)
    # Feather only the outer margins; keep the native painted edges sharp.
    fade = Image.new('L', flowers.size)
    fade.putdata([round(255*min(1,x/24,(flowers.width-1-x)/24)*min(1,(flowers.height-1-y)/42))
        for y in range(flowers.height) for x in range(flowers.width)])
    flowers.putalpha(ImageChops.multiply(mask, fade))
    flowers.thumbnail((552,224),Image.Resampling.LANCZOS)
    save('meadow', flowers, title, sourceCrop=crop, sourcePolygon=polygon)
    # Lamp's old crop included the table's pink corner: keep just the glass/base.
    source = 'site/game/astra/assets/scenery/lantern.webp'
    lamp = Image.open(ROOT/source).convert('RGBA')
    box = (95,0,140,105)
    lamp = lamp.crop(box)
    alpha = lamp.getchannel('A')
    mask = Image.new('L',lamp.size)
    ImageDraw.Draw(mask).polygon([(12,0),(32,0),(36,56),(39,72),(43,80),
        (43,96),(32,103),(10,103),(1,96),(0,83),(4,76),(7,62)],fill=255)
    lamp.putalpha(ImageChops.multiply(alpha,mask))
    save('lamp',lamp.crop(lamp.getbbox()),source,sourceCrop=box,mask='lamp silhouette; table corners removed')
    (OUT/'manifest.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+'\n','utf-8')
    (OUT/'manifest.js').write_text('export const SCENERY_ASSETS='+json.dumps(manifest,ensure_ascii=False,separators=(',',':'))+';\n','utf-8')
    print(json.dumps({'assets':len(manifest),'decodedBytes':sum(a['width']*a['height']*4 for a in manifest.values())}))


if __name__ == '__main__':
    main()
