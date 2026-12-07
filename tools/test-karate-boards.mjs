import fs from 'node:fs';
import assert from 'node:assert/strict';
const url='data:text/javascript;base64,'+Buffer.from(fs.readFileSync('games/karate-boards/movement.js')).toString('base64');
const {boardBody,sideways,StrikeTracker}=await import(url);
const source=fs.readFileSync('games/karate-boards/karate-boards.js','utf8').replace("import { say } from '../../engine/voice.js';",'const say=()=>{};').replace("'./movement.js'",JSON.stringify(url))
  .replace("import { settings } from '../../engine/settings.js';",'const settings=globalThis.testSettings;');
globalThis.testSettings={distance:'far'}; // full body unless a check says otherwise
const {karateBoards:g}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
const lm=Array.from({length:33},()=>({x:640,y:450,v:1}));
const input={W:1000,H:650,player:{present:true,lm,metrics:{shouldersOk:true,scale:100,shoulderMid:{x:640,y:300},hipMid:{x:640,y:425}}},view:{vw:1280,vh:720},signals:{}};
function pose(profile=false){
 for(const [i,x,y] of [[0,profile?675:640,245],[11,profile?620:590,300],[12,profile?660:690,300],[13,620,330],[14,680,330],[15,620,335],[16,660,335],[23,625,425],[24,655,425],[25,625,515],[26,655,515],[27,625,600],[28,655,600]])Object.assign(lm[i],{x,y,v:1});
}
pose();const ref={x:640,y:300,scale:100,width:100,torso:125,footY:600};
assert.equal(sideways(boardBody(input),ref,1),false,'face on is not sideways');pose(true);assert.equal(sideways(boardBody(input),ref,1),true);assert.equal(sideways(boardBody(input),ref,-1),false,'must face target');
const high={kind:'punch',side:1,x:845,y:270,w:76,h:96};
function extendPunch(){lm[14]={x:730,y:318,v:1};lm[16]={x:795,y:335,v:1};}
let tracker=new StrikeTracker();tracker.update(boardBody(input),ref,high,.08);extendPunch();assert.equal(tracker.update(boardBody(input),ref,high,.08),'punch');assert.equal(tracker.update(boardBody(input),ref,high,.08),null,'holding cannot score');
pose(true);tracker=new StrikeTracker();tracker.update(boardBody(input),ref,high,.08);lm[16].v=0;tracker.update(boardBody(input),ref,high,.08);extendPunch();assert.equal(tracker.update(boardBody(input),ref,high,.08),null,'reappearance cannot strike');
pose(true);tracker=new StrikeTracker();tracker.update(boardBody(input),ref,high,.08);
for(let x=665;x<=795;x+=5){lm[16]={x,y:335,v:1};lm[14]={x:(660+x)/2,y:317.5,v:1};assert.equal(tracker.update(boardBody(input),ref,high,.1),null,'slow placement is not a strike');}
pose(true);const low={kind:'kick',side:1,x:845,y:440,w:76,h:96};tracker=new StrikeTracker();tracker.update(boardBody(input),ref,low,.08);lm[26]={x:730,y:488,v:1};lm[28]={x:795,y:521,v:1};assert.equal(tracker.update(boardBody(input),ref,low,.08),'kick');assert.equal(tracker.update(boardBody(input),ref,low,.08),null);
pose(true);tracker=new StrikeTracker();tracker.update(boardBody(input),ref,low,.08);extendPunch();assert.equal(tracker.update(boardBody(input),ref,low,.08),null,'hands cannot break low kick boards');
input.player.present=false;assert.equal(boardBody(input),null);tracker.update(null,ref,high,.08);input.player.present=true;
g.engine={input:{kidMode:false},finish:()=>{}};g.keys=new Set();g.panel={style:{}};g.results={style:{},querySelector:()=>({textContent:''})};g.onBlur=()=>{g.keys.clear();g.keyStrike=null;};g.dist='far';g.handsOnly=false;g.reset();
pose();for(let i=0;i<14;i++)g.update(.1,input);assert.equal(g.phase,'board');assert.equal(g.target.kind,'punch');
// A real tracked punch must not score until the sideways stance is held.
g.reference=ref;g.clock=0;tracker=null;g.strikes.reset();g.update(.08,input);extendPunch();g.update(.08,input);assert.equal(g.broken,0);
pose(true);g.strikes.reset();for(let i=0;i<5;i++)g.update(.08,input);extendPunch();g.update(.08,input);assert.equal(g.broken,1);assert.equal(g.phase,'celebrate');
// Complete both modes through documented keyboard controls, checking balanced targets and breaks.
for(const kid of [false,true]){
 pose();g.engine.input.kidMode=kid;g.handsOnly=false;g.reset();for(let i=0;i<14;i++)g.update(.1,input);let n=0,sawRest=false;
 while(g.phase!=='results' && n++<1000){
  if(g.phase==='rest')sawRest=true;
  g.keys.add('t');
  if(g.phase==='board' && g.clock===0 && g.sideGrace>0)g.keyStrike=g.target.kind;
  g.update(.1,input);
 }
 assert.equal(g.phase,'results');assert.equal(g.broken,kid?8:12);assert.equal(g.punches,g.kicks);assert.equal(sawRest,true);
}
// Hands only works with hidden feet and never requests kicks.
pose();lm[27].v=0;g.handsOnly=true;g.reset();for(let i=0;i<14;i++)g.update(.1,input);assert.equal(g.phase,'board');g.broken=1;g._newBoard();assert.equal(g.target.kind,'punch');
g.keys.add('t');g.keyStrike='kick';g.onPause();assert.equal(g.keys.size,0);assert.equal(g.keyStrike,null);assert.equal(g.sideGrace,0);
const noop=()=>{};const c=new Proxy({}, {get:(_,key)=>key==='createLinearGradient'?()=>({addColorStop:noop}):noop,set:()=>true});
for(const phase of ['setup','board','celebrate','rest','results']){g.phase=phase;g.render(c,input);}

// Peak extension and actual contact may land on different camera frames.
pose(true);tracker=new StrikeTracker();tracker.update(boardBody(input),ref,high,.1);
lm[16]={x:769,y:335,v:1};lm[14]={x:710,y:360,v:1};
assert.equal(tracker.update(boardBody(input),ref,high,.1),null);
lm[16]={x:774,y:335,v:1};lm[14]={x:715,y:317,v:1};
assert.equal(tracker.update(boardBody(input),ref,high,.1),'punch','slowing at contact still completes the strike');
// Sideways occlusion of the non-striking leg or middle joint must not block a kick.
pose(true);tracker=new StrikeTracker();tracker.update(boardBody(input),ref,low,.08);
lm[27].v=0;lm[26].v=.2;lm[28]={x:795,y:521,v:1};
assert.equal(tracker.update(boardBody(input),ref,low,.08),'kick','only the striking root and foot are needed');
// Hits made during the short board preview are not consumed before scoring opens.
pose(true);tracker=new StrikeTracker();tracker.update(boardBody(input),ref,high,.08,false);extendPunch();
assert.equal(tracker.update(boardBody(input),ref,high,.08,false),null);
assert.equal(tracker.update(boardBody(input),ref,high,.08,true),'punch');
assert.equal(tracker.update(boardBody(input),ref,high,.08,true),null);
// A fully retracted or expired strike cannot score on a later board touch.
pose(true);tracker=new StrikeTracker();tracker.update(boardBody(input),ref,high,.1);extendPunch();
tracker.update(boardBody(input),ref,high,.1,false);
for(let i=0;i<5;i++)assert.equal(tracker.update(boardBody(input),ref,high,.1,false),null);
assert.equal(tracker.update(boardBody(input),ref,high,.1,true),null);
// Integration: brief nose/shoulder jitter after establishing a stance is tolerated.
pose();g.handsOnly=false;g.engine.input.kidMode=false;g.reset();
for(let i=0;i<14;i++)g.update(.1,input);
pose(true);for(let i=0;i<4;i++)g.update(.1,input);assert.ok(g.sideGrace>0);
lm[0].v=0;lm[11].x=590;lm[12].x=690;g.update(.08,input);extendPunch();g.update(.08,input);
assert.equal(g.broken,1,'a temporary lost profile does not discard a good punch');
// Integration: losing the resting leg does not discard a valid tracked kick.
pose();g.reset();for(let i=0;i<14;i++)g.update(.1,input);g.broken=1;g._newBoard();
pose(true);for(let i=0;i<4;i++)g.update(.1,input);
lm[27].v=0;lm[26].v=.2;lm[28]={x:795,y:521,v:1};g.update(.08,input);
assert.equal(g.phase,'celebrate');assert.equal(g.kicks,1);
console.log('Passed karate regressions: stance, punch/kick cycles, delayed contact, occluded joints/resting leg, preview timing, duplicate rejection, full rounds, pause and rendering.');
// Close / Middle: picking a nearer distance switches to hands only (punch boards only), with no feet in view.
globalThis.testSettings.distance='mid';
for(const i of [25,26,27,28])lm[i].v=0;
pose();for(const i of [25,26,27,28])lm[i].v=0;g.update(.1,input);
assert.equal(g.handsOnly,true,'mid distance plays hands only');assert.equal(g.phase,'setup');
for(let i=0;i<14;i++)g.update(.1,input);assert.equal(g.phase,'board','setup passes without feet up close');
{let n=0,kinds=new Set();while(g.phase!=='results'&&n++<1000){if(g.target)kinds.add(g.target.kind);g.keys.add('t');if(g.phase==='board'&&g.clock===0&&g.sideGrace>0)g.keyStrike=g.target.kind;g.update(.1,input);}
 assert.equal(g.phase,'results');assert.deepEqual([...kinds],['punch'],'only punch boards up close');}
// Close: the shoulders fill much of the frame; setup still passes in the middle.
globalThis.testSettings.distance='near';g.dist='near';g.handsOnly=true;g.reset();
const big={...input,player:{...input.player,metrics:{...input.player.metrics,scale:420,shoulderMid:{x:640,y:300}}}};
pose();for(const i of [25,26,27,28])lm[i].v=0;lm[11].x=430;lm[12].x=850;
for(let i=0;i<14;i++)g.update(.1,big);assert.equal(g.phase,'board','close-up setup passes');
console.log('karate boards checks passed');

