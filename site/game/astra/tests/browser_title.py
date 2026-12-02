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
        def playing():
            page.wait_for_function('window.__ASTERISM__.game.mode === "playing"')
        def records():
            return page.evaluate('()=>[localStorage["astra.run.v1"],localStorage["astra.checkpoint.v1"]]')

        page.goto(URL); ready()
        assert not page.locator('[data-action="continue"]').count()
        page.locator('[data-action="starter"]').first.click()
        first = page.evaluate('__ASTERISM__.ui.selected')
        click('weapons'); click('select-weapon'); click('back-title')
        weapon = page.evaluate('__ASTERISM__.ui.weapon.id')
        page.locator('#hard-mode').check()
        page.reload(); ready()
        assert page.locator('#hard-mode').is_checked()
        assert page.evaluate('[__ASTERISM__.ui.selected,__ASTERISM__.ui.weapon.id]') == [first, weapon]
        page.screenshot(path=OUT/'departure.png')
        click('start'); playing()
        # Only the attained location/playtime are a fixture. Save and restore are real.
        page.evaluate('''()=>{const g=__ASTERISM__.game;g.loadRoom('rose-hall');g.stats.time=754;g.toTitle();}''')
        assert '花冠双层庭' in page.locator('.camp-sheet h2').inner_text()
        assert '12分34秒' in page.locator('.camp-metrics').inner_text()
        assert '挑战' in page.locator('.camp-saved-party').inner_text()
        assert '保存时间未知' not in page.locator('.camp-heading').inner_text()
        before = records(); page.screenshot(path=OUT/'journey.png')
        click('backups')
        with page.expect_download() as download:
            click('export-save')
        exported=download.value
        backup_file=OUT/'roundtrip.json'; exported.save_as(backup_file)
        payload=json.loads(backup_file.read_text(encoding='utf-8'))
        assert payload['run']==json.loads(before[0]) and payload['checkpoint']==json.loads(before[1])
        page.locator('#backup-file').set_input_files(backup_file)
        assert page.get_by_role('button', name='覆盖并导入').is_visible()
        page.keyboard.press('Escape'); assert records()==before
        click('back-title')

        # A second browser profile simulates transferring the downloaded file to a new device.
        dest=browser.new_page(viewport={'width':390,'height':844},has_touch=True)
        dest.on('pageerror',lambda e:errors.append(str(e)))
        dest.goto(URL); dest.wait_for_function('window.__ASTERISM__?.ui.catalog.characters.length>100')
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
        dest.close(); page.bring_to_front()
        page.locator('[data-action="title-page"][data-id="new"]').click()
        page.locator('[data-action="starter"]').nth(1).click()
        second = page.evaluate('__ASTERISM__.ui.selected'); assert first != second
        assert page.evaluate('__ASTERISM__.ui.weapon') is None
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
            assert page.locator('[data-action="start"]').is_visible()
            page.screenshot(path=OUT/f'title-{width}.png')
            click('start')
            assert page.locator('[data-action="confirm-start"]').bounding_box()['height'] >= 44
            page.screenshot(path=OUT/f'confirm-{width}.png')
            click('back-title')
        click('start'); click('confirm-start'); playing()
        assert page.evaluate('[__ASTERISM__.game.characterId,__ASTERISM__.game.currentRoom.id,__ASTERISM__.game.hard]') == [second,'dawn-gate',False]
        page.evaluate('''()=>{__ASTERISM__.game.toTitle();const key='astra.run.v1',record=JSON.parse(localStorage[key]);delete record.savedAt;localStorage[key]=JSON.stringify(record);}''')
        page.reload(); ready(); assert '保存时间未知' in page.locator('.camp-heading').inner_text()
        click('continue'); playing()
        page.evaluate('''()=>{const g=__ASTERISM__.game;g.loadRoom('rose-hall');g.saveRun(true);g.loadRoom('dawn-gate');g.toTitle();localStorage['astra.run.v1']='{';}''')
        page.reload(); ready(); assert '花冠双层庭' in page.locator('.camp-sheet h2').inner_text()
        click('continue'); playing(); assert page.evaluate('__ASTERISM__.game.currentRoom.id')=='rose-hall'
        assert not errors,errors
        browser.close()
        print('PASS: title, loadout, resume, legacy save, file download, cross-profile import and resume, cancel, invalid JSON, portrait and landscape')


if __name__=='__main__':
    main()
