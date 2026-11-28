"""Exercise responsive browsing, replacement and filtering through real controls."""
import json
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[4]
OUT = ROOT / '.codex-tmp/defense-loadout'
URL = os.environ.get('DEFENSE_TEST_URL', 'http://127.0.0.1:8781/site/game/etowaria-defense/?review=1')


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    report = {'checks': [], 'errors': [], 'missing': [], 'layouts': []}

    def check(name, condition, detail=None):
        report['checks'].append({'name': name, 'ok': bool(condition), 'detail': detail})
        print(('PASS ' if condition else 'FAIL ') + name, flush=True)
        assert condition, (name, detail)

    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch(channel='msedge', args=['--enable-unsafe-swiftshader'])
            page = browser.new_page(viewport={'width': 1440, 'height': 900})
            page.on('pageerror', lambda error: report['errors'].append(str(error)))
            page.on('response', lambda response: report['missing'].append(response.url) if response.status >= 400 else None)
            page.goto(URL)
            page.locator('#start-endless:enabled').click(timeout=60000)
            page.locator('.loadout .deck-card').first.wait_for()
            check('paged catalogue has 24 cards', page.locator('.loadout .deck-card').count() == 24)
            for width, height in [(1440, 900), (1280, 720), (1024, 768), (820, 1180), (768, 1024), (390, 844), (360, 640), (320, 568), (844, 390), (568, 320)]:
                page.set_viewport_size({'width': width, 'height': height})
                page.locator('[data-loadout-view="library"]').click()
                page.locator('.campaign-map').evaluate('(n)=>n.scrollTop=0')
                page.wait_for_timeout(100)
                layout = page.evaluate('''() => {
                  const rect=s=>{const r=document.querySelector(s).getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,right:r.right,bottom:r.bottom}};
                  const map=document.querySelector('.campaign-map'),cards=document.querySelector('.loadout-scroll');
                  return {viewport:[innerWidth,innerHeight],scroll:rect('.loadout-scroll'),card:rect('.loadout-entry'),art:rect('.loadout-art .facility-image'),nameSize:parseFloat(getComputedStyle(document.querySelector('.loadout-name')).fontSize),mapHeight:map.clientHeight,mapContent:map.scrollHeight,nestedScroll:cards.scrollHeight>cards.clientHeight+1,body:document.body.scrollWidth};
                }''')
                report['layouts'].append(layout)
                check(f'full-size cards and a single page scroll {width}x{height}', layout['card']['w'] >= 250 and layout['card']['h'] >= 250 and layout['art']['w'] >= 96 and layout['nameSize'] >= 17 and layout['mapContent'] > layout['mapHeight'] and not layout['nestedScroll'] and layout['body'] <= width, layout)
                check(f'team does not crowd catalogue {width}x{height}', not page.locator('.loadout-team').is_visible())
                page.screenshot(path=str(OUT / f'catalogue-{width}x{height}.png'))
                page.locator('.loadout-entry').first.evaluate('(n)=>n.scrollIntoView({block:"start"})')
                page.screenshot(path=str(OUT / f'cards-{width}x{height}.png'))
                page.locator('[data-loadout="next"]').scroll_into_view_if_needed()
                paging = page.locator('[data-loadout="next"]').bounding_box()
                check(f'pagination is reachable below the full catalogue {width}x{height}', paging and paging['y'] >= 0 and paging['y']+paging['height'] <= height+1)
                page.locator('[data-action="deck-start"]').scroll_into_view_if_needed()
                start = page.locator('[data-action="deck-start"]').bounding_box()
                check(f'departure remains reachable {width}x{height}', start and start['y'] >= 0 and start['y']+start['height'] <= height+1)
                page.locator('[data-loadout-view="team"]').click()
                page.locator('.campaign-map').evaluate('(n)=>n.scrollTop=0')
                check(f'team has a separate full-width view {width}x{height}', page.locator('.loadout-team').is_visible() and not page.locator('.loadout-library').is_visible() and page.locator('.loadout-slot').count() == 8)
                slot = page.locator('.loadout-slot').first.bounding_box()
                check(f'team positions are not compressed {width}x{height}', slot and slot['width'] >= 250 and slot['height'] >= 154)
                page.screenshot(path=str(OUT / f'team-{width}x{height}.png'))

            page.set_viewport_size({'width': 390, 'height': 844})
            page.locator('[data-loadout-view="library"]').click()
            page.locator('.loadout-entry').nth(12).evaluate('(n)=>n.scrollIntoView({block:"start"})')
            position = page.locator('.campaign-map').evaluate('(n)=>n.scrollTop')
            # Click the visible sticky tabs without the driver's automatic scroll.
            for view in ['team', 'library']:
                tab = page.locator(f'[data-loadout-view="{view}"]').bounding_box()
                page.mouse.click(tab['x']+tab['width']/2, tab['y']+tab['height']/2)
            check('returning to catalogue remembers the browsing position', abs(page.locator('.campaign-map').evaluate('(n)=>n.scrollTop')-position) < 2)
            tab = page.locator('[data-loadout-view="library"]').bounding_box()
            page.mouse.click(tab['x']+tab['width']/2, tab['y']+tab['height']/2)
            check('active catalogue tab does not reset the browsing position', abs(page.locator('.campaign-map').evaluate('(n)=>n.scrollTop')-position) < 2)
            original = page.evaluate('[...__defense.campaign.loadout.state.deck]')
            candidate = page.locator('.loadout .deck-card[aria-pressed="false"]').first
            selected = candidate.get_attribute('data-card')
            candidate.click()
            replacement = page.evaluate('({view:__defense.campaign.loadout.host.dataset.view,pending:__defense.campaign.loadout.state.pending,deck:__defense.campaign.loadout.state.deck})')
            check('full party moves to visible replacement slots', page.locator('.loadout-team').is_visible() and replacement['pending'] == selected, {'selected':selected, **replacement})
            page.locator('[data-slot-focus="slot-7"]').click()
            deck = page.evaluate('[...__defense.campaign.loadout.state.deck]')
            check('mobile replacement preserves seven other positions', deck[:7] == original[:7] and deck[7] == selected)
            page.locator('[data-slot-focus="slot-1"]').click()
            check('editing a slot returns to the catalogue with a visible cancel action', page.locator('.loadout-library').is_visible() and page.evaluate('__defense.campaign.loadout.state.slot') == 1 and '2' in page.locator('[data-loadout="edit-hint"]').inner_text() and page.locator('[data-loadout="cancel"]').is_visible())
            page.keyboard.press('Escape')
            page.locator('.loadout .deck-card[aria-pressed="false"]').first.click()
            page.locator('[data-loadout="cancel"]').click()
            page.locator('[data-loadout-view="library"]').click()
            check('cancel clears both pending state and card highlight', page.locator('.deck-card.pending').count() == 0 and page.evaluate('__defense.campaign.loadout.state.pending') is None)

            page.locator('.loadout-filter-menu summary').click()
            page.locator('[data-filter="family"]').select_option('骑士')
            page.locator('[data-filter="element"]').select_option('0')
            check('filters still select exact class and element', page.evaluate('''() => {
              const l=__defense.campaign.loadout;return l.ids.length>0&&l.ids.every(id=>l.units.get(id)?.classId===3&&l.units.get(id)?.elementId===0)
            }'''))
            page.screenshot(path=str(OUT / 'filters-mobile.png'))
            page.keyboard.press('Escape')
            check('Escape closes filters and restores keyboard focus', not page.locator('.loadout-filter-menu').evaluate('(n)=>n.open') and page.locator('.loadout-filter-menu summary').evaluate('(n)=>n===document.activeElement'))
            page.get_by_role('button', name='重置筛选').click()
            first = page.locator('.deck-card').first.get_attribute('data-card')
            page.locator('[data-loadout="next"]').click()
            check('pagination changes the visible cards', first != page.locator('.deck-card').first.get_attribute('data-card'))
            first_card = page.locator('.loadout-entry').first.bounding_box()
            navigation = page.locator('.loadout-navigation').bounding_box()
            check('pagination brings the first card below the sticky navigation', first_card['y'] >= navigation['y']+navigation['height'] and first_card['y']+first_card['height'] < 844)
            page.locator('[data-loadout="previous"]').click()
            check('pagination returns without changing the party', page.evaluate('[...__defense.campaign.loadout.state.deck]') == deck)
            page.get_by_role('searchbox', name='搜索布阵卡牌').fill('不存在的伙伴123')
            check('empty search retains filters and departure', page.locator('.loadout-empty').is_visible() and page.locator('[data-action="deck-start"]').is_enabled())
            page.get_by_role('button', name='重置筛选').click()

            page.set_viewport_size({'width':568,'height':320})
            page.locator('.loadout-filter-menu summary').click()
            page.locator('[data-filter="family"]').select_option('骑士')
            page.get_by_role('button', name='清除筛选', exact=True).click()
            check('small landscape can clear all filters', page.evaluate('__defense.campaign.loadout.ids.length') == 690)
            page.get_by_role('button', name='查看伙伴', exact=True).click()

            for width, height in [(390, 844), (568, 320), (1024, 768)]:
                page.set_viewport_size({'width': width, 'height': height})
                page.evaluate('''() => {document.documentElement.style.setProperty('--ui-scale','1.16'); const l=__defense.campaign.loadout;l.open(l.level,l.state.deck,{wave:8})}''')
                for action in ['deck-start', 'endless-resume']:
                    page.locator(f'[data-action="{action}"]').scroll_into_view_if_needed()
                    r = page.locator(f'[data-action="{action}"]').bounding_box()
                    check(f'large text and checkpoint action {action} {width}x{height}', r and r['x'] >= 0 and r['x']+r['width'] <= width+1 and r['y'] >= 0 and r['y']+r['height'] <= height+1)
            check('no script errors or missing assets', not report['errors'] and not report['missing'], {'errors':report['errors'], 'missing':report['missing']})
            browser.close()
    finally:
        (OUT / 'report.json').write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8')


if __name__ == '__main__':
    main()
