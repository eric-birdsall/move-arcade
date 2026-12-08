"""Bake mini-games' banana model (Kenney Food Kit, CC0) to a PNG for Jungle Run. Requires Chrome.
Usage: python3 tools/export-banana-sprite.py /path/to/mini-games
Only reads the source project; Three.js is used at build time, never in Move Arcade.
"""
import base64
import hashlib
import json
import pathlib
import re
import shutil
import subprocess
import sys
import tempfile

source = pathlib.Path(sys.argv[1]).resolve()
food = source / 'src/assets/food'
three = source / 'node_modules/three'
SIZE = 768

js = '''
import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
const renderer=new T.WebGLRenderer({antialias:true,alpha:true,preserveDrawingBuffer:true});
renderer.setSize(SIZE,SIZE); renderer.setClearColor(0,0); renderer.outputColorSpace=T.SRGBColorSpace;
const scene=new T.Scene();
scene.add(new T.HemisphereLight('#fff6dc','#7a8f55',2.4));
const sun=new T.DirectionalLight('#fff1ce',2.4);sun.position.set(-4,9,8);scene.add(sun);
const gltf=await new GLTFLoader().loadAsync('banana.glb');
const model=gltf.scene;
// Lie it on its side and turn it so the curve faces the camera, like a banana in a cartoon.
model.rotation.set(0.15,-0.6,0.95);
const box=new T.Box3().setFromObject(model),c=box.getCenter(new T.Vector3()),s=box.getSize(new T.Vector3());
model.position.sub(c);scene.add(model);
const r=Math.max(s.x,s.y,s.z)*0.54;
const camera=new T.OrthographicCamera(-r,r,r,-r,0.01,100);camera.position.set(0,0,10);camera.lookAt(0,0,0);
renderer.render(scene,camera);
const canvas=document.createElement('canvas');canvas.width=canvas.height=SIZE;
const ctx=canvas.getContext('2d');ctx.drawImage(renderer.domElement,0,0);
const px=ctx.getImageData(0,0,SIZE,SIZE).data;
let left=SIZE,top=SIZE,right=0,bottom=0;
for(let y=0;y<SIZE;y++)for(let x=0;x<SIZE;x++)if(px[(y*SIZE+x)*4+3]){left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);}
if(left>right)throw new Error('Empty render');
const crop=document.createElement('canvas');crop.width=right-left+1;crop.height=bottom-top+1;
crop.getContext('2d').drawImage(canvas,left,top,crop.width,crop.height,0,0,crop.width,crop.height);
document.body.textContent=JSON.stringify({png:crop.toDataURL('image/png').split(',')[1],width:crop.width,height:crop.height});
'''.replace('SIZE', str(SIZE))
imports = {'imports': {'three': (three / 'build/three.module.js').as_uri(),
                       'three/addons/': (three / 'examples/jsm').as_uri() + '/'}}
with tempfile.TemporaryDirectory(prefix='banana-sprite-') as temp:
    t = pathlib.Path(temp)
    shutil.copy(food / 'banana.glb', t / 'banana.glb')
    (t / 'Textures').mkdir()
    shutil.copy(food / 'colormap.png', t / 'Textures/colormap.png')  # the path the .glb asks for
    page = t / 'export.html'
    errors = ("<script>window.onerror=(m)=>{document.body.textContent='ERR '+m;};"
              "window.onunhandledrejection=(e)=>{document.body.textContent='ERR '+(e.reason&&e.reason.message||e.reason);};</script>")
    page.write_text('<!doctype html><body>' + errors + '<script type="importmap">' + json.dumps(imports) +
                    '</script><script type="module">' + js + '</script>')
    # Headless Chrome sometimes dumps the page before the model has loaded: try a few times.
    for attempt in range(4):
      result = subprocess.run([
        '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
        '--headless', '--no-sandbox', '--allow-file-access-from-files',
        '--enable-webgl', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
        '--user-data-dir=' + temp + '/profile', '--dump-dom', '--virtual-time-budget=8000', page.as_uri()
      ], capture_output=True, text=True, timeout=60, check=True)
      body = re.search(r'<body>(.*?)</body>', result.stdout, re.S).group(1)
      if body.startswith('{') or body.startswith('ERR'):
          break
    if not body.startswith('{'):
        sys.exit('Export failed: ' + body[:500])
    asset = json.loads(body)
output = pathlib.Path(__file__).resolve().parents[1] / 'games/jungle-run/assets'
output.mkdir(exist_ok=True)
(output / 'banana.png').write_bytes(base64.b64decode(asset['png']))
(output / 'README.md').write_text(
    '`banana.png` is baked from `mini-games/src/assets/food/banana.glb`, from the Kenney Food Kit 2.0\n'
    '(www.kenney.nl, CC0: free to use, credit appreciated).\n'
    'Source SHA-256: `' + hashlib.sha256((food / 'banana.glb').read_bytes()).hexdigest() + '`.\n'
    'Regenerate: `python3 tools/export-banana-sprite.py /path/to/mini-games`.\n'
    'Three.js is needed only in the source project for export, not at game runtime.\n')
print(f"Exported banana.png ({asset['width']}x{asset['height']}) to {output}")
