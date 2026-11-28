"""Bake original Kirara Fantasia skeletal clips into standalone Canvas sprites."""
import base64, functools, json, threading, io, mimetypes
from PIL import Image
from urllib.parse import urlparse, unquote
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'site/game/astra/assets'
SPECS=[
    {'key':'kirara','id':320002,'cls':2,'player':True},
    {'key':'kanna','id':320501,'cls':3,'player':True},
    {'key':'raine','id':320601,'cls':0,'player':True},
    {'key':'sprout','id':10900},
    {'key':'runner','id':10000},
    {'key':'moth','id':10300},
    {'key':'guard','id':11600},
    {'key':'mage','id':10600},
    {'key':'warden','id':13600},
    {'key':'eclipse','id':8300},
]
class QuietHandler(SimpleHTTPRequestHandler):
    def do_GET(self):
        path=(ROOT/unquote(urlparse(self.path).path).lstrip('/')).resolve()
        if ROOT not in path.parents or not path.is_file(): self.send_error(404); return
        raw=path.read_bytes()
        self.send_response(200)
        self.send_header('Content-Type',mimetypes.guess_type(path)[0] or 'application/octet-stream')
        self.send_header('Content-Length',str(len(raw)))
        self.end_headers(); self.wfile.write(raw)
    def log_message(self,*args): pass

def main():
    OUT.mkdir(parents=True,exist_ok=True)
    server=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(QuietHandler,directory=str(ROOT)))
    threading.Thread(target=server.serve_forever,daemon=True).start()
    manifest={}
    with sync_playwright() as pw:
        browser=pw.chromium.launch(channel='msedge',headless=True,args=['--enable-unsafe-swiftshader'])
        page=browser.new_page(viewport={'width':1200,'height':900})
        page.on('pageerror',lambda e:print('PAGE ERROR',e,flush=True))
        page.goto(f'http://127.0.0.1:{server.server_address[1]}/tools/ds_sprite_export.html')
        page.wait_for_function('window.ready',timeout=90000)
        for spec in SPECS:
            print('rendering',spec['key'],flush=True)
            data=page.evaluate('(spec)=>window.exportActor(spec)',spec)
            raw=base64.b64decode(data.pop('url').split(',')[1])
            filename=spec['key']+'.webp'
            Image.open(io.BytesIO(raw)).save(OUT/filename,format='WEBP',quality=90,method=6)
            data['src']='./assets/'+filename
            manifest[spec['key']]=data
            (OUT/'manifest.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2),encoding='utf-8')
            print('done',spec['key'],(OUT/filename).stat().st_size,'bytes',flush=True)
        browser.close()
    server.shutdown()
if __name__=='__main__': main()
