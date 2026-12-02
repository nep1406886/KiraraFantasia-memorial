"""Exercise both mirror endings, including a pending legacy save and lamp recovery."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

URL=os.environ.get('ASTRA_TEST_URL','http://127.0.0.1:8765/site/game/astra/index.html')
OUT=Path(__file__).resolve().parents[4]/'.codex-tmp/astra-winter'

def main():
    OUT.mkdir(parents=True,exist_ok=True)
    with sync_playwright() as pw:
        browser=pw.chromium.launch(channel=os.environ.get('ASTRA_BROWSER','msedge'),args=['--enable-unsafe-swiftshader'])
        page=browser.new_page(viewport={'width':1280,'height':800});errors=[]
        page.on('pageerror',lambda err:errors.append(str(err)))
        def game(expr):return page.evaluate('()=>{const g=__ASTERISM__.game;'+expr+'}')
        def wait(expr):page.wait_for_function('()=>{const g=window.__ASTERISM__?.game;return g&&('+expr+')}')
        def click(action):page.locator('[data-action="'+action+'"]').first.click()
        page.goto(URL);wait('g.catalog?.cards?.length===685')
        original=page.evaluate('__ASTERISM__.ui.selected')
        game('g.rollForGuest=()=>.04;')
        click('start');wait('g.player?.character.id==="winter-general"')
        game("g.loadRoom('moss-gallery');g.enemies=[];g.clearRoom();Object.assign(g.player,{x:540,y:g.currentRoom.ground});")
        assert game('return g.findInteraction()?.type||null')!='armory'
        game("const e=g.spawnEnemy('sprout',720,g.player.y);e.hp=e.maxHp=900;e.speed=0;e.cd=100;g.player.facing=1;")
        page.keyboard.down('j');wait('g.player.job.snow===3');page.keyboard.up('j')
        page.keyboard.down('k');wait('g.player.charge===1');page.screenshot(path=OUT/'frost-aim.png');page.keyboard.up('k');wait('g.player.skillCd>0 && g.player.job.snow===0')
        game("g.loadRoom('forge-steps');g.player.energy=100;g.player.invuln=99;g.enemies[0].hp-=90;g.saveRun();")
        page.reload();wait('g.catalog?.cards?.length===685');click('continue');wait('g.mode==="playing"');
        assert game('return [g.characterId,g.player.character.id,g.weapon,g.enemies[0].kind,g.enemies[0].hp]')==[original,'winter-general',None,'winter-general',590]
        game("g.enemies[0].cd=0;g.player.x=g.enemies[0].x-185;g.player.energy=100;g.player.facing=1;g.player.invuln=99;")
        wait('g.threats.length>0');page.screenshot(path=OUT/'mirror.png');page.keyboard.press('q');wait('g.player.energy<100');wait('g.enemies[0].hp<590');
        # Exercise the final hit with normal player input without making the test fight all 680 HP.
        game('const b=g.enemies[0];b.hp=1;b.cd=100;g.player.x=b.x-115;g.player.attackCd=0;g.player.facing=1;')
        page.keyboard.down('j');wait('g.mode==="winterChoice"');page.keyboard.up('j')
        def backup():
            return page.evaluate('''async()=>{const m=await import('./js/journey-backup.js'),g=__ASTERISM__.game;
              const text=m.encodeBackup(g.savedJourney(),g.savedJourney(true));m.decodeBackup(text,g.catalog);return text}''')
        def restore(text):
            game('g.toTitle()')  # Imports happen at the title, outside gameplay autosave.
            page.evaluate('''async text=>{const m=await import('./js/journey-backup.js');
              m.installBackup(localStorage,m.decodeBackup(text,__ASTERISM__.game.catalog),m.readSlots(localStorage))}''',text)
            page.reload();wait('g.catalog?.cards?.length===685');click('continue')
        pending=backup()
        lamp=game('return g.savedJourney(true).roomId')
        for action,state,actor in [('winter-stay','stayed','winter-general'),('winter-return','returned',original)]:
            restore(pending);wait('g.mode==="winterChoice"');page.keyboard.press('Escape')
            assert game('return [g.mode,g.exploration.winter]')==['winterChoice','victory']
            page.locator('.winter-fireside img').evaluate('(img)=>img.decode()')
            if state=='stayed':page.screenshot(path=OUT/'fireside.png')
            click(action);wait('g.mode==="playing"')
            assert game('return [g.exploration.winter,g.player.character.id,g.savedJourney(true).roomId]')==[state,actor,lamp]
            restore(backup());wait('g.mode==="playing"')
            assert game('return [g.exploration.winter,g.player.character.id]')==[state,actor]
            page.keyboard.press('Escape');assert page.locator('[data-action="winter-choice"]').count()==0;click('resume')
            page.evaluate('()=>__ASTERISM__.game.resumeCheckpoint()')
            assert game('return [g.currentRoom.id,g.player.character.id,g.exploration.winter]')==[lamp,actor,state]
            game("g.loadRoom('forge-steps')");assert game('return [g.roomClear,g.enemies.length,g.mode]')==[True,0,'playing']
        wait('g.stage.playerRecord?.characterId===g.characterId')
        # Sample the real preparation clip of each class, then cancel while K stays held.
        for job in range(5):
            page.evaluate('''async job=>{const g=__ASTERISM__.game;g.rollForGuest=()=>.9;
              await g.start(g.catalog.cards.find(c=>c.classId===job));g.enemies=[];g.player.invuln=100}''',job)
            page.keyboard.down('k');wait('g.player.charge===1');wait('g.stage.playerRecord?.state==="'+('guard' if job==3 else 'charge')+'"')
            page.keyboard.press('Shift');wait('g.player.dashCd>0 && g.player.dashTime<=0');page.keyboard.up('k')
            assert game('return [g.player.charging,g.player.skillCd]')==[False,0]
            page.keyboard.down('k');wait('g.player.charge>.1');page.keyboard.up('k');wait('g.player.skillCd>0 && !g.player.charging')
        assert not errors,errors
        browser.close();print('PASS winter guest, input, mirror fight, save transfer and handback')

if __name__=='__main__':main()
