import fs from 'node:fs';
import assert from 'node:assert/strict';
const moduleFrom = source => import('data:text/javascript;base64,'+Buffer.from(source.replace(/from '(\.\.\/\.\.\/engine\/[^']+)'/g, (_, relative) => `from '${new URL(relative.replace('../../engine/', '../engine/'), import.meta.url).href}'`)).toString('base64'));
const {readFingers} = await moduleFrom(fs.readFileSync('engine/fingers.js','utf8'));
const hand = Array.from({length:21},()=>({x:0,y:0,z:0}));
hand[0]={x:0,y:1};
for(const [k,x] of [[5,-.3],[9,0],[13,.3],[17,.6]]) {
 for(let i=0;i<4;i++)hand[k+i]={x,y:.5-i*.25};
}
hand[1]={x:-.3,y:.8};hand[2]={x:-.6,y:.6};hand[3]={x:-.9,y:.4};hand[4]={x:-1.2,y:.2};
assert.equal(readFingers(hand).count,5);
const transformed=hand.map(p=>({x:4-p.y*3,y:2+p.x*3,z:0}));
assert.equal(readFingers(transformed).count,5,'rotation and scale preserve count');
hand[4]={...hand[8]};assert.equal(readFingers(hand).touches.index,true);
hand[4]={x:hand[8].x+.16,y:hand[8].y};
assert.equal(readFingers(hand).touches.index,false);
assert.equal(readFingers(hand,{index:true}).touches.index,true,'touch release has hysteresis');
const {fingerGarden:g}=await moduleFrom(fs.readFileSync('games/finger-garden/finger-garden.js','utf8').replace("import { say } from '../../engine/voice.js';",'const say=()=>{};'));
g.round=0;g.flowers=0;g.cooldown=0;g.next();
const input={hands:{left:{fingers:null},right:{fingers:{count:1,sample:1,touches:{index:false}}}},kidMode:false};
for(let i=0;i<12;i++)g.update(.1,input);
assert.equal(g.flowers,1,'held count grows one flower');
g.update(1.4,input);assert.equal(g.target.count,2);
for(let i=0;i<15;i++)g.update(.1,input);assert.equal(g.flowers,1,'wrong count never scores');
g.round=2;g.next();input.hands.right.fingers={sample:2,touches:{index:true}};g.update(.1,input);assert.equal(g.flowers,1,'held pinch cannot score');
input.hands.right.fingers={sample:3,touches:{index:false}};g.update(.1,input);
input.hands.right.fingers={sample:4,touches:{index:true}};g.update(.1,input);assert.equal(g.flowers,2,'separate then touch scores');
g.cooldown=0;g.next();input.hands.right.fingers={sample:5,touches:{index:false}};g.update(.1,input);input.hands.right.fingers=null;g.update(.1,input);input.hands.right.fingers={sample:6,touches:{index:true}};g.update(.1,input);assert.equal(g.flowers,2,'tracking loss cannot create a tap');
console.log('Finger geometry and garden gameplay tests passed');
