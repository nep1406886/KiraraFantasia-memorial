"""Check that departure preferences and the castle autosave never replace one another."""
import os
import json
from pathlib import Path
from playwright.sync_api import sync_playwright

URL = os.environ.get('ASTRA_TEST_URL', 'http://127.0.0.1:8781/site/game/astra/index.html')
OUT = Path(__file__).resolve().parents[4] / '.codex-tmp/astra-title'


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel=os.environ.get('ASTRA_BROWSER', 'msedge'), args=['--enable-unsafe-swiftshader'])
        page = browser.new_page(viewport={'width': 1440, 'height': 900})
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        def click(action):
            page.locator(f'[data-action="{action}"]').first.click()
        def ready():
            page.wait_for_function('window.__ASTERISM__?.ui.catalog.characters.length > 100')
            page.evaluate('window.__ASTERISM__.game.rollForGuest=()=>.9')
        def playing():
            page.wait_for_function('window.__ASTERISM__.game.mode === "playing"')
        def records():
            return page.evaluate('()=>[localStorage["astra.run.v1"],localStorage["astra.checkpoint.v1"]]')

        page.goto(URL); ready()
        assert page.locator('[data-action="continue"]').is_disabled()
        assert page.locator('.camp-roster small').all_text_contents()==['琪拉拉','兰普','克蕾尔','乌兹兹','爱丽丝・卡塔雷特']
        assert page.evaluate('__ASTERISM__.ui.selected')=='card_32002000_base'
        click('library')
        search=page.locator('[data-filter="query"]')
        detail=page.locator('#library-detail')
        def check_art(card, rarity):
            page.wait_for_function('id=>{const im=document.querySelector("#library-detail img");return im?.src.endsWith("/"+id+".webp")&&im.naturalWidth>0}',arg=card)
            assert f'{rarity}星' in detail.inner_text() and f'卡号 {card}' in detail.inner_text()
        search.fill('由乃');page.locator('[data-id="card_10000000_base"]').click()
        check_art('10000000',3)
        assert not detail.locator('.art-switch').count()
        page.screenshot(path=OUT/'yuno-three-stars.png')
        page.locator('[data-id="card_10002000_base"]').click();check_art('10002000',5)
        detail.locator('[data-form="evolved"]').focus();page.keyboard.press('Enter');check_art('10002001',5)
        first = page.evaluate('__ASTERISM__.ui.selected');assert first=='card_10002000_base'
        detail.locator('[data-action="back-title"]').click()
        assert not page.locator('[data-action="weapons"]').count()
        page.locator('#hard-mode').check()
        page.reload(); ready()
        assert page.locator('#hard-mode').is_checked()
        assert page.evaluate('__ASTERISM__.ui.selected') == first
        page.screenshot(path=OUT/'departure.png')
        click('start'); playing()
        assert page.evaluate('[__ASTERISM__.game.characterId,__ASTERISM__.game.weapon]')==[first,None]
        # Arrange room positions and enemy clearance. Claim, dialogue and inventory use real controls.
        def stand(room,x,clear):
            page.evaluate('''([room,x,clear])=>{const g=__ASTERISM__.game;g.loadRoom(room);if(clear){g.enemies=[];g.clearRoom();}Object.assign(g.player,{x,y:g.currentRoom.ground,vx:0,vy:0,invuln:100});}''',[room,x,clear])
        stand('moss-gallery',540,False);page.keyboard.press('e');playing()
        assert not page.evaluate('__ASTERISM__.game.roomState.gearClaimed')
        stand('moss-gallery',540,True);page.keyboard.press('e');click('close-find');playing()
        page.keyboard.press('e');click('select-weapon');playing()
        weapon=page.evaluate('__ASTERISM__.game.weapon.id')
        assert page.evaluate('__ASTERISM__.game.findInteraction()?.type||null')!='armory'
        page.keyboard.press('Escape');click('weapons')
        page.locator('[data-action="select-weapon"][data-id=""]').click()
        assert page.evaluate('__ASTERISM__.game.weapon') is None
        page.locator(f'[data-action="select-weapon"][data-id="{weapon}"]').click()
        click('back-pause');click('resume');playing()
        for room,x,name in [('glass-library',620,'白山羊'),('forge-steps',870,'暗黑冬将军'),('comet-walk',850,'伊比斯')]:
            stand(room,x,True)
            for _ in range(2):
                page.keyboard.press('e');page.locator('.visitor-note').wait_for()
                assert page.locator('.visitor-note h2').inner_text()==name
                page.wait_for_function('document.querySelector(".visitor-note img")?.naturalWidth>0')
                click('close-find');playing()
                assert page.evaluate('__ASTERISM__.game.currentRoom.id')==room
        page.evaluate('''()=>{const g=__ASTERISM__.game;g.loadRoom('rose-hall');g.stats.time=754;g.toTitle();}''')
        assert '花冠双层庭' in page.locator('.camp-sheet h2').inner_text()
        assert '12分34秒' in page.locator('.camp-metrics').inner_text()
        assert '挑战' in page.locator('.camp-saved-party').inner_text()
        assert '保存时间未知' not in page.locator('.camp-resume .camp-heading').inner_text()
        before = records(); page.screenshot(path=OUT/'journey.png')
        click('backups')
        with page.expect_download() as download:
            click('export-save')
        exported=download.value
        backup_file=OUT/'roundtrip.json'; exported.save_as(backup_file)
        payload=json.loads(backup_file.read_text(encoding='utf-8'))
        assert payload['run']==json.loads(before[0]) and payload['checkpoint']==json.loads(before[1])
        page.locator('#backup-file').set_input_files(backup_file)
        page.get_by_role('button', name='覆盖并导入').wait_for()
        page.keyboard.press('Escape'); assert records()==before
        click('back-title')

        # A second browser profile simulates transferring the downloaded file to a new device.
        dest=browser.new_page(viewport={'width':390,'height':844},has_touch=True)
        dest.on('pageerror',lambda e:errors.append(str(e)))
        dest.goto(URL); dest.wait_for_function('window.__ASTERISM__?.ui.catalog.characters.length>100')
        dest.locator('[data-action="library"]').first.tap()
        evolved_tab=dest.locator('.art-switch [data-form="evolved"]');evolved_tab.tap()
        assert evolved_tab.get_attribute('aria-pressed')=='true' and evolved_tab.bounding_box()['height']>=44
        dest.wait_for_function('document.querySelector("#library-detail img")?.naturalWidth>0')
        dest.screenshot(path=OUT/'mobile-art.png')
        dest.locator('.library-heading [data-action="back-title"]').tap()
        dest.get_by_role('button',name='存档管理').click()
        assert dest.get_by_role('button',name='导出存档').is_disabled()
        dest.locator('#backup-file').set_input_files({'name':'broken.json','mimeType':'application/json','buffer':b'{'})
        dest.get_by_text('无法读取文件',exact=False).wait_for()
        dest.locator('#backup-file').set_input_files(backup_file)
        dest.get_by_role('button',name='确认导入').wait_for()
        assert '花冠双层庭' in dest.locator('.archive-record').inner_text()
        dest.screenshot(path=OUT/'import-preview.png')
        dest.get_by_role('button',name='确认导入').click(); dest.reload()
        dest.locator('[data-action="continue"]').click()
        dest.wait_for_function('window.__ASTERISM__.game.mode==="playing"')
        assert dest.evaluate('[__ASTERISM__.game.currentRoom.id,__ASTERISM__.game.characterId,__ASTERISM__.game.weapon.id,__ASTERISM__.game.hard]')==['rose-hall',first,weapon,True]
        assert dest.evaluate('__ASTERISM__.game.savedJourney(true).roomId')==payload['checkpoint']['roomId']
        assert dest.evaluate('__ASTERISM__.game.exploration.gearIds')==[weapon]
        dest.keyboard.press('Escape');dest.get_by_text('旅途纪念',exact=True).click()
        keepsakes=dest.locator('.pause-guide[open]').inner_text()
        assert all(keepsakes.count(name)==1 for name in ('白色信笺','霜纹军印','星路速写'))
        # Older saves know the equipped weapon, but have no inventory field.
        dest.evaluate('''()=>{const r=JSON.parse(localStorage['astra.run.v1']);delete r.exploration.gearIds;localStorage['astra.run.v1']=JSON.stringify(r)}''')
        dest.reload();dest.locator('[data-action="continue"]').click()
        dest.wait_for_function('window.__ASTERISM__.game.mode==="playing"')
        assert dest.evaluate('__ASTERISM__.game.exploration.gearIds')==[weapon]
        dest.close(); page.bring_to_front()
        assert page.locator('[data-action="continue"]').is_enabled() and page.locator('[data-action="start"]').is_enabled()
        page.locator('[data-action="starter"]').nth(1).click()
        second = page.evaluate('__ASTERISM__.ui.selected'); assert first != second
        assert '初始武器' in page.locator('.camp-weapon').inner_text()
        page.locator('#hard-mode').uncheck(); click('start')
        page.keyboard.press('Escape'); assert page.locator('.camp-roster').is_visible()
        assert records() == before
        page.reload(); ready(); click('continue'); playing()
        assert page.evaluate('[__ASTERISM__.game.characterId,__ASTERISM__.game.weapon.id,__ASTERISM__.game.hard,__ASTERISM__.game.currentRoom.id]') == [first,weapon,True,'rose-hall']
        page.keyboard.press('Escape'); click('restart')
        assert page.evaluate('__ASTERISM__.ui.selected') == second
        assert not page.locator('#hard-mode').is_checked()
        for width,height in [(390,844),(844,390)]:
            page.set_viewport_size({'width':width,'height':height})
            assert page.evaluate('()=>{const n=document.querySelector(".camp-title");return n.scrollWidth<=n.clientWidth+1}')
            for action in ('continue','start'):
                button=page.locator(f'[data-action="{action}"]');box=button.bounding_box()
                assert button.is_enabled() and 0<=box['y']<box['y']+box['height']<=height,(action,box,height)
            page.screenshot(path=OUT/f'title-{width}.png')
            click('start')
            assert page.locator('[data-action="confirm-start"]').bounding_box()['height'] >= 44
            page.screenshot(path=OUT/f'confirm-{width}.png')
            click('back-title')
        click('start'); click('confirm-start'); playing()
        assert page.evaluate('[__ASTERISM__.game.characterId,__ASTERISM__.game.currentRoom.id,__ASTERISM__.game.hard]') == [second,'dawn-gate',False]
        assert page.evaluate('[__ASTERISM__.game.weapon,__ASTERISM__.game.exploration.gearIds]')==[None,[]]
        page.evaluate('''()=>{__ASTERISM__.game.toTitle();const key='astra.run.v1',record=JSON.parse(localStorage[key]);delete record.savedAt;localStorage[key]=JSON.stringify(record);}''')
        page.reload(); ready(); assert '保存时间未知' in page.locator('.camp-resume .camp-heading').inner_text()
        click('continue'); playing()
        page.evaluate('''()=>{const g=__ASTERISM__.game;g.loadRoom('rose-hall');g.saveRun(true);g.loadRoom('dawn-gate');g.toTitle();localStorage['astra.run.v1']='{';}''')
        page.reload(); ready(); assert '花冠双层庭' in page.locator('.camp-sheet h2').inner_text()
        click('continue'); playing(); assert page.evaluate('__ASTERISM__.game.currentRoom.id')=='rose-hall'
        # Set up a quiet lamp, using genuine blessings and the normal E interaction.
        page.evaluate('''async()=>{const g=__ASTERISM__.game;const {BOONS}=await import('./js/data.js');g.loadRoom('dawn-gate','lamp');g.enemies=[];g.grantBoon(BOONS[0]);}''')
        page.keyboard.press('e'); playing()
        page.evaluate('''async()=>{const {BOONS}=await import('./js/data.js');__ASTERISM__.game.grantBoon(BOONS[1]);}''')
        hp=page.evaluate('__ASTERISM__.game.player.maxHp')
        page.keyboard.press('e'); click('defer-evolution'); playing()
        assert not page.evaluate('__ASTERISM__.game.player.character.evolved')
        page.keyboard.press('e'); click('evolve'); playing()
        page.wait_for_function('''()=>{const g=__ASTERISM__.game;return g.player.character.evolved && g.stage.playerRecord?.characterId===g.characterId && !g.stage.playerLoading}''')
        evolved=page.evaluate('__ASTERISM__.game.characterId')
        assert page.evaluate('[__ASTERISM__.game.savedJourney(true).characterId,__ASTERISM__.game.player.maxHp,__ASTERISM__.game.boons.length]')==[evolved,hp+20,2]
        page.evaluate('__ASTERISM__.game.toTitle()'); page.reload(); ready(); click('continue'); playing()
        assert page.evaluate('[__ASTERISM__.game.characterId,__ASTERISM__.game.player.maxHp]')==[evolved,hp+20]
        page.evaluate('__ASTERISM__.game.toTitle("new")'); click('start'); click('confirm-start'); playing()
        assert page.evaluate('__ASTERISM__.game.characterId')==second
        assert not errors,errors
        browser.close()
        print('PASS: title, loadout, resume, legacy save, file download, cross-profile import and resume, cancel, invalid JSON, portrait and landscape')


if __name__=='__main__':
    main()
