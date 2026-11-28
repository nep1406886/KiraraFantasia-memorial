import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const root = new URL('../', import.meta.url);
const site = new URL('site/', root);
const games = ['astra', 'etowaria-defense'];
const read = url => readFileSync(url, 'utf8');

function files(directory) {
    return readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
        const url = new URL(entry.name + (entry.isDirectory() ? '/' : ''), directory);
        return entry.isDirectory() ? files(url) : [url];
    });
}

const modules = [...files(new URL('core/', site)), ...files(new URL('game/', site))]
    .filter(file => file.pathname.endsWith('.js'));

function localTarget(reference, base) {
    const url = new URL(reference, base);
    url.search = ''; url.hash = '';
    assert.ok(existsSync(url), `${fileURLToPath(base)} -> ${reference}`);
    if (statSync(url).isDirectory()) assert.ok(existsSync(new URL('index.html', url.href.replace(/\/?$/, '/'))));
    return url;
}

test('game contains exactly the two retained projects', () => {
    assert.deepEqual(readdirSync(new URL('game/', site)).sort(), games);
    assert.equal(existsSync(new URL('etowaria-defense/', site)), false);
});

test('all literal module imports resolve without crossing game ownership boundaries', () => {
    for (const file of modules) {
        const source = read(file);
        const owner = /\/game\/([^/]+)\//.exec(file.pathname)?.[1];
        for (const [, , specifier] of source.matchAll(/(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s*)(['"])(\.[^'"]+)\1/g)) {
            const target = localTarget(specifier, file);
            const dependency = /\/game\/([^/]+)\//.exec(target.pathname)?.[1];
            assert.ok(!dependency || owner === dependency, `${file.pathname} depends on game ${dependency}`);
        }
    }
});

test('game page links, import maps and CSS assets resolve after moving a directory deeper', () => {
    for (const game of games) {
        const directory = new URL(`game/${game}/`, site);
        for (const file of files(directory).filter(file => /\.(html|css)$/.test(file.pathname))) {
            const source = read(file);
            for (const match of source.matchAll(/(?:href|src)=["']([^"']+)["']|url\(\s*["']?([^\s"')]+)["']?\s*\)/g)) {
                const reference = match[1] || match[2];
                if (!/^(?:[a-z]+:|\/\/|#)/i.test(reference)) localTarget(reference, file);
            }
            for (const [, json] of source.matchAll(/<script type="importmap">([^<]+)<\/script>/g)) {
                for (const reference of Object.values(JSON.parse(json).imports)) localTarget(reference, file);
            }
        }
    }
});

test('the homepage links to both games and no removed game', () => {
    const homepage = read(new URL('index.html', root));
    const links = [...homepage.matchAll(/href="(site\/game\/[^"?]+)"/g)].map(match => match[1]);
    assert.deepEqual([...new Set(links.map(link => link.split('/')[2]))].sort(), games);
    for (const link of links) localTarget(link, new URL('index.html', root));
});

test('defense native room files and textures remain relative to the site root', () => {
    const rooms = JSON.parse(read(new URL('game/etowaria-defense/data/room-assets.json', site)));
    function visit(value) {
        if (typeof value === 'string' && /^(?:asset|game)\//.test(value)) localTarget(value, site);
        else if (value && typeof value === 'object') Object.values(value).forEach(visit);
    }
    visit(rooms);
});

test('shared asset resolution preserves a GitHub Pages project prefix', async () => {
    globalThis.window = { location: { protocol: 'https:' } };
    // Evaluate the actual assetUrl implementation using a prefixed module URL.
    const source = read(new URL('core/loader.js', site));
    const body = /export function assetUrl\(path\) \{([\s\S]*?)\n\}/.exec(source)[1];
    const resolveAsset = new Function('path', body.replaceAll('import.meta.url', '"https://example.test/memorial/site/core/loader.js"'));
    assert.equal(resolveAsset('game/etowaria-defense/assets/native/desk_1001.glb.gz'),
        'https://example.test/memorial/site/game/etowaria-defense/assets/native/desk_1001.glb.gz');
    assert.equal(resolveAsset('asset/rl/anim/anchors.glb.gz'),
        'https://example.test/memorial/site/asset/rl/anim/anchors.glb.gz');
    const assets = await import('../site/game/etowaria-defense/app/assets.js');
    const loader = await import('../site/core/loader.js');
    assert.equal(assets.siteUrl, loader.assetUrl);
});
