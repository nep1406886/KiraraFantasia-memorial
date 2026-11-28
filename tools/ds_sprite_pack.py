"""Verify sprite-frame margins and compress the baked atlases for shipping."""
import json
from pathlib import Path
from PIL import Image, ImageDraw
OUT=Path(__file__).resolve().parents[1]/'site/game/astra/assets'
path=OUT/'manifest.json'
manifest=json.loads(path.read_text('utf-8'))
contact=Image.new('RGB',(384*5,360*2),(35,42,63))
draw=ImageDraw.Draw(contact)
for i,(key,spec) in enumerate(manifest.items()):
    source=OUT/(key+'.png')
    if not source.exists(): continue
    im=Image.open(source).convert('RGBA')
    clipped=[]
    for row in range(5):
        for column in range(8):
            frame=im.crop((column*384,row*320,(column+1)*384,(row+1)*320))
            bounds=frame.getbbox()
            if bounds and (bounds[0]<2 or bounds[1]<2 or bounds[2]>382 or bounds[3]>318):clipped.append((row,column))
    frame=im.crop((4*384,2*320,5*384,3*320))
    contact.paste(frame,((i%5)*384,(i//5)*360),frame)
    draw.text(((i%5)*384+10,(i//5)*360+325),key,fill='white')
    target=OUT/(key+'.webp')
    if not target.exists() or source.stat().st_mtime>target.stat().st_mtime:
        im.save(target,format='WEBP',quality=90,method=6)
    spec['src']='./assets/'+target.name
    print(key,target.stat().st_size,'clipped',clipped,flush=True)
path.write_text(json.dumps(manifest,ensure_ascii=False,indent=2),encoding='utf-8')
contact.save(OUT/'sprite-attacks.jpg',quality=90)
