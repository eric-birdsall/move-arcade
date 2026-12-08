import fs from 'node:fs';
import assert from 'node:assert/strict';
let saves=0,finished;const said=[];globalThis.testSay=t=>said.push(t);
globalThis.testSave=()=>saves++;
const source=fs.readFileSync('games/backyard-apple-catch/backyard-apple-catch.js','utf8')
.replace("import { settings } from '../../engine/settings.js';", "const settings={feed:'silhouette'};")
.replace("import { say } from '../../engine/voice.js';",'const say=globalThis.testSay;')
.replace("import { saveResult, topScores } from '../../engine/storage.js';",'const saveResult=globalThis.testSave,topScores=()=>[];');
const {backyardAppleCatch:g}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
const input={W:1000,H:650,view:{box:{},toScreen:p=>p},player:{present:true,metrics:{shouldersOk:true,shoulderMid:{x:500,y:320},hipMid:{x:500,y:505},scale:160}},hands:{left:{visible:true,x:440,y:480},right:{visible:true,x:560,y:480}}};
g.start({input,ui:{prompt(){}},finish:r=>finished=r});
g.update(4.9,input);assert.equal(g.phase,'ready','the intro has time to finish');g.update(0.2,input);assert.equal(g.phase,'play');assert.equal(g.basket.x,500);assert.equal(g.basket.y,480);
assert.equal(g.basket.w,220,'larger basket');
input.hands.left.x=800;input.hands.right.x=950;g._track(input);assert.equal(g.basket.x,530,'sideways hand reach is limited');
assert.ok(g.basket.x+g.basket.w*.42<635,'reaching stays inside the body column');
input.hands.left.y=280;input.hands.right.y=300;g._track(input);assert.equal(g.basket.y,290,'raising hands lifts basket');
input.hands.left.y=540;input.hands.right.y=540;g._track(input);assert.equal(g.basket.y,540,'lowering hands lowers basket');
input.hands.left.y=900;input.hands.right.y=900;g._track(input);assert.equal(g.basket.y,550,'basket stays on screen');
input.player.metrics.hipMid.x=230;input.hands.left.x=170;input.hands.right.x=290;g._track(input);assert.equal(g.basket.x,230,'side steps move the basket');
input.hands.left.visible=false;input.hands.right.visible=false;g._track(input);assert.equal(g.basket.x,230,'lost hands fall back to body');assert.equal(g.basket.y,480);
input.hands.left.visible=true;input.hands.right.visible=true;
input.player.metrics.hipMid.x=500;Object.assign(input.hands.left,{x:440,y:480});Object.assign(input.hands.right,{x:560,y:480});g._track(input);
assert.equal(g.wantsMask,true);
let pineOnly=false,triple=false;
for(let n=0;n<2000;n++) {g._newWave();const a=g.wave.items.filter(i=>i.kind==='apple').length;assert.ok(a<=1);assert.equal(new Set(g.wave.items.map(i=>i.lane)).size,g.wave.items.length);pineOnly ||= a===0;triple ||= a===1&&g.wave.items.length===3;}
assert.ok(pineOnly&&triple);
// Little kids: at most two things at once.
g.kid=true;for(let n=0;n<2000;n++){g._newWave();assert.ok(g.wave.items.length<=2);}g.kid=false;
g.wave=null;g.next=99;
// Speed-up: everything runs faster as the clock runs down, gentler for little kids.
g.left=60;assert.equal(g._pace(),1);g.left=30;assert.equal(g._pace(),1.3);g.left=0;assert.equal(g._pace(),1.6);
g.kid=true;assert.equal(g._pace(),1.3);g.left=60;g._newWave();assert.equal(g.wave.left,1.2);g.left=0;g._newWave();assert.ok(Math.abs(g.wave.left-0.923)<0.01);g.kid=false;
g._newWave();assert.equal(g.wave.left,0.5625,'the warning shortens');
{const timeToBasket=left=>{g.left=left;g.next=99;g.wave={left:0,items:[{kind:'pinecone',lane:0}]};g.items=[];let t=0;g.update(0,input);while(g.items[0].y<480){g.update(.01,input);t+=.01;}g.items=[];return t;};
 const slow=timeToBasket(60),fast=timeToBasket(1);assert.ok(fast<slow*0.7,`falls speed up (${slow.toFixed(2)} s -> ${fast.toFixed(2)} s)`);}
g.left=60;g.wave=null;g.next=99;g.items=[];
const drop=kind=>{g.items=[{kind,x:500,y:470,vy:200,rot:0}];g.update(.1,input);};
said.length=0;
drop('apple');assert.equal(g.score,1);assert.equal(g.items.length,0);assert.deepEqual(said,['One apple!'],'each catch is counted aloud');
drop('apple');assert.equal(g.score,2);assert.equal(said.at(-1),'2 apples!');
// No-fail: a pinecone bounces out and never takes an apple away; only the first one is explained.
drop('pinecone');assert.equal(g.score,2);assert.equal(g.bonks,1);assert.equal(said.at(-1),'Boing! Pinecones bounce out.');
assert.ok(g.items[0].bounced&&g.items[0].vy<0,'pinecone bounces up and out');
for(let n=0;n<20;n++)g.update(.1,input);assert.equal(g.items.length,0);assert.equal(g.score,2,'a bounced pinecone is never caught again');
said.length=0;drop('pinecone');assert.equal(g.score,2);assert.equal(said.length,0);
g.items=[{kind:'apple',x:230,y:470,vy:200,rot:0}];g.update(.1,input);assert.equal(g.score,2);
// A lingering apple prevents another wave even after the timer elapses.
g.next=0;g.wave=null;g.items=[{kind:'apple',x:230,y:200,vy:0,rot:0}];g.update(.1,input);assert.equal(g.wave,null);
input.player.present=false;g.left=60;said.length=0;drop('apple');assert.equal(g.score,2);assert.equal(g.basket.active,false);
// Out of view: spoken after a second, then every 8 s, not every frame.
for(let n=0;n<10;n++)g.update(.1,input);assert.deepEqual(said,['Step into view to hold the basket.']);
for(let n=0;n<80;n++)g.update(.1,input);assert.equal(said.length,2);
assert.equal(g.left,60,'the clock waits while the player is out of view');
// Time calls: a warning at 10 s, a count of the last five, and no catch counts over them.
input.player.present=true;g.next=99;g.items=[];said.length=0;g.left=10.05;
g.update(.1,input);assert.deepEqual(said,['Ten seconds left!']);
drop('apple');assert.equal(said.length,1,'a catch right after the warning stays quiet');
for(let n=0;n<20;n++)g.update(.1,input);drop('apple');assert.match(said.at(-1),/apples!$/,'catches are counted again after it');
said.length=0;g.left=5.05;
for(let n=0;n<48;n++)g.update(.1,input);assert.deepEqual(said,['5!','4!','3!','2!','1!']);
drop('apple');assert.equal(said.length,5,'no catch count during the countdown');
g.score=1;g.left=.01;g.update(.1,input);assert.equal(g.phase,'results');assert.equal(saves,1);
assert.match(finished.line,/^1 apple ·/);assert.equal(finished.say,'You finished with one apple!');
g.update(.1,input);assert.equal(saves,1);
finished.again.onClick();assert.equal(g.phase,'ready');assert.equal(g.score,0);assert.equal(g.items.length,0);
// Exercise all drawing calls without requiring a camera or browser.
const gradient={addColorStop(){}};
const ctx=new Proxy({createLinearGradient:()=>gradient,createRadialGradient:()=>gradient},{get:(t,k)=>k in t?t[k]:()=>{},set:(t,k,v)=>(t[k]=v,true)});
g.render(ctx,input);g._newWave();g.render(ctx,input);
console.log('Backyard Apple Catch: waves, tracking, collisions, scoring, finish, replay and rendering passed.');
// Verify the live camera is masked, then placed under gameplay in game coordinates.
const calls=[];
const buffer={setTransform(){},clearRect(){},globalCompositeOperation:'source-over'};
g._cut={width:1000,height:650,getContext:()=>buffer};
g.engine.video={readyState:2};g.engine.tracker={mask:{canvas:{},w:256,h:144}};
input.view.drawFeed=()=>calls.push('feed');
input.view.drawCrop=()=>{assert.equal(buffer.globalCompositeOperation,'destination-in');calls.push('mask');};
const output={drawImage:(_image,...args)=>{assert.deepEqual(args,[0,0,1000,650]);calls.push('cutout');}};
assert.equal(g._drawCutout(output,input),true);assert.deepEqual(calls,['feed','mask','cutout']);
assert.equal(buffer.globalCompositeOperation,'source-over');
g.engine.tracker.mask=null;assert.equal(g._drawCutout(output,input),false);
console.log('Live cutout compositing passed.');
// Loaded assets must take the sprite path rather than silently using fallback art.
const metadata=JSON.parse(fs.readFileSync('games/backyard-apple-catch/assets/sprites.json','utf8'));
for(const name of Object.keys(metadata)) {
  const png=fs.readFileSync(`games/backyard-apple-catch/assets/${name}.png`);
  assert.equal(png.readUInt32BE(16),metadata[name].width);
  assert.equal(png.readUInt32BE(20),metadata[name].height);
}
globalThis.Image=class {
  set src(url) {
    this.name=url.split('/').pop().replace('.png','');
    this.complete=true;this.naturalWidth=metadata[this.name].width;this.naturalHeight=metadata[this.name].height;
  }
};
const spriteSource=source.replace("new URL(`./assets/${name}.png`,import.meta.url).href", "`https://test.local/assets/${name}.png`");
const {backyardAppleCatch:spriteGame}=await import('data:text/javascript;base64,'+Buffer.from(spriteSource).toString('base64'));
spriteGame.start({input,ui:{prompt(){}},finish(){}});
spriteGame.phase='play';spriteGame._track(input);
spriteGame.items=[{kind:'apple',x:230,y:250,rot:0},{kind:'pinecone',x:770,y:250,rot:0}];
const drawn=[];ctx.drawImage=(image,...args)=>drawn.push({name:image.name,args});
for(let n=0;n<4;n++) {spriteGame.score=n;spriteGame.render(ctx,input);}
assert.ok(drawn.some(i=>i.name==='apple'));assert.ok(drawn.some(i=>i.name==='pinecone'));
for(let n=0;n<4;n++)assert.ok(drawn.some(i=>i.name===`basket-${n}`));
const basketDraw=drawn.find(i=>i.name==='basket-0');
assert.equal(basketDraw.args[2],220,'sprite basket width matches collision basket');
console.log('Original model sprites: PNG dimensions, all basket states and sprite rendering passed.');
// Branch previews must render after the player, just like falling objects.
const layers=[];
spriteGame.items=[];spriteGame.score=0;
spriteGame.wave={left:1,items:[{lane:0,kind:'apple'},{lane:2,kind:'pinecone'}]};
spriteGame._drawCutout=()=>{layers.push('player');return true;};
ctx.drawImage=image=>layers.push(image.name);
ctx.arc=(_x,_y,r)=>{if(r===36)layers.push('warning-ring');};
spriteGame.render(ctx,input);
for(const name of ['apple','pinecone','warning-ring']) {
  assert.ok(layers.indexOf(name)>layers.indexOf('player'),`${name} stays in front of player`);
}
assert.equal(layers.filter(name=>name==='warning-ring').length,2);
console.log('Branch preview and warning ring layering passed.');
