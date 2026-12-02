"""Original-art pixels, bounded animation, terrain reuse and load-failure fallback."""
import json,os,sys
from pathlib import Path
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[4]
OUT=ROOT/'.tmp_kf/astra-fit-tests'
URL=os.environ.get('ASTRA_TEST_URL','http://127.0.0.1:8781/site/game/astra/index.html')

def main():
    sys.stdout.reconfigure(encoding='utf-8');OUT.mkdir(parents=True,exist_ok=True)
    report={'checks':[],'errors':[],'http_failures':[],'new_live_models':[],
        'fixtures':['Invulnerable player and explicit room/camera positions for visual inspection.','One intentionally aborted stone texture in a separate context.']}
    with sync_playwright() as pw:
        browser=pw.chromium.launch(channel='msedge',headless=True,args=['--enable-unsafe-swiftshader'])
        page=browser.new_page(viewport={'width':1440,'height':900});page.set_default_timeout(45000)
        page.on('pageerror',lambda e:report['errors'].append(str(e)))
        page.on('response',lambda r:report['http_failures'].append(r.url) if r.status>=400 else None)
        page.on('request',lambda r:report['new_live_models'].append(r.url) if '/scene/bld_' in r.url or '/scene/goods_' in r.url else None)
        def run(body):return page.evaluate('async()=>{const {game:g,renderer:r,ui}=window.__ASTERISM__;'+body+'}')
        def check(name,condition,details=None):
            assert condition,(name,details);report['checks'].append({'name':name,'details':details});print('PASS',name,details or '',flush=True)
        def start(target):
            target.goto(URL,wait_until='domcontentloaded');target.wait_for_function('window.__ASTERISM__?.game.catalog?.characters.length===1281');target.locator('[data-action="start"]').click();target.wait_for_function('window.__ASTERISM__.game.mode==="playing"&&window.__ASTERISM__.game.stage.status.playerReady')
        try:
            start(page)
            originals=run("""const {SCENERY_ASSETS}=await import('./assets/scenery/manifest.js');const art=r.scene.nativeArt;
              await Promise.all(Object.keys(SCENERY_ASSETS).map(key=>art.image(key).decode()));
              const canvas=document.createElement('canvas');canvas.width=1024;canvas.height=1024;const c=canvas.getContext('2d'),rows=[];
              for(const [key,a] of Object.entries(SCENERY_ASSETS)){c.clearRect(0,0,1024,1024);art.sprite(c,key,512,1020,a.height);const data=c.getImageData(0,0,1024,1024).data;let opaque=0;for(let i=3;i<data.length;i+=4)if(data[i]>20)opaque++;rows.push({key,opaque});}
              return {rows,decoded:Object.values(SCENERY_ASSETS).reduce((n,a)=>n+a.width*a.height*4,0)};""")
            check('26张原作烘焙与材质图均有真实像素',len(originals['rows'])==26 and all(r['opaque']>300 for r in originals['rows']),originals)
            check('完整素材集合解码预算小于24MiB',originals['decoded']<24*1024*1024,originals['decoded'])
            for room in ['dawn-gate','rose-hall','script-hall','clock-hall','tide-hall','moon-hall','crown-hall','forge-steps','glass-library','tide-aqueduct']:
                run(f"g.loadRoom('{room}');g.player.invuln=999;"+("g.player.x=1800;g.player.y=g.currentRoom.ground-1040;g.camera=1100;g.cameraY=g.player.y-550;" if room in ['rose-hall','script-hall','clock-hall','tide-hall','moon-hall','crown-hall'] else ''))
                page.wait_for_timeout(1200);run('g.pause();ui.hideOverlay();');page.wait_for_timeout(200);run('r.render();')
                page.screenshot(path=str(OUT/(room+'.png')))
                detail=run("""const entry=r.scene.roomEntry(g.currentRoom),tiles=new Map(entry.tiles),backdrop=entry.backdrop;
                  const start=performance.now();for(let n=0;n<24;n++){g.roomTime+=.016;r.render();}
                  return {ready:g.stage.status.playerReady,tiles:entry.tiles.size,reused:[...tiles].every(([k,v])=>entry.tiles.get(k)===v),sameBackdrop:entry.backdrop===backdrop,meanRenderSubmissionMs:(performance.now()-start)/24};""")
                check(room+'原作模型显示，连续动态绘制复用地形与背景',detail['ready'] and detail['reused'] and detail['sameBackdrop'] and detail['tiles']<=8,detail)
                if room=='clock-hall':
                    reused=run("""const lift=g.currentRoom.platforms.find(p=>p.guide==='lift');g.camera=lift.x-400;g.cameraY=lift.y-450;
                      r.render();const first=r.scene.movingDecks.get(lift);g.roomTime+=.5;g.movePlatforms(.5);r.render();return !!first&&first===r.scene.movingDecks.get(lift);""")
                    check('升降台运动时复用同一张踏板纹理',reused)
            dynamic=run("""const {drawCastleMotion}=await import('./js/castle-art.js');const canvas=document.createElement('canvas');canvas.width=1440;canvas.height=810;const c=canvas.getContext('2d'),rows=[];
              for(const id of ['rose','script','clock','tide','moon','crown']){const room=g.rooms.find(r=>r.id===id+'-hall'),view={x:1100,y:room.ground-1600};
                const draw=(t,reduced)=>{c.setTransform(1,0,0,1,0,0);c.clearRect(0,0,1440,810);c.translate(-view.x,-view.y);return drawCastleMotion(c,room,view,t,reduced,r.scene.nativeArt);};
                const stats=draw(0,false),a=c.getImageData(0,0,1440,810).data;draw(3,false);const b=c.getImageData(0,0,1440,810).data;draw(0,true);const x=c.getImageData(0,0,1440,810).data;draw(3,true);const y=c.getImageData(0,0,1440,810).data;
                let active=0,quiet=0;for(let n=0;n<a.length;n++){if(a[n]!==b[n])active++;if(x[n]!==y[n])quiet++;}rows.push({id,active,quiet,stats});}return rows;""")
            check('灯光与环境动态可见，减弱动态后像素静止',all(r['active']>0 and r['quiet']==0 for r in dynamic),dynamic)
            check('每屏动态仍限制14粒与6处原作装饰',all(r['stats']['motes']<=14 and r['stats']['ornaments']<=6 for r in dynamic))
            check('场景美术没有运行时新增建筑/家具三维模型请求',not report['new_live_models'])
            profile=run("""const {sceneryProfile,sceneryComposition}=await import('./js/native-scenery.js');
              return g.rooms.map(room=>({id:room.id,profile:sceneryProfile(room),items:sceneryComposition(room).map(x=>x.key)}));""")
            check('60房布景不摆放完整城镇建筑，工房与水庭主题分离',len(profile)==60 and
                all(not set(p['items'])&{'treehouse','atelier','clocktower','teahouse','teapot','keyhouse'} for p in profile) and
                next(p for p in profile if p['id']=='forge-steps')['profile']['style']=='clock' and
                next(p for p in profile if p['id']=='tide-aqueduct')['profile']['style']=='tide')
            page.set_viewport_size({'width':844,'height':390});run('r.render();');page.screenshot(path=str(OUT/'small.png'))
            check('小屏三层画布尺寸一致',run('const a=[r.canvas,r.overlay,g.stage.renderer.domElement].map(c=>c.getBoundingClientRect());return a.every(b=>Math.abs(b.width-a[0].width)<1&&Math.abs(b.height-a[0].height)<1);'))
            fallback=browser.new_page(viewport={'width':1280,'height':800});fallback.on('pageerror',lambda e:report['errors'].append(str(e)))
            fallback.route('**/scenery/stone.webp',lambda route:route.abort())
            start(fallback);fallback.wait_for_timeout(500)
            details=fallback.evaluate('()=>{const {game:g,renderer:r}=window.__ASTERISM__;g.pause();g.ui.hideOverlay();r.render();return {playing:!!g.player,tiles:r.scene.roomEntry(g.currentRoom).tiles.size,missing:r.scene.nativeArt.images.get("stone").naturalWidth===0};}')
            fallback.screenshot(path=str(OUT/'texture-fallback.png'))
            check('原作地面纹理下载失败时仍有可用地形后备',details['playing'] and details['tiles']>0 and details['missing'],details)
            fallback.close()
            check('无页面异常或非预设资源错误',not report['errors'] and not report['http_failures'],{'errors':report['errors'],'http':report['http_failures']})
        finally:
            (OUT/'report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),'utf-8');browser.close()

if __name__=='__main__':main()
