"""Fill exact native card artwork for both forms, then repair catalogue paths."""
import concurrent.futures
import json
import re
from pathlib import Path
import fetch_images

ROOT = Path(__file__).resolve().parents[1]
SITE = ROOT / 'site'
CATALOGUE = SITE / 'game/etowaria-defense/data/units.json'


def main():
    catalogue = json.loads(CATALOGUE.read_text(encoding='utf-8'))
    fetch_images.OUT_ROOT = SITE / 'asset/img/rl'
    forms = {form['cardId']: form for unit in catalogue['units'] for form in unit['forms'].values() if form}
    jobs = []
    for card_id in sorted(forms):
        rel = f'charauiresource/characard/characard_{card_id}'
        jobs.append(dict(id=card_id, file=f'card/{card_id}.webp', rel=rel,
                         url=fetch_images.s1_url(rel), crop_w=512))
    failed = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:
        futures = {pool.submit(fetch_images.download_job, job): job['id'] for job in jobs}
        for done, future in enumerate(concurrent.futures.as_completed(futures), 1):
            try:
                future.result()
            except Exception as error:
                failed.append((futures[future], str(error)))
            if done % 50 == 0 or done == len(jobs):
                print(f'{done}/{len(jobs)} artworks checked; {len(failed)} failures', flush=True)
    if failed:
        raise RuntimeError(f'Artwork fetch incomplete: {failed}')
    profiles = json.loads((SITE / 'asset/rl/cards-rl.json').read_text(encoding='utf-8'))['cards']
    by_card = {card['id']: card['profileZh'] for card in profiles if card.get('profileZh')}
    by_character = {card.get('characterZh'): card['profileZh'] for card in profiles if card.get('profileZh')}
    for unit in catalogue['units']:
        for form in unit['forms'].values():
            if form:
                form['card'] = f'asset/img/rl/card/{form["cardId"]}.webp'
        unit['card'] = f'asset/img/rl/card/{unit["cardId"]}.webp'
        profile = by_card.get(unit['forms']['base']['cardId']) or by_character.get(unit.get('characterName'))
        if profile:
            unit['profileBrief'] = ''.join(re.findall(r'[^。！？]+[。！？]?', re.sub(r'\s+', ' ', profile).strip())[:2])[:180]
    CATALOGUE.write_text(json.dumps(catalogue, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print(f'All {len(forms)} exact card forms have local artwork.', flush=True)


if __name__ == '__main__':
    main()
