"""Cut foreground materials from the shipped Kirafan backdrops. No network required."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter, ImageOps

PLACES = Path(__file__).resolve().parents[1] / 'assets' / 'places'


def original(number):
    return Image.open(PLACES / f'bg_adv_btl_{number:04}.webp').convert('RGB')


def cut(image, outline, feather):
    # Coordinates are on a 600 by 400 reference proof of each painting.
    points = [(round(x*image.width/600),round(y*image.height/400)) for x,y in outline]
    mask = Image.new('L',image.size)
    ImageDraw.Draw(mask).polygon(points,fill=255)
    mask = mask.filter(ImageFilter.GaussianBlur(feather))
    rgba = image.convert('RGBA'); rgba.putalpha(mask)
    return rgba.crop(mask.getbbox())


def main():
    garden = original(30)
    outline = [(197,122),(203,103),(211,98),(215,88),(231,86),(242,76),(257,76),(275,66),(293,71),(309,66),(328,65),(347,70),(363,66),(382,67),(399,71),(417,73),(423,85),(442,86),(452,99),(458,120),(449,142),(440,147),(438,273),(450,280),(449,287),(409,296),(321,301),(247,295),(223,287),(221,281),(235,277),(236,149),(219,145),(210,137)]
    arbor=cut(garden,outline,1.25);arbor.thumbnail((600,500));arbor.save(PLACES/'arbor.webp',quality=89)
    # Keep a ragged silhouette when repeating moss: two mirrored ends meet seamlessly.
    moss=cut(garden,[(244,94),(252,90),(258,85),(268,87),(273,82),(282,84),(294,80),(305,81),(319,76),(327,78),(341,73),(347,76),(359,75),(373,79),(384,76),(389,90),(381,101),(369,98),(360,108),(345,102),(333,105),(322,101),(310,108),(292,104),(281,111),(272,104),(262,108),(254,102),(245,103)],1)
    moss=moss.resize((138,22),Image.Resampling.LANCZOS)
    strip=Image.new('RGBA',(276,22));strip.paste(moss);strip.paste(ImageOps.mirror(moss),(138,0));strip.save(PLACES/'lichen.webp',quality=86)
    vault=original(32);w,h=vault.size
    floor=vault.crop((int(w*.05),int(h*.88),int(w*.47),int(h*.998))).resize((238,77),Image.Resampling.LANCZOS)
    rock=ImageOps.colorize(ImageOps.autocontrast(ImageOps.grayscale(floor),cutoff=1),'#424c49','#b6b49b')
    tile=Image.new('RGB',(476,154));tile.paste(rock);tile.paste(ImageOps.mirror(rock),(238,0));tile.paste(ImageOps.flip(tile.crop((0,0,476,77))),(0,77));tile.save(PLACES/'roadstone.webp',quality=90)


if __name__=='__main__':
    main()
