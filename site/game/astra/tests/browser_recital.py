"""Real selection and cast input, followed by explicit wave/boss fixtures for UI transitions."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

URL = os.getenv('ASTRA_TEST_URL', 'http://127.0.0.1:8765/site/game/astra/index.html')
OUT = Path(__file__).resolve().parents[4] / '.tmp_kf' / 'recital-browser'
G = 'window.__ASTERISM__.game'


def check_combat_layout(page):
    page.wait_for_function("document.querySelector('.job-name').textContent.length > 0")
    boxes = page.evaluate('''() => {
        const bounds = selector => document.querySelector(selector).getBoundingClientRect().toJSON();
        return {stage: bounds('#stage'), job: bounds('#class-state'), hp: bounds('.hud-player'),
                combo: bounds('#combo-box'), room: bounds('.hud-room'), instrument: bounds('#recital-instrument')};
    }''')
    stage, hp, job = boxes['stage'], boxes['hp'], boxes['job']
    assert hp['top'] <= job['top'] < job['bottom'] <= hp['bottom'] + 1, boxes
    assert hp['bottom'] < stage['top'] + stage['height'] * .25, boxes
    assert hp['right'] < boxes['room']['left'] and boxes['combo']['top'] >= hp['bottom'], boxes
    assert boxes['instrument']['left'] > stage['left'] + stage['width'] * .65, boxes


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    errors = []
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel=os.getenv('ASTRA_BROWSER', 'msedge'), args=['--enable-unsafe-swiftshader'])
        for touch in [False, True]:
            viewport = {'width': 854 if touch else 1280, 'height': 393 if touch else 720}
            ctx = browser.new_context(viewport=viewport, has_touch=touch, is_mobile=touch)
            page = ctx.new_page()
            page.on('pageerror', lambda error: errors.append(str(error)))
            page.on('response', lambda r: errors.append(f'{r.status} {r.url}') if r.status >= 400 else None)
            if touch:
                page.set_viewport_size({'width': 390, 'height': 844})
            page.goto(URL, wait_until='domcontentloaded')
            page.wait_for_function('window.__ASTERISM__?.ui.catalog.characters.length>100')
            page.evaluate("localStorage.setItem('astra.run.v1','old journey');localStorage.setItem('astra.checkpoint.v1','old lamp')")
            if touch:
                cover_button = page.locator('[data-action="recital-lobby"]').bounding_box()
                assert cover_button['height'] >= 44 and cover_button['y'] + cover_button['height'] <= 844
            page.locator('[data-action="recital-lobby"]').click()
            if touch:
                cards = [card.bounding_box() for card in page.locator('.score-card').all()]
                assert len(cards) == 3 and cards[2]['y'] > cards[1]['y'] > cards[0]['y']
                assert cards[2]['y'] + cards[2]['height'] <= 844
                assert page.locator('.score-lead .score-tap').is_visible()
                page.set_viewport_size(viewport)
            page.screenshot(path=OUT / ('lobby-touch.png' if touch else 'lobby.png'))
            page.locator('[data-id="rain"]').click()
            page.wait_for_function(f"{G}.mode==='playing' && {G}.stage.has({G}.player)")
            if not touch:
                page.set_viewport_size({'width': 692, 'height': 412})
            check_combat_layout(page)
            page.screenshot(path=OUT / ('hud-touch.png' if touch else 'hud-692.png'))
            if not touch:
                page.set_viewport_size(viewport)
                check_combat_layout(page)
            if touch:
                slot = page.locator('#recital-instrument')
                assert slot.bounding_box()['height'] >= 44
                slot.tap()
            else:
                page.keyboard.press('r')
            page.wait_for_function(f'{G}.recital.casts===1')
            page.wait_for_function(f'{G}.stats.damage>0')
            print('PASS cast input, damage and model', 'touch' if touch else 'keyboard', flush=True)
            if not touch:
                page.screenshot(path=OUT / 'flower-stage.png')
                for act, choice in [(0, 'echo'), (1, 'frost-letter')]:
                    for wave in range(2):
                        page.wait_for_function(f'{G}.recital.act==={act} && {G}.recital.wave==={wave}')
                        page.evaluate(f'{G}.enemies.forEach(e=>e.hp=0)')
                    page.wait_for_function(f"{G}.mode==='intermission'")
                    if act == 1:
                        assert '霜火崩裂' in page.locator('[data-id="frost-letter"]').inner_text()
                    page.screenshot(path=OUT / f'intermission-{act}.png')
                    page.locator(f'[data-action="arrange"][data-id="{choice}"]').click()
                page.wait_for_function(f'{G}.enemies.some(e=>e.kind==="lyre"&&{G}.stage.has(e))')
                page.evaluate(f'''()=>{{const g={G},e=g.enemies[0];g.player.x=e.x-260;e.pattern=2;e.cd=0;e.state='idle';g.threats=[];g.enemyStep(e,.01);}}''')
                page.keyboard.press('r');page.wait_for_function(f'{G}.recital.breaks===1');page.screenshot(path=OUT / 'broken-lyre.png')
                page.evaluate(f"()=>{{const g={G};g.damageEnemy(g.enemies[0],5000,'blade');}}")
                page.wait_for_function(f"{G}.mode==='over'")
                assert '指挥席属于你' in page.locator('.score-panel').inner_text()
                page.screenshot(path=OUT / 'curtain.png')
                print('PASS both intermissions, native lyre, interrupt and curtain', flush=True)
            assert page.evaluate("localStorage.getItem('astra.run.v1')==='old journey' && localStorage.getItem('astra.checkpoint.v1')==='old lamp'")
            ctx.close()
        browser.close()
    assert not errors, errors


if __name__ == '__main__':
    main()
