import assert from 'node:assert/strict';
import { newDuel, playRound, computerMove, resolve, legalActions } from '../games/fire-ice/rules.js';
import { DuelGestures } from '../games/fire-ice/gestures.js';
import { Signals } from '../engine/signals.js';
import { toFramePoints } from '../engine/players.js';
import { LandmarkFilter } from '../engine/filters.js';

assert.equal(resolve('ball', 'ball').outcome, 'steam');
assert.equal(resolve('shield', 'ball').outcome, 'blocked');
assert.deepEqual(resolve('ball', 'reload').points, [1, 0]);
assert.deepEqual(resolve('reload', 'ball').points, [0, 1]);
for (const a of ['reload', 'shield']) for (const b of ['reload', 'shield']) assert.equal(resolve(a, b).outcome, 'calm');
const duel = newDuel();
for (let i = 0; i < 5; i++) {
  playRound(duel, 'ball', 'reload');
  assert(!duel.loaded[0]);
  if (i < 4) assert.throws(() => playRound(duel, 'ball', 'shield'), /Illegal/);
  if (i < 4) playRound(duel, 'reload', 'shield');
}
assert.equal(duel.winner, 0);
assert.throws(() => playRound(duel, 'reload', 'reload'), /over/);
for (const loaded of [[true,true], [false,true], [true,false], [false,false]]) {
  for (let i=0;i<100;i++) { const d=newDuel();d.loaded=loaded; assert(legalActions(d,1).includes(computerMove(d,1,()=>i/100))); }
}
const point = (x,y,z=0) => ({x,y,z,v:1});
const player = () => {
  const lm=Array.from({length:33},()=>point(200,200));
  lm[11]=point(150,150); lm[12]=point(250,150);
  lm[13]=point(135,190); lm[14]=point(265,190);
  lm[15]=point(135,240); lm[16]=point(265,240);
  return {present:true,lm};
};
const advance = (g,p,n=10) => {let r;for(let i=0;i<n;i++)r=g.sample(p,.05);return r;};


const shieldPose = () => {
 const p=player();p.lm[13]=point(135,185);p.lm[15]=point(240,175);
 p.lm[14]=point(265,275);p.lm[16]=point(160,285);return p;
};
for (const reverse of [false,true]) {
 const g=new DuelGestures(),p=shieldPose();
 if(reverse)for(const i of [13,14,15,16])p.lm[i].y=460-p.lm[i].y;
 assert.equal(new Signals()._crossed(p.lm,100),false);
 assert.equal(advance(g,p,59).action,null,'shield must last three seconds');
 assert.equal(g.sample(p,.05).action,'shield');
 assert.equal(g.sample(p,.05).action,null,'completion starts fresh progress');
}
{
 const g=new DuelGestures(),p=shieldPose();advance(g,p,40);g.sample(player(),.05);
 assert.equal(advance(g,p,40).action,null,'breaking shield resets the continuous hold');
 g.sample(null,.05);assert.equal(g.hold,0,'lost tracking breaks a shield hold');
}
for(const scale of [.5,1,2]) {
 const g=new DuelGestures(),p=player();
 const sample=()=>{const q=structuredClone(p);q.lm=q.lm.map(v=>({...v,x:v.x*scale+100,y:v.y*scale+60}));return g.sample(q,.05);};
 p.lm[15]=point(320,90);p.lm[16]=point(330,150);
 assert.equal(sample().action,null,'initial pose is not a swap');
 assert.equal(sample().counts.ball,0,'static arms cannot shoot');
 for(let i=1;i<=4;i++){
  p.lm[15].y=i%2?150:90;p.lm[16].y=i%2?90:150;
  assert.equal(sample().action,i===4?'ball':null);
 }
}
{
 const g=new DuelGestures(),p=player();p.lm[15]=point(320,90);p.lm[16]=point(330,150);
 for(let i=0;i<20;i++){p.lm[15].y=i%2?150:90;p.lm[16].y=i%2?90:150;assert.equal(g.sample(p,.05,{loaded:false}).action,null);}
}
for(const direction of [-1,1])for(const dropout of ['none','wrist','other-hand','outside-radius']) {
 const g=new DuelGestures(),p=player();let action;
 for(let i=0;i<=300;i++) {
  const a=direction*i*Math.PI*2/90;p.lm[15]=point(150+80*Math.cos(a),150+80*Math.sin(a));p.lm[16].v=1;
  if(i>=22&&i<30){if(dropout==='wrist')p.lm[15].v=.1;if(dropout==='other-hand')p.lm[16].v=.1;if(dropout==='outside-radius')p.lm[15].x=500;}
  const r=g.sample(p,.04);if(i<240)assert.equal(r.action,null,'one or two circles cannot reload');
  if(r.action){action=r.action;break;}
 }
 assert.equal(action,'reload',`three circles tolerate ${dropout}, direction ${direction}`);
}
{
 const g=new DuelGestures(),p=player();
 for(let i=0;i<240;i++){const a=Math.sin(i*.15)*.9;p.lm[15]=point(150+80*Math.cos(a),150+80*Math.sin(a));assert.equal(g.sample(p,.04).action,null,'partial waving cannot reload');}
}
{
 const g=new DuelGestures(),p=player();p.lm[15]=point(235,150);p.lm[16]=point(165,150);
 assert(new Signals()._crossed(p.lm,100));assert.equal(advance(g,p,100).action,null,'X is reserved for pause');
}
console.log('Three-second shield, three circles, four swaps, tracking gaps, scale and X-pause checks passed.');

const fs=await import('node:fs');
const moduleURL=new URL('../games/fire-ice/fire-ice.js',import.meta.url);
let source=fs.readFileSync(moduleURL,'utf8').replace("import { say, hush } from '../../engine/voice.js';",'const say=()=>{}, hush=()=>{};');
source=source.replace(/from '([^']+)'/g,(_,rel)=>`from '${new URL(rel,moduleURL).href}'`).replaceAll('import.meta.url',JSON.stringify(moduleURL.href));
const {fireIce}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
const again={hidden:true};
const game=Object.assign(Object.create(fireIce),{duel:newDuel(),gestures:new DuelGestures(),hint:{},panel:{querySelector:()=>again}});
game._beginRound();const committed=game.opponentMove;
const input={state:'running',player:shieldPose(),hands:{}};
for(let i=0;i<59;i++)game.update(.05,input);
assert.equal(game.duel.round,0);game.update(.05,input);
assert.equal(game.duel.round,1);assert.equal(game.last.action,'shield');assert.equal(game.last.opponent,committed);assert.equal(game.phase,'reveal');
game.update(.5,input);assert.equal(game.duel.round,1,'reveal cannot accept extra moves');
game.update(1.6,input);assert.equal(game.phase,'ready');
for(let i=0;i<40;i++)game.update(.05,input);game.onPause();
assert.equal(game.gestures.hold,0);assert.equal(game.duel.round,1);
game.onResume();for(let i=0;i<40;i++)game.update(.05,input);assert.equal(game.duel.round,1,'pause discards partial exercise');
game.phase='reveal';game.anim=0;game.duel.winner=0;game.update(2.1,input);assert.equal(game.phase,'done');assert.equal(again.hidden,false);
const strokes=[];const ctx=new Proxy({},{get:(_,key)=>(...args)=>strokes.push([key,...args]),set:()=>true});
for(const action of ['ball','reload','shield'])game._drawMotionGuide(ctx,1200,800,action,600);
assert(strokes.some(c=>c[0]==='arc'),'all motion guides render without selecting an action');
const hit=Object.assign(Object.create(fireIce),{phase:'reveal',last:{outcome:'hit',by:0},anim:.79});
assert.equal(hit._impactTime(1),null);hit.anim=.85;assert(Math.abs(hit._impactTime(1)-.05)<1e-9);assert.equal(hit._impactTime(0),null);
for(const outcome of ['blocked','steam']){hit.last.outcome=outcome;assert.equal(hit._impactTime(1),null);}
console.log('Automatic exercise → committed opponent → reveal, pause reset, finish and guide rendering passed.');
