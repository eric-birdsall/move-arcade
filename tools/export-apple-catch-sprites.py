"""Bake mini-games' procedural models to PNGs. Requires Chrome.
Usage: python3 tools/export-apple-catch-sprites.py /path/to/mini-games
Only reads the source project; Three.js is used at build time, never in Move Arcade.
"""
import base64
import hashlib
import json
import pathlib
import re
import subprocess
import sys
import tempfile

source = pathlib.Path(sys.argv[1]).resolve()
scene_path = source / 'src/appleCatchScene.js'
scene = scene_path.read_text()
# Extract the actual constructors, rather than maintaining a second approximation.
materials = scene[scene.index('  const appleSkin ='):scene.index('  const SIZE =')]
basket = scene[scene.index('    mesh(\n      new T.CylinderGeometry(BASKET_RADIUS'):scene.index('    // A little pile of apples')]
basket = basket.replace('mat(player.color, 0.5)', 'mat("#ffbd42", 0.5)')
pile = scene[scene.index('    const pile = [];'):scene.index('    return { lane, avatar, basket')]
js = '''
import * as T from THREE_URL;
const renderer=new T.WebGLRenderer({antialias:true,alpha:true,preserveDrawingBuffer:true});
renderer.setSize(384,384); renderer.setClearColor(0,0);
const scene=new T.Scene();
scene.add(new T.HemisphereLight('#fff6dc','#6c8f55',2.2));
const sun=new T.DirectionalLight('#fff1ce',2.6);sun.position.set(-5,11,7);scene.add(sun);
const mat=(color,roughness=.7)=>new T.MeshStandardMaterial({color,roughness});
function mesh(geometry,material,x,y,z,parent=scene){const m=new T.Mesh(geometry,material);m.position.set(x,y,z);parent.add(m);return m;}
MODELS
const BASKET_RADIUS=.42;
const wicker=mat('#b07235',.8);wicker.side=T.DoubleSide;const weave=mat('#8f5726',.8);
const camera=new T.OrthographicCamera(-.48,.48,.48,-.48,.1,20);
const assets={};
function capture(name,model,isBasket=false){
 scene.add(model);
 camera.position.set(0,isBasket?1.5:.6,4);camera.lookAt(0,isBasket?-.12:0,0);camera.updateMatrixWorld();
 renderer.render(scene,camera);
 const anchor=new T.Vector3(0,0,0).project(camera);
 const canvas=document.createElement('canvas');canvas.width=canvas.height=384;
 const ctx=canvas.getContext('2d');ctx.drawImage(renderer.domElement,0,0);
 const pixels=ctx.getImageData(0,0,384,384).data;
 let left=384,top=384,right=0,bottom=0;
 for(let y=0;y<384;y++)for(let x=0;x<384;x++)if(pixels[(y*384+x)*4+3]){left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);}
 if(left>right)throw new Error('Empty render: '+name);
 const crop=document.createElement('canvas');crop.width=right-left+1;crop.height=bottom-top+1;
 crop.getContext('2d').drawImage(canvas,left,top,crop.width,crop.height,0,0,crop.width,crop.height);
 assets[name]={png:crop.toDataURL('image/png').split(',')[1],width:crop.width,height:crop.height,anchor:[(anchor.x+1)*192-left,(1-anchor.y)*192-top]};
 scene.remove(model);
}
capture('apple',makeApple());capture('pinecone',makePinecone());
const basket=new T.Group();
BASKET
PILE
for(let count=0;count<=3;count++) {pile.forEach((a,i)=>a.visible=i<count);capture('basket-'+count,basket,true);}
document.body.textContent=JSON.stringify(assets);
'''.replace('THREE_URL', json.dumps((source/'node_modules/three/build/three.module.js').as_uri())).replace('\nMODELS\n', '\n'+materials+'\n').replace('\nBASKET\n', '\n'+basket+'\n').replace('\nPILE\n', '\n'+pile+'\n')
with tempfile.TemporaryDirectory(prefix='apple-sprites-') as temp:
    page=pathlib.Path(temp)/'export.html'
    page.write_text('<!doctype html><body><script type="module">'+js+'</script>')
    result=subprocess.run([
        '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
        '--headless', '--no-sandbox', '--allow-file-access-from-files',
        '--enable-webgl', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
        '--user-data-dir='+temp+'/profile', '--dump-dom', '--virtual-time-budget=5000', page.as_uri()
    ],capture_output=True,text=True,timeout=45,check=True)
    body=re.search(r'<body>(.*?)</body>',result.stdout,re.S).group(1)
    assets=json.loads(body)
output=pathlib.Path(__file__).resolve().parents[1]/'games/backyard-apple-catch/assets'
output.mkdir(exist_ok=True)
meta={}
for name,asset in assets.items():
    (output/(name+'.png')).write_bytes(base64.b64decode(asset['png']))
    meta[name]={key:value for key,value in asset.items() if key!='png'}
(output/'sprites.json').write_text(json.dumps(meta,indent=2)+'\n')
(output/'README.md').write_text(
    'Sprites baked from `mini-games/src/appleCatchScene.js` using its original apple, pinecone, and basket constructors.\n'
    'Source SHA-256: `'+hashlib.sha256(scene.encode()).hexdigest()+'`.\n'
    'Lighting matches the source scene. Basket rim uses the player yellow color.\n'
    'Regenerate: `python3 tools/export-apple-catch-sprites.py /path/to/mini-games`.\n'
    'Three.js is needed only in the source project for export, not at game runtime.\n'
    '`sprites.json` records cropped dimensions and the projected basket rim anchor.\n')
print('Exported '+', '.join(assets)+' to '+str(output))
