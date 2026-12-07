"""Bake the original mini-games pool geometry and angled character sprites.
Usage: python3 tools/export-beach-pool.py /path/to/mini-games
"""
import base64,json,pathlib,re,subprocess,sys,tempfile,hashlib
src=pathlib.Path(sys.argv[1]).resolve();out=pathlib.Path(__file__).resolve().parents[1]/'games/beach-ball-dodge/assets';out.mkdir(exist_ok=True)
world=(src/'src/world.js').read_text();block=world[world.index('      const span = ARENA * 2;',world.index('if (map.livewire)')):world.index('    // Pieces of one structure')];block=block[:block.rfind('    }')]
robot=(src/'src/robot.js').read_text();robot=robot[robot.index('// Splash'):].replace('export ','')
model=base64.b64encode((src/'ChibiCritters3D_v1.0/Models/GLB/PopAxolotl.glb').read_bytes()).decode()
js='''
import * as T from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
ROBOT
const ARENA=6.5,PLAT=2.5,PLAT_H=.65;
const renderer=new T.WebGLRenderer({antialias:true,alpha:true,preserveDrawingBuffer:true});renderer.setSize(1000,650);renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.15;
const scene=new T.Scene();scene.background=new T.Color('#8fd3ff');
scene.add(new T.HemisphereLight('#fff6e8','#719b63',2));const sun=new T.DirectionalLight('#fff1dc',3);sun.position.set(-8,18,8);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);Object.assign(sun.shadow.camera,{left:-20,right:20,top:20,bottom:-20,near:.1,far:60});sun.shadow.bias=-.001;scene.add(sun);
const level=new T.Group();scene.add(level);
const builder={level,material:color=>new T.MeshStandardMaterial({color,roughness:.7}),box(x,y,z,w,h,d,mat){const mesh=new T.Mesh(new T.BoxGeometry(w,h,d),mat);mesh.position.set(x,y,z);mesh.castShadow=mesh.receiveShadow=true;level.add(mesh);return mesh;}};
(function(){BLOCK}).call(builder);
const camera=new T.PerspectiveCamera(68,1000/650,.08,140);camera.position.set(0,14.15,9.5);camera.lookAt(0,.15,0);renderer.render(scene,camera);
const background=renderer.domElement.toDataURL('image/png').split(',')[1];
scene.remove(level);scene.background=null;renderer.setSize(256,256);renderer.setClearColor(0,0);renderer.shadowMap.enabled=false;
const cam=new T.OrthographicCamera(-1.25,1.25,1.25,-1.25,.01,100);cam.position.set(0,14.89,9.5);cam.lookAt(0,.89,0);
const atlas=document.createElement('canvas');atlas.width=2048;atlas.height=512;const ctx=atlas.getContext('2d');let idx=0;
const rotations=[Math.PI,0,-Math.PI/2,Math.PI/2];
function capture(root){scene.add(root);renderer.render(scene,cam);ctx.drawImage(renderer.domElement,idx%8*256,Math.floor(idx/8)*256);scene.remove(root);idx++;}
for(let side=0;side<4;side++)for(let pose=0;pose<2;pose++){
 const root=createRobot('defender',false);root.rotation.y=rotations[side];root.scale.setScalar(.85);
 root.traverse(n=>{if(n.isMesh&&n.material.color?.getHexString()==='5cc8ff'){n.material=n.material.clone();n.material.color.set(['#5cc8ff','#ff7aa8','#8ee06a','#b38cff'][side]);}});
 if(pose)root.userData.robot.arms.forEach((a,i)=>{a.rotation.x=-2.9;a.rotation.z=(i?1:-1)*.4;});capture(root);
}
globalThis.createImageBitmap=undefined;
const bytes=Uint8Array.from(atob(MODEL),c=>c.charCodeAt(0));const asset=await new GLTFLoader().parseAsync(bytes.buffer,'');const root=asset.scene,mix=new T.AnimationMixer(root);mix.clipAction(asset.animations.find(a=>a.name==='Walk')).play();
for(let dir=0;dir<4;dir++)for(let frame=0;frame<2;frame++){root.rotation.y=rotations[dir];mix.setTime(frame*.25);capture(root);}
document.body.textContent=JSON.stringify({background,actors:atlas.toDataURL('image/png').split(',')[1]});
'''.replace('\nROBOT\n','\n'+robot+'\n').replace('BLOCK',block).replace('MODEL',json.dumps(model))
with tempfile.TemporaryDirectory(prefix='beach-pool-') as temp:
 page=pathlib.Path(temp)/'export.html';imports={'three':(src/'node_modules/three/build/three.module.js').as_uri(),'three/addons/':(src/'node_modules/three/examples/jsm').as_uri()+'/'}
 page.write_text('<!doctype html><body><script>window.onerror=m=>document.body.textContent=JSON.stringify({error:m});window.onunhandledrejection=e=>document.body.textContent=JSON.stringify({error:String(e.reason)});</script><script type="importmap">'+json.dumps({'imports':imports})+'</script><script type="module">'+js+'</script>')
 r=subprocess.run(['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome','--headless','--no-sandbox','--allow-file-access-from-files','--enable-webgl','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--user-data-dir='+temp+'/profile','--dump-dom','--virtual-time-budget=60000',page.as_uri()],capture_output=True,text=True,timeout=60,check=True)
 body=re.search(r'<body>(.*?)</body>',r.stdout,re.S).group(1);data=json.loads(body)
 if 'error' in data:raise RuntimeError(data['error'])
for key in ['background','actors']:(out/(key+'.png')).write_bytes(base64.b64decode(data[key]))
(out/'sources.json').write_text(json.dumps({str(p.relative_to(src)):hashlib.sha256(p.read_bytes()).hexdigest() for p in [src/'src/world.js',src/'src/robot.js',src/'ChibiCritters3D_v1.0/Models/GLB/PopAxolotl.glb']},indent=2)+'\n')
print('Exported original pool and 16 angled actor frames')
