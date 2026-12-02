"""Visual/interaction regression for the polish pass. Fixtures are explicitly recorded."""
import json, os, sys
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT=Path(__file__).resolve().parents[4]
OUT=Path(os.environ.get('ASTRA_TEST_OUT',str(ROOT/'.tmp_kf/astra-polish-tests')))
URL=os.environ.get('ASTRA_TEST_URL','http://127.0.0.1:8781/site/game/astra/index.html')
G='window.__ASTERISM__.game'

def main():
    sys.stdout.reconfigure(encoding='utf-8');OUT.mkdir(parents=True,exist_ok=True)
    report={'checks':[],'errors':[],'http_failures':[],'fixtures':[]}
    with sync_playwright() as pw:
        browser=pw.chromium.launch(channel=os.environ.get('ASTRA_BROWSER','msedge'),headless=True,args=['--enable-unsafe-swiftshader'])
        context=browser.new_context(viewport={'width':1440,'height':900},has_touch=True)
        page=context.new_page()
        page.on('pageerror',lambda e:report['errors'].append(str(e)))
        page.on('response',lambda r:report['http_failures'].append(r.url) if r.status>=400 else None)
        def fixture(name,code):
            report['fixtures'].append(name)
            return page.evaluate(f'async()=>{{const g={G};const ui=g.ui;const data=await import("./js/data.js");{code}}}')
        def record(name,detail=None):
            report['checks'].append({'name':name,'detail':detail});print('PASS',name,detail or '',flush=True)
        def shot(name):page.screenshot(path=str(OUT/(name+'.png')))
        try:
            page.goto(URL,wait_until='domcontentloaded')
            page.wait_for_function('window.__ASTERISM__?.ui.catalog.characters.length===1281')
            page.locator('[data-action="start"]').click()
            page.wait_for_function(f'{G}.mode==="playing"&&{G}.stage.status.playerReady')
            fixture('One partner owned; offer frost and two other blessings',"g.enemies=[];g.threats=[];g.boons=[data.BOONS.find(b=>b.id==='ember-petal')];g.mods={burn:4};g.clearRoom();g.openReward();g.rewardChoices=['frost-letter','prism-focus','aegis-bloom'].map(id=>data.BOONS.find(b=>b.id===id));ui.reward(g.rewardChoices);")
            assert page.locator('.boon-tier').count()==3
            assert page.locator('[data-id="frost-letter"] .synergy-preview.ready').count()==1
            assert '选择即唤醒' in page.locator('[data-id="frost-letter"]').inner_text()
            page.wait_for_function("[...document.querySelectorAll('.boon-art')].every(img=>img.naturalWidth>0)")
            assert page.locator('.boon-card:focus').get_attribute('data-id')=='frost-letter'
            page.keyboard.press('ArrowDown');assert page.locator('.boon-card:focus').get_attribute('data-id')=='prism-focus'
            page.keyboard.press('ArrowUp');shot('09-reward');page.keyboard.press('Space')
            page.wait_for_function(f'{G}.synergy("thermal-shatter")&&{G}.mode==="playing"')
            record('reward tier and unlock preview match the equipped combat synergy')
            page.locator('[data-action="build"]').click()
            page.wait_for_function(f'{G}.mode==="paused"')
            assert page.locator('.synergy-card.active').count()==1
            assert page.locator('.synergy-card').count()==8
            t=page.evaluate(f'{G}.stats.time');page.wait_for_timeout(150);assert page.evaluate(f'{G}.stats.time')==t
            shot('10-build');page.locator('[data-action="resume"]').click()
            page.wait_for_function(f'{G}.mode==="playing"');record('build screen freezes simulation and resumes with all eight recipes')
            page.wait_for_function(f'window.__ASTERISM__.renderer.images.get({G}.player.character.cardArt||{G}.player.character.portrait)?.naturalWidth>0')
            fixture('Prepare and freeze original-card ultimate',"g.player.energy=100;g.player.dashTime=0;g.player.x=600;g.player.y=g.currentRoom.ground;g.camera=100;g.cameraY=g.currentRoom.ground-650;g.ultimate();g.flash=0;g.cinematic.life=.7;g.effects.forEach(f=>f.life=f.maxLife*.65);g.mode='paused';window.__ASTERISM__.renderer.render(.1);")
            shot('11-ultimate');record('ultimate card cut-in and coherent authored model render')
            tint=fixture('Apply and clear status on the real player materials',"const s=g.stage,r=s.playerRecord,p=g.player;const before=[...r.materials].map(([m])=>m.color.toArray());p.flash=.12;p.slow=2;s.pose(r,p,0);const altered=[...r.materials].some(([m],i)=>m.color.toArray().some((v,j)=>v!==before[i][j]));p.flash=0;p.slow=0;s.pose(r,p,0);const restored=[...r.materials].every(([m,base])=>m.color.equals(base));return {materials:r.materials.size,altered,restored};")
            assert tint['materials']>0 and tint['altered'] and tint['restored'];record('status tint restores authored colors without cumulative mutation',tint)
            fixture('All effect paths at finite coordinates, independent of gameplay RNG',"const r=window.__ASTERISM__.renderer,{drawEffect,drawThreat,drawProjectile}=await import('./js/vfx.js');const previous=g.random;g.random=()=>{throw new Error('render consumed combat RNG')};try{for(const type of ['slash','enemySlash','hit','shatter','break','resonance','ultimate','cast','aegis','parry','dash','trail','bolt','pillar']){for(const life of [.4,.2,.001])drawEffect(r,{type,x:600,y:500,r:120,color:'#cde4ff',life,maxLife:.4,tx:800,ty:550,dir:1});}for(const shape of ['circle','beam','rect'])for(const delay of [.5,0])drawThreat(r,{shape,x:600,y:550,radius:85,w:140,h:200,life:1,delay,maxDelay:.5,color:'#dbb2e8',label:'预警'});drawProjectile(r,{x:600,y:500,vx:700,vy:0,r:20,color:'#cde4ff'});}finally{g.random=previous;}")
            record('all new effects render at start, middle and expiry without gameplay random consumption')
            fixture('Freeze boss and place toast in its normal safe area',"g.mode='playing';g.loadRoom('eclipse-throne');g.player.invuln=100;g.player.x=700;g.camera=200;g.cameraY=150;ui.update(.1);ui.toast('第二乐章 · 星核觉醒','击破镜像，打断星环咏唱');")
            page.wait_for_function(f'{G}.enemies.some(e=>e.boss&&{G}.stage.has(e))')
            fixture('Commit boss warning and keep it visible',"const b=g.enemies.find(e=>e.boss);b.stageSeen=2;b.phase=2;b.cd=0;b.state='idle';b.pattern=0;g.threats=[];g.enemyStep(b,.01);g.mode='paused';ui.update(.1);window.__ASTERISM__.renderer.render(0);")
            overlap=page.evaluate('''()=>{const r=id=>document.getElementById(id).getBoundingClientRect();const a=r('boss-hud'),b=r('toast');return a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top;}''')
            assert not overlap
            assert fixture('Compare boss readout to the current telegraph', "const b=g.enemies.find(e=>e.boss);const cast=g.threats.find(t=>t.sourceId===b.id&&t.delay>0&&t.label);return !!cast&&document.getElementById('boss-phase').textContent===cast.label;")
            assert page.locator('.hud-room').is_hidden()
            shot('12-boss-safe-hud');record('boss HUD and toast occupy separate regions with room banner hidden')
            fixture('Reduced motion render with ultimate and impact',"g.settings.reducedMotion=true;g.impactZoom=.018;g.shake=12;g.player.energy=100;g.ultimate();g.cinematic.life=.6;window.__ASTERISM__.renderer.render(0);")
            record('reduced motion path renders without camera-shake errors')
            fixture('Restore playing input for mobile layout check',"g.resume();g.loadRoom('dawn-gate');g.enemies=[];g.threats=[];g.player.invuln=100;")
            page.set_viewport_size({'width':844,'height':390})
            page.locator('[data-action="build"]').click()
            assert page.locator('[data-action="resume"]').is_visible()
            assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
            shot('13-small-build');page.locator('[data-action="resume"]').click()
            fixture('Small-screen reward card fixture',"g.clearRoom();g.openReward();g.rewardChoices=['prism-focus','stellar-encore','aegis-bloom'].map(id=>data.BOONS.find(b=>b.id===id));ui.reward(g.rewardChoices);")
            for card in page.locator('.boon-card').all():
                bounds=card.bounding_box();assert bounds and bounds['x']>=0 and bounds['x']+bounds['width']<=844
            shot('14-small-reward');page.locator('[data-action="boon"]').last.tap()
            page.wait_for_function(f'{G}.mode==="playing"');record('small-screen build and reward stay usable without horizontal overflow')
            fixture('Two consecutive reward picks on a keyboard',"g.loadRoom('clock-hall');g.roomClear=true;g.openReward();g.rewardLeft=2;")
            page.keyboard.down('Enter');page.wait_for_function(f'{G}.mode==="reward"&&{G}.rewardLeft===1')
            page.keyboard.down('Enter');assert page.evaluate(f'{G}.mode==="reward"&&{G}.rewardLeft===1')
            page.keyboard.up('Enter');page.keyboard.press('Enter');page.wait_for_function(f'{G}.mode==="playing"')
            record('holding confirm cannot spend both reward picks')
            assert not report['errors'],report['errors'];assert not report['http_failures'],report['http_failures']
            record('no uncaught errors or failed resources in polish scenarios')
        finally:
            (OUT/'polish-report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8');context.close();browser.close()
    print('CHECKS',len(report['checks']))

if __name__=='__main__':main()
