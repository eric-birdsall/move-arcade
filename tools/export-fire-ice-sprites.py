"""Export Fire & Ice artwork from the sibling mini-games project.
Usage: python3 tools/export-fire-ice-sprites.py /path/to/mini-games
"""
import base64, hashlib, json, pathlib, re, subprocess, sys, tempfile
source = pathlib.Path(sys.argv[1]).resolve()
output = pathlib.Path(__file__).resolve().parents[1] / 'games/fire-ice/assets'
output.mkdir(exist_ok=True)
models = {n: base64.b64encode((source/f'ChibiCritters3D_v1.0/Models/GLB/Pop{n}.glb').read_bytes()).decode() for n in ['Fox', 'Penguin']}
js = '''
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
globalThis.createImageBitmap=undefined;
const renderer=new T.WebGLRenderer({antialias:true,alpha:true,preserveDrawingBuffer:true});
renderer.setSize(384,384);renderer.setClearColor(0,0);
const scene=new T.Scene();scene.add(new T.HemisphereLight(0xffffff,0x5b4a73,3));
const light=new T.DirectionalLight(0xfff4e6,3);light.position.set(-2,4,-5);scene.add(light);
const atlas=document.createElement('canvas');atlas.width=768;atlas.height=384;const ctx=atlas.getContext('2d');
let index=0;
for(const [name,data] of Object.entries(MODELS)){
 const asset=await new GLTFLoader().parseAsync(Uint8Array.from(atob(data),c=>c.charCodeAt(0)).buffer,'');
 const root=asset.scene;root.rotation.y=Math.PI;scene.add(root);const mixer=new T.AnimationMixer(root);
 const idle=asset.animations.find(a=>/idle/i.test(a.name));if(idle)mixer.clipAction(idle).play();mixer.update(0);root.updateMatrixWorld(true);
 const box=new T.Box3().setFromObject(root),center=box.getCenter(new T.Vector3()),size=box.getSize(new T.Vector3());
 const span=Math.max(size.x,size.y,size.z)*1.12,distance=span/2/Math.tan(T.MathUtils.degToRad(13));
 const camera=new T.PerspectiveCamera(26,1,distance/100,distance*10);
 camera.position.copy(center).add(new T.Vector3(.42,.18,-1).normalize().multiplyScalar(distance));camera.lookAt(center);
 renderer.render(scene,camera);ctx.drawImage(renderer.domElement,index++*384,0);scene.remove(root);
}
document.body.textContent=JSON.stringify({png:atlas.toDataURL('image/png').split(',')[1]});
'''.replace('MODELS',json.dumps(models))
with tempfile.TemporaryDirectory(prefix='fire-ice-export-') as temp:
    page=pathlib.Path(temp)/'export.html'
    imports={'three':(source/'node_modules/three/build/three.module.js').as_uri(),'three/addons/':(source/'node_modules/three/examples/jsm').as_uri()+'/'}
    page.write_text('<!doctype html><body><script>window.onerror=m=>document.body.textContent=JSON.stringify({error:m});window.onunhandledrejection=e=>document.body.textContent=JSON.stringify({error:String(e.reason)});</script><script type="importmap">'+json.dumps({'imports':imports})+'</script><script type="module">'+js+'</script>')
    result=subprocess.run(['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome','--headless','--no-sandbox','--allow-file-access-from-files','--enable-webgl','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--user-data-dir='+temp+'/profile','--dump-dom','--virtual-time-budget=60000',page.as_uri()],capture_output=True,text=True,timeout=60,check=True)
    data=json.loads(re.search(r'<body>(.*?)</body>',result.stdout,re.S).group(1))
    if 'error' in data: raise RuntimeError(data['error'])
(output/'characters.png').write_bytes(base64.b64decode(data['png']))
# Export the original inline SVG move illustrations, keeping their gradient definitions.
code=(source/'src/fireIce.js').read_text()
art=code[code.index('// Pictures for the moves.'):code.index('// Classes a round')]
script=art+'''\nconsole.log(JSON.stringify({BALL,SHIELD,RELOAD,DEFS}));'''
data=json.loads(subprocess.check_output(['node','--input-type=module','-e',script],text=True))
defs=re.search(r'<defs>(.*?)</defs>',data['DEFS'],re.S).group(1)
for name,svg in {**{f'{k}-ball':v for k,v in data['BALL'].items()},**{f'{k}-shield':v for k,v in data['SHIELD'].items()},'reload':data['RELOAD']}.items():
    svg=svg.replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ',1)
    svg=svg.replace('>', '><defs>'+defs+'</defs>',1)
    (output/f'{name}.svg').write_text(svg+'\n')
paths=[source/'src/fireIce.js']+[source/f'ChibiCritters3D_v1.0/Models/GLB/Pop{n}.glb' for n in models]
(output/'sources.json').write_text(json.dumps({str(p.relative_to(source)):hashlib.sha256(p.read_bytes()).hexdigest() for p in paths},indent=2)+'\n')
print('Exported fox, penguin and five original move illustrations')
