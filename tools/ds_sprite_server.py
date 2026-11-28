"""Local browser-facing sprite export server; fixed workspace output paths only."""
import base64, functools, json, mimetypes, io
from PIL import Image
from urllib.parse import urlparse, unquote
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'site/game/astra/assets'
KEYS={'kirara','kanna','raine','sprout','runner','moth','guard','mage','warden','eclipse'}
class Handler(SimpleHTTPRequestHandler):
    def do_GET(self):
        path=(ROOT/unquote(urlparse(self.path).path).lstrip('/')).resolve()
        if ROOT not in path.parents or not path.is_file(): self.send_error(404); return
        raw=path.read_bytes()
        self.send_response(200)
        self.send_header('Content-Type',mimetypes.guess_type(path)[0] or 'application/octet-stream')
        self.send_header('Content-Length',str(len(raw)))
        self.end_headers(); self.wfile.write(raw)
    def do_POST(self):
        if self.path!='/save-sprite': self.send_error(404); return
        item=json.loads(self.rfile.read(int(self.headers['Content-Length'])))
        key=item['key']
        if key not in KEYS: self.send_error(400); return
        data=item['data'];raw=base64.b64decode(data.pop('url').split(',')[1])
        OUT.mkdir(parents=True,exist_ok=True)
        filename=key+'.webp'
        Image.open(io.BytesIO(raw)).save(OUT/filename,format='WEBP',quality=90,method=6)
        data['src']='./assets/'+filename
        path=OUT/'manifest.json'
        manifest=json.loads(path.read_text('utf-8')) if path.exists() else {}
        manifest[key]=data
        path.write_text(json.dumps(manifest,ensure_ascii=False,indent=2),encoding='utf-8')
        print('EXPORTED',key,len(raw),flush=True)
        self.send_response(200);self.end_headers();self.wfile.write(b'ok')
    def log_message(self,*args): pass
ThreadingHTTPServer(('127.0.0.1',8771),functools.partial(Handler,directory=str(ROOT))).serve_forever()
