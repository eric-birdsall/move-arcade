"""Number Hop art from mini-games. Requires Chrome.
Usage: python3 tools/export-number-hop-sprites.py /path/to/mini-games

- Frog: the Chibi Critters Frog sprite sheets in mini-games (Idle, Jump and Wave, facing the
  camera, 256 px frames), copied unchanged.
- Lily pads: baked from the lily pad in mini-games' src/pondFishingScene.js (its own material,
  notched pad geometry and pink flower), seen from above at an angle. Three.js is used only
  here at export time, never in Move Arcade.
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
output = pathlib.Path(__file__).resolve().parents[1] / 'games/number-hop/assets'
output.mkdir(exist_ok=True)

# Frog sprite sheets, unchanged.
sheets = source / 'ChibiCritters3D_FreeSample/Sprites/256px/Frog'
frog = {}
for anim in ['Idle', 'Jump', 'Wave']:
    src = sheets / f'Frog_{anim}_S.png'
    dst = output / f'frog-{anim.lower()}.png'
    shutil.copyfile(src, dst)
    frog[anim.lower()] = hashlib.sha256(src.read_bytes()).hexdigest()

# Lily pads: the source's own pad and flower constructors.
scene_path = source / 'src/pondFishingScene.js'
scene = scene_path.read_text()
pad_src = scene[scene.index('  const pad = mat("#5f9c45");'):scene.index('  for (const [x, z, r] of [\n    [-5.6')]
js = '''
import * as T from THREE_URL;
const S=512;
const renderer=new T.WebGLRenderer({antialias:true,alpha:true,preserveDrawingBuffer:true});
renderer.setSize(S,S); renderer.setClearColor(0,0);
const scene=new T.Scene();
scene.add(new T.HemisphereLight("#fff6dc", "#6d8f5c", 2.2));
const sun=new T.DirectionalLight("#fff1ce", 2.7); sun.position.set(-7,12,6); scene.add(sun);
const mat=(color,extra={})=>new T.MeshStandardMaterial({color,roughness:0.7,...extra});
function mesh(geometry,material,x,y,z,parent=scene){const m=new T.Mesh(geometry,material);m.position.set(x,y,z);parent.add(m);return m;}
PAD
// Seen from 53 degrees up, so the pad reads as an ellipse 0.8 as tall as it is wide.
const camera=new T.OrthographicCamera(-1.2,1.2,1.2,-1.2,0.1,20);
const el=Math.asin(0.8);
camera.position.set(0,Math.sin(el)*6,Math.cos(el)*6); camera.lookAt(0,0,0); camera.updateMatrixWorld();
const assets={};
function capture(name,model){
 scene.add(model); renderer.render(scene,camera);
 const anchor=new T.Vector3(0,0,0).project(camera);
 const canvas=document.createElement('canvas');canvas.width=canvas.height=S;
 const ctx=canvas.getContext('2d');ctx.drawImage(renderer.domElement,0,0);
 const px=ctx.getImageData(0,0,S,S).data;
 let l=S,t=S,r=0,b=0;
 for(let y=0;y<S;y++)for(let x=0;x<S;x++)if(px[(y*S+x)*4+3]){l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);}
 if(l>r)throw new Error('Empty render: '+name);
 const crop=document.createElement('canvas');crop.width=r-l+1;crop.height=b-t+1;
 crop.getContext('2d').drawImage(canvas,l,t,crop.width,crop.height,0,0,crop.width,crop.height);
 // radius: the pad's radius (1 unit) in cropped pixels, so the game can size it.
 assets[name]={png:crop.toDataURL('image/png').split(',')[1],width:crop.width,height:crop.height,
   anchor:[(anchor.x+1)*S/2-l,(1-anchor.y)*S/2-t],radius:S/2.4};
 scene.remove(model);
}
// A pad with its notch toward the back (as Number Hop draws it). Colors: the source green,
// a brighter green for the home pad, and gold for the flash when a pad is found.
function lily(color,flower){
 const g=new T.Group();
 const m=mesh(padGeometry,color?mat(color):pad,0,0,0,g); m.rotation.y=Math.PI;
 // The source flower, scaled with a 0.55 pad and moved to the back right, clear of the number.
 if(flower){const f=mesh(new T.IcosahedronGeometry(0.13,0),padFlower,0.6,0.15,-0.42,g);f.scale.setScalar(1/0.55);}
 return g;
}
capture('lily',lily(null,false));
capture('lily-flower',lily(null,true));
capture('lily-home',lily('#7fc25c',false));
capture('lily-gold',lily('#f2c443',false));
document.body.textContent=JSON.stringify(assets);
'''.replace('THREE_URL', json.dumps((source / 'node_modules/three/build/three.module.js').as_uri())).replace('\nPAD\n', '\n' + pad_src + '\n')
with tempfile.TemporaryDirectory(prefix='number-hop-sprites-') as temp:
    page = pathlib.Path(temp) / 'export.html'
    page.write_text('<!doctype html><body><script type="module">' + js + '</script>')
    result = subprocess.run([
        '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
        '--headless', '--no-sandbox', '--allow-file-access-from-files',
        '--enable-webgl', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
        '--user-data-dir=' + temp + '/profile', '--dump-dom', '--virtual-time-budget=5000', page.as_uri()
    ], capture_output=True, text=True, timeout=45, check=True)
    body = re.search(r'<body>(.*?)</body>', result.stdout, re.S).group(1)
    assets = json.loads(body)

meta = {'frog': {'frame': 256, 'feet': [128, 214.6], 'fps': 12,
                 'frames': {'idle': 24, 'jump': 15, 'wave': 16}}}
for name, asset in assets.items():
    (output / (name + '.png')).write_bytes(base64.b64decode(asset['png']))
    meta[name] = {k: v for k, v in asset.items() if k != 'png'}
(output / 'sprites.json').write_text(json.dumps(meta, indent=2) + '\n')
(output / 'CREDITS.md').write_text(
    '# Number Hop art\n\n'
    'From mini-games. Regenerate: `python3 tools/export-number-hop-sprites.py /path/to/mini-games`.\n\n'
    '## Frog\n\n'
    '`frog-idle.png`, `frog-jump.png`, `frog-wave.png`: the Frog sprite sheets (facing the camera, 256 px frames, '
    '12 fps) from `ChibiCritters3D_FreeSample/Sprites/256px/Frog/`, copied unchanged.\n\n'
    'Art: Chibi Critters 3D by DhanVarsha Consultant Ltd. Licensed for use within finished projects; do not '
    'redistribute them as a standalone asset collection. Licence: [CHIBI-LICENSE.txt](../../../assets/mini-games/CHIBI-LICENSE.txt).\n\n'
    + ''.join(f'- {k}: SHA-256 `{v}`\n' for k, v in frog.items()) +
    '\n## Lily pads\n\n'
    '`lily*.png`: baked from the lily pad in `mini-games/src/pondFishingScene.js` (its material, notched pad '
    'geometry and pink flower, with the scene\'s lighting). The notch faces the back; the flower sits at the back right, '
    'clear of the number. `lily-home` (brighter green) and `lily-gold` (the flash when a pad is found) change only the '
    'pad colour.\n\n'
    f'Source SHA-256: `{hashlib.sha256(scene.encode()).hexdigest()}`.\n'
    '`sprites.json` records each pad\'s cropped size, centre (`anchor`) and radius in pixels, and the frog frames.\n')
print('Exported frog sheets and ' + ', '.join(assets) + ' to ' + str(output))
