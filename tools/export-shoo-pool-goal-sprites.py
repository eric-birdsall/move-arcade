"""Bake existing mini-games models into a game-specific atlas; no runtime Three.js.
Usage: python3 tools/export-shoo-pool-goal-sprites.py /path/to/mini-games
"""
import base64, hashlib, json, pathlib, re, subprocess, sys, tempfile
source = pathlib.Path(sys.argv[1]).resolve()
output = pathlib.Path(__file__).resolve().parents[1] / 'assets/mini-games'
robot = (source/'src/robot.js').read_text()
world = (source/'src/world.js').read_text()
kick = (source/'src/kickaboutScene.js').read_text()
robot = robot[robot.index('// Splash'):].replace('export ', '')
beach = world[world.index('function beachBallTexture()'):]
soccer = kick[kick.index('function ballTexture()'):kick.index('export function createKickaboutScene')]
models = {n: base64.b64encode((source/f'ChibiCritters3D_v1.0/Models/GLB/Pop{n}.glb').read_bytes()).decode() for n in ['Squirrel','Dragon']}
js = '''
import * as T from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
ROBOT
let beachBallMap;
BEACH
SOCCER
globalThis.createImageBitmap = undefined;
const models=MODELS;
const renderer=new T.WebGLRenderer({antialias:true,alpha:true,preserveDrawingBuffer:true});renderer.setSize(256,256);renderer.setClearColor(0,0);
const scene=new T.Scene();scene.add(new T.HemisphereLight('#ffffff','#8a9f85',2.5));const sun=new T.DirectionalLight('#fff2dc',3);sun.position.set(-3,6,5);scene.add(sun);
const camera=new T.OrthographicCamera(-1,1,1,-1,.01,100);
const atlas=document.createElement('canvas');atlas.width=2048;atlas.height=768;const ctx=atlas.getContext('2d');const frames={};let index=0;
function capture(name,root,top=false){
 scene.add(root);root.updateMatrixWorld(true);
 const box=new T.Box3().setFromObject(root),center=box.getCenter(new T.Vector3()),size=box.getSize(new T.Vector3());
 const span=(top?Math.max(size.x,size.z):Math.max(size.x,size.y,size.z))*.62;
 camera.left=-span;camera.right=span;camera.top=span;camera.bottom=-span;
 camera.up.set(0,top?0:1,top?-1:0);camera.position.copy(center).add(top?new T.Vector3(0,8,.001):new T.Vector3(0,.7,8));camera.lookAt(center);camera.updateProjectionMatrix();
 renderer.render(scene,camera);const x=index%8*256,y=Math.floor(index/8)*256;ctx.drawImage(renderer.domElement,x,y);frames[name]=[x,y,256,256];index++;scene.remove(root);
}
async function critter(name,prefix){
 const bytes=Uint8Array.from(atob(models[name]),c=>c.charCodeAt(0));const asset=await new GLTFLoader().parseAsync(bytes.buffer,'');
 const root=asset.scene;if(name==='Squirrel')root.rotation.y=-.5;const mixer=new T.AnimationMixer(root);const clip=asset.animations.find(a=>/idle/i.test(a.name))||asset.animations[0];if(clip)mixer.clipAction(clip).play();
 for(let i=0;i<4;i++){if(i===2){mixer.stopAllAction();const action=asset.animations.find(a=>a.name===(name==='Squirrel'?'Run':'Attack'));if(action)mixer.clipAction(action).play();}mixer.setTime((i%2)*.2+.12);capture(prefix+'-'+i,root);}
 return asset.animations.map(a=>a.name);
}
const clips={squirrel:await critter('Squirrel','squirrel'),dragon:await critter('Dragon','dragon')};
for(let color=0;color<4;color++)for(let pose=0;pose<2;pose++){
 const root=createRobot('defender',false);root.traverse(n=>{if(n.isMesh&&n.material.color?.getHexString()==='5cc8ff'){n.material=n.material.clone();n.material.color.set(['#5cc8ff','#ff7aa8','#8ee06a','#ffd23c'][color]);}});
 if(pose)root.userData.robot.arms.forEach((arm,i)=>{arm.rotation.x=-2.9;arm.rotation.z=(i?1:-1)*.4;});
 capture('robot-'+color+'-'+pose,root,true);
}
for(const [name,texture] of [['beach-ball',beachBallTexture()],['soccer-ball',ballTexture()]])for(let i=0;i<4;i++){
 const ball=new T.Mesh(new T.SphereGeometry(1,32,20),new T.MeshStandardMaterial({map:texture,roughness:.38}));ball.rotation.y=i*Math.PI/2;capture(name+'-'+i,ball);
}
document.body.textContent=JSON.stringify({png:atlas.toDataURL('image/png').split(',')[1],frames,clips});
'''.replace('\nROBOT\n','\n'+robot+'\n').replace('\nBEACH\n','\n'+beach+'\n').replace('\nSOCCER\n','\n'+soccer+'\n').replace('MODELS',json.dumps(models))
with tempfile.TemporaryDirectory(prefix='shoo-pool-goal-') as temp:
    page=pathlib.Path(temp)/'export.html'
    imports={'three':(source/'node_modules/three/build/three.module.js').as_uri(),'three/addons/':(source/'node_modules/three/examples/jsm').as_uri()+'/'}
    page.write_text('<!doctype html><body><script>window.onerror=(m)=>document.body.textContent=JSON.stringify({error:m});window.onunhandledrejection=e=>document.body.textContent=JSON.stringify({error:String(e.reason)});</script><script type="importmap">'+json.dumps({'imports':imports})+'</script><script type="module">'+js+'</script>')
    result=subprocess.run(['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome','--headless','--no-sandbox','--allow-file-access-from-files','--enable-webgl','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--user-data-dir='+temp+'/profile','--dump-dom','--virtual-time-budget=60000',page.as_uri()],capture_output=True,text=True,timeout=60,check=True)
    pathlib.Path('/tmp/shoo-export-dom.txt').write_text(result.stdout)
    pathlib.Path('/tmp/shoo-export-log.txt').write_text(result.stderr)
    body=re.search(r'<body>(.*?)</body>',result.stdout,re.S).group(1)
    data=json.loads(body)
    if 'error' in data: raise RuntimeError(data['error'])
output.mkdir(exist_ok=True)
(output/'shoo-pool-goal.png').write_bytes(base64.b64decode(data.pop('png')))
data['sources']={str(p.relative_to(source)):hashlib.sha256(p.read_bytes()).hexdigest() for p in [source/'src/robot.js',source/'src/world.js',source/'src/kickaboutScene.js',source/'ChibiCritters3D_v1.0/Models/GLB/PopSquirrel.glb',source/'ChibiCritters3D_v1.0/Models/GLB/PopDragon.glb']}
(output/'shoo-pool-goal.json').write_text(json.dumps(data,indent=2)+'\n')
print('Exported',len(data['frames']),'frames')
