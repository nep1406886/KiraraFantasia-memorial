"""Exercise lineup changes through real controls at desktop and touch sizes."""
import json
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[4]
OUT = ROOT / '.codex-tmp/defense-loadout'
URL = os.environ.get('DEFENSE_TEST_URL', 'http://127.0.0.1:8781/site/game/etowaria-defense/?review=1')
DECK = 'window.__defense.campaign.loadout.state.deck'


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    report = {'checks': [], 'errors': [], 'missing': [], 'layouts': []}

    def check(name, condition, detail=None):
        report['checks'].append({'name': name, 'ok': bool(condition), 'detail': detail})
        print(('PASS ' if condition else 'FAIL ') + name, flush=True)
        assert condition, (name, detail)

    def usable(locator):
        return locator.evaluate("""n => {
            const r=n.getBoundingClientRect(), x=r.x+r.width/2, y=r.y+r.height/2;
            return r.x>=-1 && r.right<=innerWidth+1 && r.y>=-1 && r.bottom<=innerHeight+1
                && n.contains(document.elementFromPoint(x,y));
        }""")

    def click_visible(locator):
        # Playwright's scroll-into-view changes ancestor scroll even for sticky controls.
        assert usable(locator)
        rect = locator.bounding_box()
        locator.page.mouse.click(rect['x']+rect['width']/2, rect['y']+rect['height']/2)

    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch(channel='msedge', args=['--enable-unsafe-swiftshader'])
            page = browser.new_page(viewport={'width': 1440, 'height': 900})
            page.on('pageerror', lambda error: report['errors'].append(str(error)))
            page.on('response', lambda response: report['missing'].append(response.url) if response.status >= 400 else None)
            page.goto(URL)
            page.locator('#start-endless:enabled').click(timeout=60000)
            page.locator('.loadout .deck-card').first.wait_for()
            check('short pages keep full catalogue available', page.locator('.loadout .deck-card').count() == 12 and page.locator('[data-loadout="page-select"] option').count() == 58)
            for width, height in [(1440, 900), (1280, 720), (1024, 768), (820, 1180), (768, 1024), (390, 844), (360, 640), (320, 568), (844, 390), (568, 320)]:
                page.set_viewport_size({'width': width, 'height': height})
                page.locator('.campaign-map').evaluate('(n)=>n.scrollTop=0')
                page.wait_for_timeout(80)
                layout = page.evaluate("""() => {
                    const map=document.querySelector('.campaign-map'), cards=document.querySelector('.loadout-scroll');
                    const c=document.querySelector('.loadout-entry').getBoundingClientRect();
                    return {width:c.width,height:c.height,art:document.querySelector('.loadout-art .facility-image').getBoundingClientRect().width,
                        font:parseFloat(getComputedStyle(document.querySelector('.loadout-name')).fontSize),
                        overflow:document.body.scrollWidth>innerWidth || map.scrollWidth>map.clientWidth+1,
                        nested:cards.scrollHeight>cards.clientHeight+1};
                }""")
                report['layouts'].append({'viewport':[width,height], **layout})
                check(f'cards remain readable with one page scroll {width}x{height}', layout['width'] >= 250 and layout['height'] >= 250 and layout['art'] >= 96 and layout['font'] >= 17 and not layout['overflow'] and not layout['nested'], layout)
                page.locator('.loadout-entry').first.evaluate('(n)=>n.scrollIntoView({block:"start"})')
                page.screenshot(path=str(OUT / f'catalogue-{width}x{height}.png'))
                check(f'lineup and start are usable while browsing {width}x{height}', usable(page.locator('[data-loadout="manage"]')) and usable(page.locator('[data-action="deck-start"]')))
                page.locator('.loadout-inspect').last.scroll_into_view_if_needed()
                check(f'last card action is not hidden by departure {width}x{height}', usable(page.locator('.loadout-inspect').last))
                position = page.locator('.campaign-map').evaluate('(n)=>n.scrollTop')
                click_visible(page.locator('[data-loadout="manage"]'))
                check(f'editing is a focus-contained modal {width}x{height}', page.locator('.loadout-team-dialog').evaluate('(n)=>n.matches(":modal")') and page.locator('.loadout-slot').count() == 8)
                slot = page.locator('.loadout-slot').first.bounding_box()
                check(f'lineup rows retain readable size {width}x{height}', slot['width'] >= 250 and slot['height'] >= 150)
                page.screenshot(path=str(OUT / f'team-{width}x{height}.png'))
                page.locator('[data-slot-focus="remove-7"]').scroll_into_view_if_needed()
                check(f'last lineup actions remain reachable {width}x{height}', usable(page.locator('[data-slot-focus="remove-7"]')))
                page.keyboard.press('Escape')
                check(f'closing lineup preserves browse position and focus {width}x{height}', abs(page.locator('.campaign-map').evaluate('(n)=>n.scrollTop')-position)<2 and page.locator('[data-loadout="manage"]').evaluate('(n)=>n===document.activeElement'))
                page.locator('[data-page-step="1"]').first.click()
                check(f'top paging returns to visible controls {width}x{height}', page.evaluate('__defense.campaign.loadout.page') == 1 and usable(page.locator('[data-loadout="page-select"]')))
                page.locator('[data-page-step="-1"]').first.click()

            page.set_viewport_size({'width':390,'height':844})
            original = page.evaluate(DECK)
            # A selected card is safe to inspect; removal always has its own control.
            page.locator('.deck-card[aria-pressed="true"]').first.click()
            check('clicking an enrolled card never removes it', page.evaluate(DECK)==original and page.locator('.loadout-team-dialog').is_visible())
            page.keyboard.press('Escape')
            candidate = page.locator('.deck-card[aria-pressed="false"]').first
            selected = candidate.get_attribute('data-card')
            candidate = page.locator(f'.deck-card[data-card="{selected}"]')
            candidate.scroll_into_view_if_needed()
            position = page.locator('.campaign-map').evaluate('(n)=>n.scrollTop')
            candidate.click()
            check('full party shows the incoming card and replacement slots', page.locator('[data-loadout="candidate"]').is_visible() and page.evaluate('__defense.campaign.loadout.state.pending')==selected and page.evaluate(DECK)==original)
            page.locator('[data-slot-focus="slot-7"]').click()
            deck = page.evaluate(DECK)
            check('two-click replacement preserves other positions and closes the panel', deck[:7]==original[:7] and deck[7]==selected and not page.locator('.loadout-team-dialog').is_visible())
            check('replacement preserves catalogue location and keyboard focus', abs(page.locator('.campaign-map').evaluate('(n)=>n.scrollTop')-position)<2 and candidate.evaluate('(n)=>n===document.activeElement'))
            page.locator('[data-loadout="undo"]').click()
            check('replacement undo restores exact order and saved deck', page.evaluate(DECK)==original and page.evaluate('__defense.campaign.save.deck')==original)

            page.locator('[data-loadout="manage"]').click()
            page.locator('[data-slot-focus="next-1"]').click()
            swapped = original.copy()
            swapped[1],swapped[2]=swapped[2],swapped[1]
            check('reorder changes only the two positions', page.evaluate(DECK)==swapped)
            page.locator('[data-loadout="team-undo"]').click()
            page.locator('[data-slot-focus="remove-7"]').click()
            check('explicit remove keeps seven cards', page.evaluate(DECK)==original[:7])
            page.locator('[data-loadout="team-undo"]').click()
            check('removal is reversible without leaving the panel', page.evaluate(DECK)==original)
            page.locator('[data-slot-focus="slot-1"]').click()
            check('slot-first editing returns to catalogue', not page.locator('.loadout-team-dialog').is_visible() and page.evaluate('__defense.campaign.loadout.state.slot')==1)
            page.locator('.deck-card[aria-pressed="false"]').first.click()
            deck = page.evaluate(DECK)
            check('slot-first replacement changes just that slot', deck[0]==original[0] and deck[2:]==original[2:] and deck[1]!=original[1])
            page.locator('[data-loadout="undo"]').click()
            page.locator('[data-loadout="manage"]').click()
            page.locator('[data-slot-focus="slot-1"]').click()
            page.locator('.deck-card[data-card="U02"]').click()
            check('choosing an enrolled card while editing swaps positions', page.evaluate(DECK)==swapped)
            page.locator('[data-loadout="undo"]').click()
            page.locator('.deck-card[aria-pressed="false"]').first.click()
            page.keyboard.press('Escape')
            check('Escape cancels a pending replacement without a save', page.evaluate(DECK)==original and page.evaluate('__defense.campaign.loadout.state.pending') is None and page.locator('.deck-card.pending').count()==0)

            page.locator('[data-loadout="find"]').click()
            page.locator('[data-family="骑士"]').click()
            check('quick class chip matches filter menu and catalogue', page.locator('[data-filter="family"]').input_value()=='骑士' and page.evaluate('__defense.campaign.loadout.ids.every(id=>__defense.campaign.loadout.units.get(id)?.classId===3)'))
            page.locator('.loadout-filter-menu summary').click()
            page.locator('[data-filter="element"]').select_option('0')
            check('combined class and element filters stay exact', page.evaluate('__defense.campaign.loadout.ids.length>0 && __defense.campaign.loadout.ids.every(id=>__defense.campaign.loadout.units.get(id)?.elementId===0)'))
            page.keyboard.press('Escape')
            check('filter Escape restores focus', page.locator('.loadout-filter-menu summary').evaluate('(n)=>n===document.activeElement'))
            page.locator('[data-loadout="reset"]').click()
            page.locator('[data-loadout="page-select"]').select_option('57')
            check('direct page jump reaches final cards', page.locator('.deck-card').count()==6 and page.locator('[data-page-step="1"]').first.is_disabled())
            page.locator('[data-loadout="page-select"]').select_option('0')
            page.locator('[data-loadout="find"]').click()
            page.get_by_role('searchbox',name='搜索布阵卡牌').fill('不存在的伙伴123')
            check('empty search never removes lineup or departure', page.locator('.loadout-empty').is_visible() and page.locator('[data-action="deck-start"]').is_enabled() and page.evaluate(DECK)==original)
            page.locator('[data-loadout="reset"]').click()

            # Native dialogs retain keyboard containment, and focus returns to the opener.
            page.locator('[data-loadout="manage"]').click()
            page.keyboard.press('Shift+Tab')
            check('keyboard focus remains in lineup dialog', page.evaluate('document.querySelector(".loadout-team-dialog").contains(document.activeElement)'))
            page.keyboard.press('Escape')
            page.locator('.loadout-inspect').first.click()
            check('card information is still accessible', page.locator('.card-form-dialog').is_visible())
            page.locator('.card-form-dialog button').last.click()
            page.locator('.loadout-star').nth(1).click()
            page.locator('.loadout-favorites').click()
            check('favorites reduce the catalogue without modifying lineup', page.locator('.deck-card').count()==1 and page.evaluate(DECK)==original)
            page.locator('[data-loadout="manage"]').click()
            page.locator('.loadout-presets summary').click()
            page.get_by_role('button',name='保存当前队伍到预设1',exact=True).click()
            page.keyboard.press('Escape')
            page.reload()
            page.locator('#start-endless:enabled').click(timeout=60000)
            page.locator('.loadout .deck-card').first.wait_for()
            check('favorites, saved preset and party persist after reload', page.evaluate('__defense.campaign.loadout.favorites.size')==1 and page.evaluate('__defense.campaign.loadout.presets[0]')==original and page.evaluate(DECK)==original)

            for width,height in [(320,568),(390,844),(568,320),(1024,768)]:
                page.set_viewport_size({'width':width,'height':height})
                page.evaluate("""() => {document.documentElement.style.setProperty('--ui-scale','1.16'); const l=__defense.campaign.loadout;l.open(l.level,l.state.deck,{wave:8})}""")
                page.wait_for_timeout(80)
                for action in ['deck-start','endless-resume']:
                    check(f'checkpoint departure fits with large text {action} {width}x{height}', usable(page.locator(f'[data-action="{action}"]')))
            page.set_viewport_size({'width':1440,'height':900})
            page.evaluate("""() => {document.documentElement.style.removeProperty('--ui-scale');const l=__defense.campaign.loadout;l.open(l.level,l.state.deck,null)}""")
            page.locator('[data-action="deck-start"]').click()
            page.wait_for_function('() => __defense.campaign.view?.battle?.phase === "setup"')
            check('chosen lineup enters actual battle setup', page.evaluate('[...__defense.campaign.view.battle.deck]')==original)
            check('no script errors or failed assets', not report['errors'] and not report['missing'], {'errors':report['errors'],'missing':report['missing']})
            browser.close()
    finally:
        (OUT / 'report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')


if __name__ == '__main__':
    main()
