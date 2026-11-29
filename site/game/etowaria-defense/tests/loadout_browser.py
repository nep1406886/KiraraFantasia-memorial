"""Verify dense, simultaneous party editing and catalogue browsing."""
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
        # Avoid driver scrolling of an already-visible sticky control.
        assert usable(locator), locator
        rect = locator.bounding_box()
        locator.page.mouse.click(rect['x']+rect['width']/2, rect['y']+rect['height']/2)

    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch(channel='msedge', args=['--enable-unsafe-swiftshader'])
            page = browser.new_page(viewport={'width':1440,'height':900})
            page.on('pageerror', lambda error: report['errors'].append(str(error)))
            page.on('response', lambda response: report['missing'].append(response.url) if response.status >= 400 else None)
            page.goto(URL)
            page.locator('#start-endless:enabled').click(timeout=60000)
            page.locator('.deck-card').first.wait_for()
            check('36 cards per page retain the full roster', page.locator('.deck-card').count()==36 and page.locator('[data-loadout="page-select"] option').count()==20)
            check('party and catalogue share one screen with no lineup dialog', page.locator('.loadout-team').is_visible() and page.locator('.loadout-library').is_visible() and page.locator('.loadout-team-dialog').count()==0)
            for width,height in [(1684,930),(1440,900),(1280,720),(1024,768),(820,1180),(768,1024),(390,844),(360,640),(320,568),(844,390),(568,320),(1024,400)]:
                page.set_viewport_size({'width':width,'height':height})
                page.locator('.loadout-library').evaluate('(n)=>n.scrollTop=0')
                page.wait_for_timeout(80)
                page.screenshot(path=str(OUT/f'overview-{width}x{height}.png'))
                party_top=page.locator('.loadout-team').bounding_box()
                check(f'first card is usable on entry {width}x{height}',usable(page.locator('.deck-card').first))
                page.locator('.loadout-entry').first.evaluate('(n)=>n.scrollIntoView({block:"start"})')
                layout = page.evaluate("""() => {
                    const map=document.querySelector('.loadout-library'), grid=document.querySelector('.loadout-grid');
                    const c=document.querySelector('.loadout-entry').getBoundingClientRect(), team=document.querySelector('.loadout-team').getBoundingClientRect();
                    const footer=document.querySelector('.loadout-departure').getBoundingClientRect();
                    const cards=[...grid.children].map(n=>n.getBoundingClientRect());
                    return {width:c.width,height:c.height,art:document.querySelector('.loadout-art .facility-image').getBoundingClientRect().width,
                        font:parseFloat(getComputedStyle(document.querySelector('.loadout-name')).fontSize),
                        columns:getComputedStyle(grid).gridTemplateColumns.split(' ').length,
                        visible:cards.filter(r=>r.y>=team.bottom&&r.bottom<=footer.y).length,
                        overflow:document.body.scrollWidth>innerWidth||map.scrollWidth>map.clientWidth+1,
                        teamHeight:team.height,cardTop:c.y,footerTop:footer.y};
                }""")
                report['layouts'].append({'viewport':[width,height],**layout})
                check(f'dense readable cards {width}x{height}', layout['columns']>=2 and layout['width']>=136 and layout['height']<=120 and layout['art']>=40 and layout['font']>=14 and not layout['overflow'],layout)
                check(f'cost and selection labels never overlap {width}x{height}',page.locator('.deck-card').evaluate_all('''cards=>cards.every(n=>n.querySelector('.loadout-cost').getBoundingClientRect().right+2<=n.querySelector('.loadout-add').getBoundingClientRect().left)'''))
                if width==1440:
                    check('wide catalogue displays six columns and at least twenty-four whole cards',layout['columns']>=6 and layout['visible']>=24,layout)
                check(f'party stays in the same top row while browsing {width}x{height}',page.locator('.loadout-team').bounding_box()==party_top and layout['cardTop']>=party_top['y']+party_top['height'])
                check(f'all eight party positions stay usable beside browsing {width}x{height}', all(usable(page.locator(f'[data-slot-focus="slot-{i}"]')) for i in range(8)))
                removers=page.locator('.loadout-slot-remove')
                check(f'each portrait has a reachable removal target {width}x{height}',removers.count()==8 and all(usable(removers.nth(i)) for i in range(8)) and removers.evaluate_all('buttons=>buttons.every(n=>{const r=n.getBoundingClientRect();return r.width>=24&&r.height>=24&&!n.closest(".loadout-slot")})'))
                check(f'departure stays usable {width}x{height}',usable(page.locator('[data-action="deck-start"]')))
                page.screenshot(path=str(OUT/f'catalogue-{width}x{height}.png'))
                page.locator('.loadout-inspect').last.scroll_into_view_if_needed()
                check(f'last card tools clear fixed elements {width}x{height}',usable(page.locator('.loadout-inspect').last))
                check(f'party remains reachable at the end of a page {width}x{height}', all(usable(page.locator(f'[data-slot-focus="slot-{i}"]')) for i in range(8)))
                check(f'scroll never moves the party or outer page {width}x{height}',page.locator('.loadout-team').bounding_box()==party_top and page.locator('.campaign-map').evaluate('(n)=>n.scrollTop')==0)
                original=page.evaluate(DECK)
                candidate=page.locator('.deck-card[aria-pressed="false"]').first
                selected=candidate.get_attribute('data-card')
                candidate=page.locator(f'.deck-card[data-card="{selected}"]')
                candidate.scroll_into_view_if_needed()
                candidate.click()
                position=page.locator('.loadout-library').evaluate('(n)=>n.scrollTop')
                check(f'choosing a candidate leaves both surfaces visible {width}x{height}',page.locator('dialog:modal').count()==0 and page.evaluate(DECK)==original and page.evaluate('__defense.campaign.loadout.state.pending')==selected)
                click_visible(page.locator('[data-slot-focus="slot-7"]'))
                changed=page.evaluate(DECK)
                check(f'inline replacement preserves seven positions and browsing {width}x{height}',changed[:7]==original[:7] and changed[7]==selected and abs(page.locator('.loadout-library').evaluate('(n)=>n.scrollTop')-position)<2 and candidate.evaluate('(n)=>n===document.activeElement'))
                click_visible(page.locator('[data-loadout="undo"]'))
                check(f'undo restores persisted party {width}x{height}',page.evaluate(DECK)==original and page.evaluate('__defense.campaign.save.deck')==original)
                click_visible(page.locator('[data-slot-focus="slot-1"]'))
                click_visible(page.locator('[data-loadout="move-next"]'))
                swapped=original.copy();swapped[1],swapped[2]=swapped[2],swapped[1]
                check(f'reorder stays inline {width}x{height}',page.evaluate(DECK)==swapped and page.evaluate('__defense.campaign.loadout.state.slot')==2)
                click_visible(page.locator('[data-loadout="undo"]'))
                page.locator('[data-page-step="1"]').first.click()
                check(f'paging controls remain usable {width}x{height}',page.evaluate('__defense.campaign.loadout.page')==1 and usable(page.locator('[data-loadout="page-select"]')))
                page.locator('[data-page-step="-1"]').first.click()

            for width,height in [(1440,900),(390,844)]:
                page.set_viewport_size({'width':width,'height':height})
                page.locator('.loadout-library').evaluate('(n)=>n.scrollTop=0')
                top=page.locator('.loadout-team').bounding_box()
                library=page.locator('.loadout-library').bounding_box()
                page.mouse.move(library['x']+library['width']/2,library['y']+library['height']/2)
                page.mouse.wheel(0,650);page.wait_for_timeout(150)
                check(f'wheel scrolls only the catalogue {width}x{height}',page.locator('.loadout-library').evaluate('(n)=>n.scrollTop')>0 and page.locator('.loadout-team').bounding_box()==top and page.locator('.campaign-map').evaluate('(n)=>n.scrollTop')==0)

            page.set_viewport_size({'width':390,'height':844})
            original=page.evaluate(DECK)
            page.locator('.deck-card[aria-pressed="true"]').first.click()
            check('enrolled card selects its position without removing it',page.evaluate(DECK)==original and page.evaluate('__defense.campaign.loadout.state.slot')==0 and page.locator('dialog:modal').count()==0)
            page.keyboard.press('Escape')
            position=page.locator('.loadout-library').evaluate('(n)=>n.scrollTop')
            click_visible(page.locator('.loadout-slot-remove').nth(1))
            check('one click removes only the named companion without selecting a replacement',page.evaluate(DECK)==original[:1]+original[2:] and page.evaluate('__defense.campaign.loadout.state.slot') is None and page.evaluate('__defense.campaign.loadout.state.pending') is None and page.locator('dialog:modal').count()==0)
            check('removal updates the saved party and catalogue without scrolling',page.evaluate('__defense.campaign.save.deck')==original[:1]+original[2:] and page.locator(f'.deck-card[data-card="{original[1]}"]').get_attribute('aria-pressed')=='false' and abs(page.locator('.loadout-library').evaluate('(n)=>n.scrollTop')-position)<2)
            check('removal returns focus to selection and leaves empty slots without a cross',page.locator('[data-slot-focus="slot-1"]').evaluate('(n)=>n===document.activeElement') and page.locator('.loadout-slot-remove').count()==7 and page.locator('.loadout-slot-wrap').last.locator('.loadout-slot-remove').count()==0)
            click_visible(page.locator('[data-loadout="undo"]'))
            check('undo restores the exact party and selected catalogue card',page.evaluate(DECK)==original and page.evaluate('__defense.campaign.save.deck')==original and page.locator(f'.deck-card[data-card="{original[1]}"]').get_attribute('aria-pressed')=='true')
            page.locator('.deck-card[aria-pressed="false"]').first.click()
            click_visible(page.locator('.loadout-slot-remove').last)
            check('cross during replacement cancels the candidate and removes only its own card',page.evaluate(DECK)==original[:7] and page.evaluate('__defense.campaign.loadout.state.pending') is None and page.locator('[data-action="deck-start"]').is_enabled())
            click_visible(page.locator('[data-loadout="undo"]'))
            page.locator('.loadout-slot-remove').nth(1).focus();page.keyboard.press('Enter');page.keyboard.press('Enter')
            check('a second Enter after keyboard removal does not remove the next companion',page.evaluate(DECK)==original[:1]+original[2:] and page.evaluate('__defense.campaign.loadout.state.slot')==1)
            click_visible(page.locator('[data-loadout="undo"]'))
            for _ in original:
                click_visible(page.locator('.loadout-slot-remove').last)
            check('empty party cannot depart and all empty slots remain available',page.evaluate(DECK)==[] and page.locator('[data-action="deck-start"]').is_disabled() and page.locator('.loadout-slot-remove').count()==0 and all(usable(page.locator(f'[data-slot-focus="slot-{i}"]')) for i in range(8)))
            page.locator(f'.deck-card[data-card="{original[0]}"]').click()
            check('a new companion can be added after clearing the party',page.evaluate(DECK)==[original[0]] and page.locator('[data-action="deck-start"]').is_enabled())
            for _ in range(len(original)+1):
                click_visible(page.locator('[data-loadout="undo"]'))
            check('all individual removals can be undone in order',page.evaluate(DECK)==original)
            click_visible(page.locator('[data-slot-focus="slot-1"]'))
            page.locator('.deck-card[aria-pressed="false"]').first.click()
            changed=page.evaluate(DECK)
            check('slot-first replacement keeps all other positions',changed[0]==original[0] and changed[2:]==original[2:] and changed[1]!=original[1])
            click_visible(page.locator('[data-loadout="undo"]'))
            click_visible(page.locator('[data-slot-focus="slot-1"]'))
            page.locator('.deck-card[data-card="U02"]').click()
            swapped=original.copy();swapped[1],swapped[2]=swapped[2],swapped[1]
            check('selecting an enrolled card swaps selected slots',page.evaluate(DECK)==swapped)
            click_visible(page.locator('[data-loadout="undo"]'))
            candidate=page.locator('.deck-card[aria-pressed="false"]').first
            candidate.focus();page.keyboard.press('Enter')
            check('keyboard candidate selection focuses the inline party',page.locator('[data-slot-focus="slot-0"]').evaluate('(n)=>n===document.activeElement'))
            page.keyboard.press('Escape')
            check('Escape clears pending candidate without saving',page.evaluate(DECK)==original and page.evaluate('__defense.campaign.loadout.state.pending') is None)

            page.locator('[data-family="骑士"]').click()
            check('quick class chip and filter agree',page.locator('[data-filter="family"]').input_value()=='骑士' and page.evaluate('__defense.campaign.loadout.ids.every(id=>__defense.campaign.loadout.units.get(id)?.classId===3)'))
            page.locator('.loadout-filter-menu summary').click()
            page.locator('[data-filter="element"]').select_option('0')
            check('combined filters stay exact',page.evaluate('__defense.campaign.loadout.ids.length>0 && __defense.campaign.loadout.ids.every(id=>__defense.campaign.loadout.units.get(id)?.elementId===0)'))
            page.keyboard.press('Escape')
            check('filter Escape restores focus',page.locator('.loadout-filter-menu summary').evaluate('(n)=>n===document.activeElement'))
            page.locator('[data-loadout="reset"]').click()
            page.locator('[data-loadout="page-select"]').select_option('19')
            check('direct page jump reaches final cards',page.locator('.deck-card').count()==6 and page.locator('[data-page-step="1"]').first.is_disabled())
            page.locator('[data-loadout="page-select"]').select_option('0')
            page.get_by_role('searchbox',name='搜索布阵卡牌').fill('不存在的伙伴123')
            check('empty search retains party and departure',page.locator('.loadout-empty').is_visible() and page.locator('[data-action="deck-start"]').is_enabled() and page.evaluate(DECK)==original)
            page.locator('[data-loadout="reset"]').click()
            page.locator('.loadout-inspect').first.click()
            check('card information remains available',page.locator('.card-form-dialog').is_visible())
            page.locator('.card-form-dialog button').last.click()
            page.locator('.loadout-star').nth(1).click()
            page.locator('.loadout-favorites').click()
            check('favorites filter without changing party',page.locator('.deck-card').count()==1 and page.evaluate(DECK)==original)
            page.locator('[data-loadout="presets"]').click()
            page.get_by_role('button',name='保存当前队伍到预设1',exact=True).click()
            page.reload()
            page.locator('#start-endless:enabled').click(timeout=60000);page.locator('.deck-card').first.wait_for()
            check('favorites presets and party survive reload',page.evaluate('__defense.campaign.loadout.favorites.size')==1 and page.evaluate('__defense.campaign.loadout.presets[0]')==original and page.evaluate(DECK)==original)
            for width,height in [(320,568),(390,844),(568,320),(1024,768)]:
                page.set_viewport_size({'width':width,'height':height})
                page.evaluate("""() => {document.documentElement.style.setProperty('--ui-scale','1.16'); const l=__defense.campaign.loadout;l.open(l.level,l.state.deck,{wave:8})}""")
                page.wait_for_timeout(80)
                for action in ['deck-start','endless-resume']:
                    check(f'checkpoint controls fit enlarged text {action} {width}x{height}',usable(page.locator(f'[data-action="{action}"]')))
            page.set_viewport_size({'width':1440,'height':900})
            page.evaluate("""() => {document.documentElement.style.removeProperty('--ui-scale');const l=__defense.campaign.loadout;l.open(l.level,l.state.deck,null)}""")
            page.locator('[data-action="deck-start"]').click()
            page.wait_for_function('() => __defense.campaign.view?.battle?.phase === "setup"')
            check('chosen party reaches actual battle setup',page.evaluate('[...__defense.campaign.view.battle.deck]')==original)
            touch=browser.new_page(viewport={'width':390,'height':844},has_touch=True,is_mobile=True,device_scale_factor=2)
            touch.on('pageerror',lambda error: report['errors'].append(str(error)))
            touch.goto(URL);touch.locator('#start-endless:enabled').tap(timeout=60000);touch.locator('.deck-card').first.wait_for()
            touch_original=touch.evaluate(DECK)
            touch.locator('[data-slot-focus="slot-0"]').tap()
            touch.locator('.loadout-slot-remove').nth(1).tap()
            check('touch cross removes its own companion even with another slot selected',touch.evaluate(DECK)==touch_original[:1]+touch_original[2:] and touch.evaluate('__defense.campaign.loadout.state.slot') is None and touch.locator('dialog:modal').count()==0)
            touch.locator('[data-loadout="undo"]').tap()
            check('touch undo restores the party in one tap',touch.evaluate(DECK)==touch_original)
            touch.screenshot(path=str(OUT/'touch-removal.png'))
            touch.close()
            check('no script errors or failed assets',not report['errors'] and not report['missing'],{'errors':report['errors'],'missing':report['missing']})
            browser.close()
    finally:
        (OUT/'report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')


if __name__ == '__main__':
    main()
