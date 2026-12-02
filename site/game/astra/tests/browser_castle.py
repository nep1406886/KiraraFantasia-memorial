"""Castle rendering, real input and explicitly isolated progression fixtures."""
import json, os, sys
from pathlib import Path
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[4]
OUT=ROOT/'.tmp_kf/astra-castle-tests'
URL=os.environ.get('ASTRA_TEST_URL','http://127.0.0.1:8781/site/game/astra/index.html')

def main():
    sys.stdout.reconfigure(encoding='utf-8');OUT.mkdir(parents=True,exist_ok=True)
    report={'checks':[],'errors':[],'http_failures':[],'fixtures':['Invulnerable player for rendering and movement.','Guard deaths and map visitation are injected only for isolated gate/UI checks.']}
    with sync_playwright() as pw:
        browser=pw.chromium.launch(channel='msedge',headless=True,args=['--enable-unsafe-swiftshader'])
        context=browser.new_context(viewport={'width':1440,'height':900});page=context.new_page();page.set_default_timeout(45000)
        page.on('pageerror',lambda e:report['errors'].append(str(e)))
        page.on('response',lambda r:report['http_failures'].append(r.url) if r.status>=400 else None)
        def run(code):return page.evaluate('()=>{const {game:g,renderer:r,ui}=window.__ASTERISM__;'+code+'}')
        def check(name,ok,detail=None):
            assert ok, (name,detail)
            report['checks'].append({'name':name,'detail':detail});print('PASS',name,detail or '',flush=True)
        def wait(code):page.wait_for_function('()=>{const g=window.__ASTERISM__.game;return '+code+';}')
        def shot(name):page.screenshot(path=str(OUT/(name+'.png')))
        try:
            page.goto(URL,wait_until='domcontentloaded');wait('g.catalog?.characters.length===1281')
            page.locator('[data-action="start"]').click();wait("g.mode==='playing'&&g.stage.status.playerReady")
            check('世界包含60个区域',run('return g.rooms.length===60;'))
            # Six visual identities, with original models allowed to finish loading.
            for district in ['rose','script','clock','tide','moon','crown']:
                run(f"g.loadRoom('{district}-hall');g.player.invuln=999;g.player.x=1800;g.player.y=g.currentRoom.ground-1040;g.camera=1100;g.cameraY=g.player.y-550;")
                page.wait_for_timeout(1200);run('g.pause();');page.wait_for_timeout(500);run('g.ui.hideOverlay();');shot(district+'-hall')
                details=run('return {tiles:r.scene.roomEntry(g.currentRoom).tiles.size,ready:g.stage.status.playerReady,width:g.currentRoom.width,height:g.currentRoom.height};')
                check(district+'建筑与模型正常显示',details['ready'] and details['tiles']<=8,details)
            run("g.loadRoom('rose-entry');g.player.invuln=999;g.enemies=[];g.player.x=180;g.camera=0;")
            page.keyboard.down('d');wait('g.player.x>1700');page.keyboard.up('d')
            check('真实输入跨过一个屏幕且镜头持续跟随',run('return g.camera>850&&g.camera<=g.currentRoom.width-1440&&g.player.x>1700;'))
            run("g.loadRoom('script-hall');g.enemies=[];const p=g.currentRoom.platforms.find(p=>p.y===g.currentRoom.ground-1040&&p.w>800);Object.assign(g.player,{x:p.x+500,y:p.y,vx:0,vy:0,grounded:true,invuln:999});g.testFloor=p.y;")
            page.keyboard.down('s');page.keyboard.press('Space');page.keyboard.up('s');wait('g.player.y>g.testFloor+80');wait('g.player.grounded')
            check('真实下穿输入落在下一层',run('return g.player.y>g.testFloor&&g.player.y<g.currentRoom.ground;'))
            run("g.loadRoom('rose-tower');g.enemies=[];g.player.invuln=999;g.exploration.flags.wind=false;")
            for step in range(8):
                direction=run(f"const p=g.currentRoom.platforms[{step}];g.testTarget={{x:p.x+80,y:p.y}};return g.player.x<g.testTarget.x?'d':'a';")
                page.keyboard.down(direction);page.keyboard.press('Space');wait('g.player.jumps>0&&g.player.vy>-40&&!g.player.grounded');page.keyboard.press('Space')
                wait('g.player.x>=g.testTarget.x-16' if direction=='d' else 'g.player.x<=g.testTarget.x+16');page.keyboard.up(direction)
                wait('g.player.grounded&&Math.abs(g.player.y-g.testTarget.y)<2')
            check('真实输入连续攀登八层并折返，未使用风步',run('return g.player.y===g.currentRoom.platforms[7].y&&!g.exploration.flags.wind;'))
            # Start beside the mechanism. Boarding, rising and landing use live physics and keyboard input.
            run("g.loadRoom('clock-hall');g.enemies=[];const lift=g.currentRoom.platforms.find(p=>p.guide==='lift');g.roomTime=Math.PI/(2*lift.speed);g.movePlatforms(0);g.player.x=lift.x+lift.w*.65;g.player.invuln=999;")
            page.keyboard.press('Space')
            wait('g.player.grounded&&Math.abs(g.player.y-g.currentRoom.platforms.find(p=>p.guide===\'lift\').y)<2')
            wait('g.player.grounded&&g.player.y<g.currentRoom.ground-470')
            check('机城由地面登台，配重台载人越过第三阶',run('return g.player.y<g.currentRoom.ground-470;'))
            shot('clock-ride')
            run("g.loadRoom('tide-hall');g.enemies=[];g.player.x=g.currentRoom.updrafts[0].x+90;g.player.invuln=999;")
            page.keyboard.press('Space');wait('g.player.y<g.currentRoom.ground-550')
            check('潮城单次起跳乘逆流通过第一道楼板',run('return g.player.jumps===1;'))
            shot('tide-current')
            run("g.loadRoom('moon-tower');g.enemies=[];const ledge=g.currentRoom.platforms[4];Object.assign(g.player,{x:ledge.x+65,y:ledge.y,grounded:true,invuln:999});")
            page.keyboard.down('a');page.keyboard.press('Space');wait('g.player.jumps>0&&g.player.vy>-45&&!g.player.grounded');page.keyboard.press('Space');wait('g.player.x<1660');page.keyboard.up('a')
            wait('g.player.grounded&&g.player.y===g.currentRoom.platforms[5].y')
            check('观月塔折返跳落在高一阶的左台',run('return g.player.y===g.currentRoom.ground-780;'))
            # Every new room and camera corner must draw without allocating a full-room bitmap.
            rooms=run('return g.rooms.filter(r=>r.district).map(r=>r.id);')
            caches=[]
            for room_id in rooms:
                details=run(f"g.loadRoom('{room_id}');g.mode='paused';g.ui.hideOverlay();g.player.invuln=999;for(const [x,y] of [[0,0],[g.currentRoom.width-1440,0],[0,g.currentRoom.height-810],[g.currentRoom.width-1440,g.currentRoom.height-810]]){{g.camera=x;g.cameraY=y;r.render();}}return {{id:g.currentRoom.id,tiles:r.scene.roomEntry(g.currentRoom).tiles.size,rooms:r.scene.rooms.size}};")
                caches.append(details)
            check('36个新区四角渲染，缓存上限8块与3房',all(c['tiles']<=8 and c['rooms']<=3 for c in caches),{'rooms':len(caches),'max_tiles':max(c['tiles'] for c in caches)})
            motion=run("""return import('./js/castle-art.js').then(({drawCastleMotion})=>{
              const canvas=document.createElement('canvas');canvas.width=1440;canvas.height=810;const c=canvas.getContext('2d'),rows=[];
              for(const id of ['rose','script','clock','tide','moon','crown']){
                const room=g.rooms.find(r=>r.id===id+'-hall'),view={x:1100,y:room.ground-1600};
                const draw=(time,reduced)=>{c.setTransform(1,0,0,1,0,0);c.clearRect(0,0,1440,810);c.translate(-view.x,-view.y);return drawCastleMotion(c,room,view,time,reduced);};
                const stats=draw(0,false),before=c.getImageData(0,0,1440,810).data;draw(2,false);const after=c.getImageData(0,0,1440,810).data;
                draw(0,true);const quiet=c.getImageData(0,0,1440,810).data;const reduced=draw(3,true),quietAfter=c.getImageData(0,0,1440,810).data;
                let changed=0,quietChanged=0;for(let i=0;i<before.length;i++){if(before[i]!==after[i])changed++;if(quiet[i]!==quietAfter[i])quietChanged++;}
                const start=performance.now();for(let n=0;n<120;n++)draw(n/60,false);const mean=(performance.now()-start)/120;
                rows.push({id,changed,quietChanged,stats,reduced,meanSubmissionMs:mean});
              }return rows;
            });""")
            check('六区动态有真实像素变化，减弱动态后保持静止',all(r['changed']>0 and r['quietChanged']==0 and r['reduced']['motes']==0 for r in motion),motion)
            check('动态预算固定为14粒微尘和最多6处装饰',all(r['stats']['motes']<=14 and r['stats']['ornaments']<=6 for r in motion))
            composition=run("""const canvas=document.createElement('canvas');canvas.width=1440;canvas.height=810;const c=canvas.getContext('2d');
              const original=r.ctx,clock=g.clock,reduced=g.settings.reducedMotion,rows=[];
              try{r.ctx=c;g.settings.reducedMotion=false;
                for(const id of ['rose','script','clock','tide','moon','crown']){
                  g.loadRoom(id+'-hall');g.mode='paused';g.camera=1100;g.cameraY=g.currentRoom.ground-1600;
                  const ambient=time=>{g.clock=time;c.setTransform(1,0,0,1,0,0);c.clearRect(0,0,1440,810);r.scene.background();r.scene.foreground();return c.getImageData(0,0,1440,810).data;};
                  const before=ambient(0),after=ambient(3);let duplicateMotion=0;for(let i=0;i<before.length;i++)if(before[i]!==after[i])duplicateMotion++;
                  const terrain=time=>{g.roomTime=time;c.setTransform(1,0,0,1,-g.camera,-g.cameraY);r.scene.terrain();return new Map(r.scene.roomEntry(g.currentRoom).tiles);};
                  const first=terrain(0),next=terrain(3);rows.push({id,duplicateMotion,reused:first.size===next.size&&[...first].every(([key,value])=>next.get(key)===value)});
                }
              }finally{r.ctx=original;g.clock=clock;g.settings.reducedMotion=reduced;}return rows;""")
            check('城堡无重复环境粒子，推进动态时复用原有地形块',all(r['duplicateMotion']==0 and r['reused'] for r in composition),composition)
            run("g.loadRoom('rose-sanctum');g.player.invuln=999;Object.assign(g.player,g.currentRoom.seal);g.player.vx=0;g.player.vy=0;")
            page.keyboard.press('e');page.wait_for_timeout(100)
            check('纹章守卫存活时拒绝开启',run('return !g.exploration.flags.roseSeal;'))
            run('g.enemies=g.enemies.filter(e=>!g.currentRoom.seal.guardians.includes(e.spawnKey));g.projectiles=[];g.threats=[];Object.assign(g.player,g.currentRoom.seal);g.player.vx=0;g.player.vy=0;')
            page.keyboard.press('e');wait('g.exploration.flags.roseSeal===true')
            check('只清理纹章守卫即可解封并打开回程',run('return g.exploration.flags.roseReturn&&g.enemies.some(e=>e.hp>0);'))
            run('const d=g.currentRoom.doors.find(d=>d.shortcut);Object.assign(g.player,{x:d.x,y:d.y,vx:0,vy:0});')
            page.keyboard.press('e');wait("g.currentRoom.id==='rose-entry'")
            check('真实E输入通过捷径回到灯火区域',True)
            run('g.enemies=[];Object.assign(g.player,g.currentRoom.rest);g.player.vx=0;g.player.vy=0;')
            page.keyboard.press('e');wait("g.exploration.lamps.includes('rose-entry')")
            run("g.loadRoom('dawn-gate');g.enemies=[];Object.assign(g.player,g.currentRoom.rest);g.player.vx=0;g.player.vy=0;")
            page.keyboard.press('e');wait("g.exploration.lamps.includes('dawn-gate')")
            page.keyboard.press('m');wait("g.mode==='map'");time=run('return g.stats.time;');page.wait_for_timeout(150)
            check('地图冻结战斗时间',run('return g.stats.time;')==time)
            page.locator('.map-node[data-id="rose-entry"]').click()
            page.locator('[data-action="atlas-travel"][data-id="rose-entry"]').click();wait("g.mode==='playing'&&g.currentRoom.id==='rose-entry'")
            check('点击地图灯火可传送并保留清理状态',run('return g.enemies.length===0&&g.player.x===g.currentRoom.rest.x;'))
            run("g.exploration.visited=g.rooms.map(r=>r.id);g.toggleMap();")
            check('全城一图容纳60个区域',page.locator('.world-paper.fit .map-node').count()==60)
            shot('castle-atlas')
            page.locator('.map-node[data-id="rose-entry"]').click()
            check('选择地名仍在同一张地图',page.locator('.world-map .map-node.selected[data-id="rose-entry"]').count()==1)
            page.set_viewport_size({'width':820,'height':560});shot('castle-atlas-small')
            check('小屏面板无水平溢出',page.evaluate('()=>{const p=document.querySelector(".castle-map-panel");return p.scrollWidth<=p.clientWidth+2;}'))
            page.locator('[data-action="atlas-fit"]').click()
            check('全图可一次收进画幅',page.evaluate('()=>{const p=document.querySelector(".world-paper");return p.scrollWidth<=p.clientWidth+2&&p.scrollHeight<=p.clientHeight+2;}'))
            page.keyboard.press('m');wait("g.mode==='playing'")
            run("g.saveRun();g.toTitle();")
            page.locator('[data-action="continue"]').click();wait("g.mode==='playing'")
            check('续玩恢复纹章、灯与区域进度',run("return g.exploration.flags.roseSeal&&g.exploration.lamps.includes('rose-entry')&&g.currentRoom.id==='rose-entry';"))
            check('无浏览器异常与资源HTTP错误',not report['errors'] and not report['http_failures'],{'errors':report['errors'],'http':report['http_failures']})
        finally:
            (OUT/'report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8');browser.close()

if __name__=='__main__':main()
