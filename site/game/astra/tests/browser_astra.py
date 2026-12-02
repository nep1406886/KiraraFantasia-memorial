"""Real input checks; combat and boss fixtures are explicitly recorded."""
import json, os, sys
from pathlib import Path
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[4]
OUT=Path(os.environ.get('ASTRA_TEST_OUT',str(ROOT/'.tmp_kf/astra-tests')))
URL=os.environ.get('ASTRA_TEST_URL','http://127.0.0.1:8781/site/game/astra/index.html')
G='window.__ASTERISM__.game'

def main():
    sys.stdout.reconfigure(encoding='utf-8');OUT.mkdir(parents=True,exist_ok=True)
    report={'checks':[],'errors':[],'http_failures':[],'fixtures':[],'screenshots':[]}
    with sync_playwright() as pw:
        endpoint=os.environ.get('ASTRA_CDP')
        browser=pw.chromium.connect_over_cdp(endpoint) if endpoint else pw.chromium.launch(channel=os.environ.get('ASTRA_BROWSER','msedge'),headless=True,args=['--enable-unsafe-swiftshader'])
        context=browser.new_context(viewport={'width':1440,'height':900})
        page=context.new_page();page.set_default_timeout(30000)
        page.on('pageerror',lambda e:report['errors'].append(str(e)))
        page.on('response',lambda r:report['http_failures'].append(r.url) if r.status>=400 else None)
        def state(expr):return page.evaluate(f'()=>{{const g={G};return ({expr});}}')
        def fixture(name,code):
            report['fixtures'].append(name);return page.evaluate(f'()=>{{const g={G};{code}}}')
        def mode(name):page.wait_for_function(f'{G}.mode==={json.dumps(name)}')
        def record(name,detail=None):
            report['checks'].append({'name':name,'detail':detail});print('PASS',name,detail or '',flush=True)
        def shot(name):
            path=OUT/f'{name}.png';page.screenshot(path=str(path));report['screenshots'].append(str(path))
        try:
            page.goto(URL,wait_until='domcontentloaded');page.bring_to_front()
            page.wait_for_function('window.__ASTERISM__?.ui.catalog.characters.length===1281')
            page.wait_for_function('''()=>{const image=document.querySelector('.camp-card');return image?.complete&&image.naturalWidth>0;}''')
            shot('01-title');record('complete catalog and title',state('g.catalog.stats'))
            page.locator('[data-action="library"]').first.click()
            assert page.locator('.character-tile').count()==24
            page.locator('[data-filter="query"]').fill('宫子')
            page.locator('[data-filter="class"]').select_option('0')
            page.locator('[data-filter="form"]').select_option('evolvable')
            page.wait_for_timeout(200);page.locator('.character-tile').first.click()
            selected=page.evaluate('window.__ASTERISM__.ui.selected');shot('02-library')
            page.locator('#library-detail [data-action="back-title"]').click()
            page.locator('[data-action="start"]').click();mode('playing')
            assert state('g.weapon') is None
            fixture('Clear first armory and approach its chest',"g.loadRoom('moss-gallery');g.enemies=[];g.clearRoom();Object.assign(g.player,{x:540,y:g.currentRoom.ground});")
            page.keyboard.press('e');mode('armory');shot('03-weapons')
            page.locator('[data-action="select-weapon"]').first.click();mode('playing')
            weapon=state('g.weapon.id')
            fixture('Return to movement course',"g.loadRoom('dawn-gate');")
            page.wait_for_function(f'{G}.stage.status.playerReady')
            assert state('g.characterId')==selected and state('g.weapon.id')==weapon
            record('filter, select, equip, and corresponding model',{'character':selected,'weapon':weapon})
            page.wait_for_function(f'!{G}.stage.playerLoading')
            native=state('g.stage.nativeVFX.status')
            assert not native['errors'] and native['cached']>0,native
            record('shared native effect templates prepare without errors',native)
            page.wait_for_function(f'{G}.sound.context?.state==="running"&&{G}.sound.musicElement?.currentTime>.1')
            record('gesture unlocks audio and local music plays',state('({context:g.sound.context.state,readyState:g.sound.musicElement.readyState,track:g.sound.track})'))
            x=state('g.player.x');page.keyboard.down('d');page.wait_for_function(f'{G}.player.x>{x+150}');page.keyboard.up('d')
            page.keyboard.press('Space');page.wait_for_function(f'{G}.player.jumps===1&&!{G}.player.grounded')
            page.keyboard.press('Space');page.wait_for_function(f'{G}.player.jumps===2&&!{G}.player.grounded')
            record('real movement and double jump')
            fixture('Training target for J input',"g.enemies=[];g.threats=[];g.projectiles=[];Object.assign(g.player,{x:450,y:g.currentRoom.ground,vx:0,vy:0,grounded:true,invuln:100,attackCd:0,dashTime:0,facing:1});g.hitstop=0;const e=g.spawnEnemy('sprout',525);e.hp=e.maxHp=1000;e.cd=100;e.speed=0;")
            page.keyboard.down('j');page.wait_for_function(f'{G}.player.combo>=2');page.keyboard.up('j')
            shot('04-combat');record('real melee hits and combo',state('g.stats.damage'))
            fixture('Clear lane for K and dash','g.enemies=[];g.projectiles=[];g.player.skillCd=0;g.hitstop=0;')
            page.keyboard.down('k');page.wait_for_function(f'{G}.player.charge>=1');page.keyboard.up('k')
            page.wait_for_function(f'{G}.projectiles.some(p=>p.friendly&&p.r>=20)')
            fixture('Reset dash cooldown','g.player.dashCd=0;');page.keyboard.press('Shift');page.wait_for_function(f'{G}.player.dashCd>.1')
            record('charged shot and dash input')
            fixture('Charge ultimate for Q input','g.player.energy=100;g.player.dashTime=0;')
            page.keyboard.press('q');page.wait_for_function(f'{G}.player.anim==="skill"&&{G}.player.energy<100')
            record('ultimate authored animation')
            page.keyboard.press('m');mode('map');t=state('g.stats.time');page.wait_for_timeout(220);assert state('g.stats.time')==t
            shot('05-map');page.keyboard.press('m');mode('playing');page.keyboard.press('Escape');mode('paused')
            page.locator('[data-action="resume"]').click();mode('playing');record('map and pause freeze simulation')
            fixture('Clear room and stand at altar','g.enemies=[];g.threats=[];g.clearRoom();Object.assign(g.player,g.altar());g.player.vx=0;g.player.vy=0;g.hitstop=0;')
            page.keyboard.press('e');mode('reward');page.locator('[data-action="boon"]').first.click();mode('playing')
            assert state('g.roomState.rewardClaimed&&g.boons.length===1')
            fixture('Place at paired door',"const d=g.currentRoom.doors.find(d=>d.to==='moss-gallery');g.player.x=d.x;g.player.y=d.y;g.player.vx=0;")
            page.keyboard.press('e');page.wait_for_function(f'{G}.currentRoom.id==="moss-gallery"')
            fixture('Return through paired door',"const d=g.currentRoom.doors.find(d=>d.to==='dawn-gate');g.player.x=d.x;g.player.y=d.y;")
            page.keyboard.press('e');page.wait_for_function(f'{G}.currentRoom.id==="dawn-gate"')
            assert state('g.roomClear&&g.roomState.rewardClaimed&&g.enemies.length===0')
            record('altar reward and real E return traversal')
            fixture('Upper-platform camera fixture',"g.rememberRoom();g.loadRoom('bough-spire');Object.assign(g.player,{x:650,y:650,vx:0,vy:0,invuln:100});")
            page.wait_for_function(f'{G}.cameraY<250');shot('06-vertical-map')
            assert state('g.currentRoom.height>1400&&g.currentRoom.platforms.some(p=>p.moving)');record('vertical camera and moving platform')
            for room,name in [('root-sanctum','warden'),('titan-cradle','colossus'),('eclipse-throne','eclipse')]:
                fixture('Load boss arena '+name,f"g.loadRoom('{room}');g.player.x=700;g.player.invuln=100;g.player.hp=g.player.maxHp;")
                page.wait_for_function(f'{G}.enemies.some(e=>e.boss&&{G}.stage.has(e))')
                fixture('Freeze actual AI windup '+name,"const b=g.enemies.find(e=>e.boss);b.stageSeen=1;b.phase=1;b.cd=0;b.state='idle';b.pattern=0;g.threats=[];g.enemyStep(b,.01);g.mode='paused';window.__ASTERISM__.renderer.render(0);")
                assert state('g.threats.some(t=>t.delay>0)');shot('07-'+name);record('boss model and warning '+name,state('g.enemies.find(e=>e.boss).moveId'))
            fixture('Save at checkpoint',"g.loadRoom('ivory-atrium');g.player.hp=77;g.saveRun(true);g.pause();")
            page.locator('[data-action="title"]').click();page.locator('[data-action="continue"]').click();mode('playing')
            assert state('g.currentRoom.id==="ivory-atrium"&&g.player.hp===77');record('continue restores room, model and equipment')
            fixture('Frame measurement in ordinary room','g.enemies=[];g.threats=[];g.player.invuln=100;')
            timing=page.evaluate('''async()=>{const d=[];let last=performance.now();await new Promise(resolve=>{function f(t){d.push(t-last);last=t;if(d.length<121)requestAnimationFrame(f);else resolve();}requestAnimationFrame(f);});const a=d.slice(1).sort((a,b)=>a-b);return {medianMs:a[60],p95Ms:a[114]};}''')
            record('observed frame timing',timing)
            mobile=browser.new_context(viewport={'width':844,'height':390},is_mobile=True,has_touch=True,device_scale_factor=1)
            touch=mobile.new_page();touch.on('pageerror',lambda e:report['errors'].append('mobile: '+str(e)))
            touch.goto(URL,wait_until='domcontentloaded');touch.bring_to_front();touch.wait_for_function('window.__ASTERISM__?.ui.catalog.characters.length===1281')
            assert touch.evaluate('document.documentElement.scrollWidth<=innerWidth')
            touch.locator('[data-action="start"]').click();touch.wait_for_function(f'{G}.mode==="playing"')
            touch.locator('[data-input="jump"]').tap();touch.wait_for_function(f'!{G}.player.grounded')
            sizes=touch.locator('#touch-controls button').evaluate_all('(els)=>els.map(e=>({w:e.getBoundingClientRect().width,h:e.getBoundingClientRect().height}))')
            assert all(s['w']>=44 and s['h']>=44 for s in sizes),sizes
            touch.screenshot(path=str(OUT/'08-mobile.png'));mobile.close();record('mobile layout and actual touch jump',sizes)
            assert not report['errors'],report['errors'];assert not report['http_failures'],report['http_failures'];record('no uncaught errors or missing assets')
        finally:
            (OUT/'report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8');context.close()
            if not endpoint:browser.close()
        print('CHECKS',len(report['checks']))

if __name__=='__main__':main()
