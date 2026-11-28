"""Bake selected original quest-map cards for Astra's side-view Canvas scenery.

Uses the existing GLB geometry, authored transforms/order and shared atlas. No
rectangular UV cropping: composite trees retain every original mesh part.
"""
import base64, io, json, os
from pathlib import Path
from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[4]
OUT = ROOT / 'site/game/astra/assets/garden'
SELECTION = {
    '1011_0': ['tree', 'flowerBed', 'gate_pillerL', 'gate_pillerR', 'gate_roof', 'houseB_roof', 'houseB_wall', 'flag1'],
    '1011_1': ['flower1', 'flower2', 'flower3', 'flower4', 'grassA', 'grassB', 'grassC1', 'sign_bar', 'sign_planeA1'],
    '1011_2': ['treeA', 'treeB', 'treeC', 'rock1', 'rock2', 'stump'],
    '1011_3': ['wallL', 'wallR', 'fall'],
    '1018_0': ['Build', 'Gate', 'Coral_A', 'Coral_B', 'Coral_C', 'SeaShell'],
    '1018_1': ['SpiralShell', 'StarFish', 'Stone'],
    '1075_0': ['Piller_0', 'Piller_1', 'house', 'lamp', 'barrel_0'],
    '1075_5': ['clock', 'curtain_0', 'curtain_1', 'shelf'],
    '1075_7': ['flower_0', 'flower_1', 'flower_2', 'boat_0'],
    '1047_2': ['Hibiscus_A', 'Hibiscus_B_1'],
}
SETUP = """async () => {
  const loader = await import('/site/core/loader.js');
  const {THREE:T,GLTFLoader} = await loader.loadModules();
  const renderer = new T.WebGLRenderer({alpha:true,antialias:true,preserveDrawingBuffer:true});
  renderer.setClearColor(0,0); renderer.outputColorSpace=T.SRGBColorSpace;
  const scene=new T.Scene(), camera=new T.OrthographicCamera(-1,1,1,-1,.01,100);
  camera.position.z=20; camera.lookAt(0,0,0);
  const maps=new Map();
  window.bake=async function(entry){
    const base='/site/asset/img/rl/mapkit/'+entry.biome+'/';
    const buffer=await (await loader.readModel(base+entry.file,'gzip')).arrayBuffer();
    const gltf=await new GLTFLoader().parseAsync(buffer,'');
    let map=maps.get(base+entry.texture);
    if(!map){map=await new T.TextureLoader().loadAsync(base+entry.texture);map.flipY=false;map.colorSpace=T.SRGBColorSpace;maps.set(base+entry.texture,map);}
    const material=new T.MeshBasicMaterial({map,transparent:true,side:T.DoubleSide,depthTest:false,depthWrite:false});
    const root=gltf.scene;
    root.traverse(n=>{n.visible=true;if(n.isMesh){n.material.dispose();n.material=material;n.renderOrder=n.userData.renderOrder||0;}});
    scene.add(root);root.updateMatrixWorld(true);
    const box=new T.Box3().setFromObject(root),size=box.getSize(new T.Vector3()),center=box.getCenter(new T.Vector3());
    const scale=640/Math.max(size.x,size.y), w=Math.ceil(size.x*scale)+8, h=Math.ceil(size.y*scale)+8;
    camera.left=center.x-w/scale/2;camera.right=center.x+w/scale/2;
    camera.top=center.y+h/scale/2;camera.bottom=center.y-h/scale/2;camera.updateProjectionMatrix();
    renderer.setSize(w,h);renderer.render(scene,camera);
    const png=renderer.domElement.toDataURL('image/png').split(',')[1];
    root.removeFromParent();root.traverse(n=>n.geometry?.dispose());material.dispose();
    return {png,width:w,height:h,worldWidth:size.x,worldHeight:size.y};
  };
}"""

def main():
    OUT.mkdir(parents=True, exist_ok=True)
    source=json.loads((ROOT/'site/asset/rl/mapkit.json').read_text(encoding='utf-8'))
    entries=[e for e in source['entries'] if e['name'] in SELECTION.get(e['biome'],[])]
    manifest={}
    with sync_playwright() as pw:
        browser=pw.chromium.launch(headless=True,args=['--enable-unsafe-swiftshader'])
        page=browser.new_page()
        page.goto(os.environ.get('ASTRA_TEST_URL','http://127.0.0.1:8781/site/game/astra/index.html'))
        page.evaluate(SETUP)
        for entry in entries:
            result=page.evaluate('(e)=>bake(e)',entry)
            key=entry['biome']+'-'+entry['name']
            im=Image.open(io.BytesIO(base64.b64decode(result.pop('png')))).convert('RGBA')
            im.save(OUT/(key+'.webp'),'WEBP',quality=94,method=6)
            manifest[key]={**result,'source':f"asset/img/rl/mapkit/{entry['biome']}/{entry['file']}",'texture':entry['texture']}
        browser.close()
    (OUT/'manifest.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    contact=Image.new('RGB',(1100,((len(entries)+6)//7)*170),'#e7eedf'); draw=ImageDraw.Draw(contact)
    for i,key in enumerate(manifest):
        im=Image.open(OUT/(key+'.webp'));im.thumbnail((150,140)); x=i%7*157;y=i//7*170
        contact.paste(im,(x+(150-im.width)//2,y+140-im.height),im);draw.text((x+3,y+145),key,fill='#334b50')
    target=ROOT/'.tmp_kf/astra-garden-contact.jpg';contact.save(target)
    print(json.dumps({'cards':len(manifest),'bytes':sum(p.stat().st_size for p in OUT.glob('*.webp')),'contact':str(target)}))

if __name__=='__main__': main()
