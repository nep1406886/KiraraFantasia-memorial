"""Bake original native buildings and furniture; derive surface strips from original art.

Uses the shared original-material loader. No AI images or enlarged map icons.
All crops, source hashes and texture dimensions are recorded for reproducibility.
"""
import base64
import hashlib
import io
import json
import os
from pathlib import Path
from PIL import Image, ImageDraw, ImageChops
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[4]
OUT = ROOT / 'site/game/astra/assets/scenery'
NATIVE = {
    'treehouse': ('buildings', 'bld_100000_0', 820),
    'atelier': ('buildings', 'bld_110200_0', 820),
    'clocktower': ('buildings', 'bld_110500_0', 960),
    'teahouse': ('buildings', 'bld_110700_0', 760),
    'teapot': ('buildings', 'bld_120100_0', 760),
    'keyhouse': ('buildings', 'bld_120200_0', 880),
    'stargate': ('buildings', 'bld_120000_0', 700),
    'noticeboard': ('buildings', 'bld_120500_0', 420),
    'campfire': ('furniture', 'goods_1041', 320),
    'lantern': ('furniture', 'goods_1072', 280),
    'grimoire': ('furniture', 'goods_1083', 420),
    'angel': ('furniture', 'goods_1147', 720),
}
SETUP = """async () => {
  const {loadModules}=await import('/site/core/loader.js');
  const {acquireNative}=await import('/site/core/native-assets.js');
  const {THREE:T}=await loadModules();
  const renderer=new T.WebGLRenderer({alpha:true,antialias:true,preserveDrawingBuffer:true});
  renderer.setClearColor(0,0);renderer.outputColorSpace=T.SRGBColorSpace;
  const scene=new T.Scene(),camera=new T.OrthographicCamera(-1,1,1,-1,.01,1000);
  camera.position.z=100;camera.lookAt(0,0,0);
  window.bakeScenery=async(kind,key,resolution)=>{
    const asset=await acquireNative(kind,key);scene.add(asset.root);asset.root.updateMatrixWorld(true);
    const box=new T.Box3().setFromObject(asset.root),size=box.getSize(new T.Vector3()),center=box.getCenter(new T.Vector3());
    const scale=resolution/Math.max(size.x,size.y),w=Math.ceil(size.x*scale)+8,h=Math.ceil(size.y*scale)+8;
    camera.left=center.x-w/scale/2;camera.right=center.x+w/scale/2;
    camera.top=center.y+h/scale/2;camera.bottom=center.y-h/scale/2;camera.updateProjectionMatrix();
    renderer.setSize(w,h);renderer.render(scene,camera);
    const png=renderer.domElement.toDataURL('image/png').split(',')[1];asset.dispose();return png;
  };
}"""

def main():
    OUT.mkdir(parents=True, exist_ok=True)
    index=json.loads((ROOT/'site/asset/rl/native/index.json').read_text('utf-8'))
    manifest={}
    def save(name,image,source,**metadata):
        image=image.convert('RGBA');image.save(OUT/(name+'.webp'),'WEBP',quality=95,method=6)
        manifest[name]={'file':name+'.webp','width':image.width,'height':image.height,
            'source':source,'sha256':hashlib.sha256((ROOT/source).read_bytes()).hexdigest(),**metadata}
    with sync_playwright() as p:
        browser=p.chromium.launch(channel='msedge',headless=True,args=['--enable-unsafe-swiftshader'])
        page=browser.new_page();page.goto(os.environ.get('ASTRA_TEST_URL','http://127.0.0.1:8781/site/game/astra/index.html'))
        page.evaluate(SETUP)
        for name,(kind,key,resolution) in NATIVE.items():
            png=page.evaluate('([kind,key,size])=>bakeScenery(kind,key,size)',[kind,key,resolution])
            image=Image.open(io.BytesIO(base64.b64decode(png))).convert('RGBA')
            box=image.getbbox();assert box,name
            save(name,image.crop(box),'site/'+index[kind][key]['file'],nativeKind=kind,nativeKey=key,crop=box)
        browser.close()
    # Rectified original facade: source perspective is removed once, before use.
    library='site/asset/img/rl/ui/scene_library.webp'
    image=Image.open(ROOT/library)
    for name,size,quad in [
        ('pillar',(126,620),(614,846,532,1392,642,1392,696,846)),
        ('stone',(640,112),(320,1470,210,1575,1385,1575,1270,1470)),
        ('gold-trim',(512,38),(0,1080,0,1113,228,1113,236,1080)),
    ]:
        save(name,image.transform(size,Image.Transform.QUAD,quad,Image.Resampling.BICUBIC),library,sourceQuad=quad)
    # Broad material strips retain the painted grain, joints and original color.
    for name,source,box in [
        ('timber','site/asset/img/rl/ui/scene_forge.webp',(382,77,862,132)),
        ('brick','site/asset/img/rl/ui/scene_forge.webp',(953,281,1120,468)),
    ]:
        save(name,Image.open(ROOT/source).crop(box),source,sourceCrop=box)
    # A complete original tree canopy and blossoms become small foreground props.
    tree=Image.open(OUT/'treehouse.webp').convert('RGBA')
    # Remove the trunk/house below the authored canopy silhouette, not a rectangle.
    outline=[(0,0),(746,0),(746,370),(674,340),(650,296),(620,320),(570,340),(500,343),(440,344),(392,340),(330,320),(291,283),(220,263),(190,240),(178,282),(140,314),(110,340),(65,370),(20,350),(0,300)]
    polygon=[(round(x*tree.width/746),round(y*tree.height/926)) for x,y in outline]
    mask=Image.new('L',tree.size);ImageDraw.Draw(mask).polygon(polygon,fill=255);tree.putalpha(ImageChops.multiply(tree.getchannel('A'),mask));box=tree.getbbox()
    save('canopy',tree.crop(box),'site/game/astra/assets/scenery/treehouse.webp',sourcePolygon=polygon)
    for name,source,box in [('lamp','lantern',(0.28,0,0.63,0.43)),('book','grimoire',(0,0,1,.37))]:
        image=Image.open(OUT/(source+'.webp')).convert('RGBA');crop=tuple(round(v*(image.width if i%2==0 else image.height)) for i,v in enumerate(box));image=image.crop(crop);image=image.crop(image.getbbox())
        save(name,image,'site/game/astra/assets/scenery/'+source+'.webp',sourceCrop=crop)
    for name,source in [('water','site/game/etowaria-defense/assets/stage/water-surface.webp'),
                        ('sand','site/game/etowaria-defense/assets/stage/sand-surface.webp')]:
        image=Image.open(ROOT/source);image.thumbnail((512,512),Image.Resampling.LANCZOS);save(name,image,source)
    (OUT/'manifest.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+'\n','utf-8')
    # ES module keeps the runtime manifest synchronous; no duplicate authored data.
    (OUT/'manifest.js').write_text('export const SCENERY_ASSETS='+json.dumps(manifest,ensure_ascii=False,separators=(',',':'))+';\n','utf-8')
    sheet=Image.new('RGB',(1200,((len(manifest)+4)//5)*225),'#e7e2d4');d=ImageDraw.Draw(sheet)
    for i,name in enumerate(manifest):
        im=Image.open(OUT/(name+'.webp')).convert('RGBA');im.thumbnail((230,194));x=i%5*240;y=i//5*225
        sheet.paste(im,(x+(230-im.width)//2,y+194-im.height),im);d.text((x+10,y+202),name,fill='#425358')
    sheet.save(ROOT/'.tmp_kf/astra-native-scenery-contact.jpg',quality=94)
    print(json.dumps({'assets':len(manifest),'bytes':sum((OUT/v['file']).stat().st_size for v in manifest.values()),
        'decodedBytes':sum(v['width']*v['height']*4 for v in manifest.values())}))

if __name__=='__main__':main()
