// Karate Boards. At Close (laptop) or Middle (waist up) the feet aren't in view, so it plays hands
// only from the start (punches, no kicks); at Far the Hands only button still switches to it.
import { say } from '../../engine/voice.js';
import { settings } from '../../engine/settings.js';
import { boardBody, sideways, StrikeTracker } from './movement.js';

const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const oval=(c,x,y,rx,ry,color)=>{c.fillStyle=color;c.beginPath();c.ellipse(x,y,rx,ry,0,0,Math.PI*2);c.fill();};
const box=(c,x,y,w,h,color,r=8)=>{c.fillStyle=color;c.beginPath();c.roundRect(x,y,w,h,r);c.fill();};
const text=(c,s,x,y,size,color='#fff3d8')=>{c.fillStyle=color;c.font=`800 ${size}px ui-rounded,system-ui,sans-serif`;c.textAlign='center';c.fillText(s,x,y);};
const LIMBS=[[11,12],[11,23],[12,24],[23,24],[11,13],[13,15],[12,14],[14,16],[23,25],[25,27],[24,26],[26,28]];

export const karateBoards={
 title:'Karate Boards',
 get drawsHands(){return ['running','grace'].includes(this.engine?.state)&&this.phase!=='results'&&this.phase!=='setup';},
 start(engine){
  this.engine=engine;engine.ui.prompt(null);this.keys=new Set();
  this.panel=document.createElement('div');
  this.panel.style.cssText='position:fixed;left:0;right:0;bottom:18px;display:flex;gap:16px;justify-content:center;flex-wrap:wrap';
  this.panel.innerHTML='<button class="ma-btn" data-hover data-say="Hands only">Hands only</button><button class="ma-btn" data-hover data-say="Check my spot">My spot</button>';
  const [hands,spot]=this.panel.querySelectorAll('button');
  hands.addEventListener('click',()=>{this.handsOnly=true;this._setupReset();});spot.addEventListener('click',()=>{this._setupReset();engine.recalibrate();});
  engine.ui.gameLayer.appendChild(this.panel);
  this.onKey=e=>{
   if(!['running','grace'].includes(engine.state)||this.phase==='results'||e.target.closest?.('input,select,textarea'))return;
   const k=e.key.toLowerCase();if(!['t',' ','k'].includes(k)||(engine.sim&&k!==' '))return; // ?sim=1: T and K turn and kick the pretend bodye.preventDefault();this.keys.add(k);
   if(!e.repeat){if(k===' ')this.keyStrike='punch';if(k==='k')this.keyStrike='kick';}
  };
  this.onUp=e=>this.keys.delete(e.key.toLowerCase());this.onBlur=()=>{this.keys.clear();this.keyStrike=null;};
  addEventListener('keydown',this.onKey);addEventListener('keyup',this.onUp);addEventListener('blur',this.onBlur);
  this.dist=settings.distance;this.handsOnly=this.dist!=='far';this.reset();
 },
 stop(){removeEventListener('keydown',this.onKey);removeEventListener('keyup',this.onUp);removeEventListener('blur',this.onBlur);this.panel?.remove();},
 onPause(){this.onBlur();this.strikes.reset();this.stance=0;this.sideGrace=0;this.facingAway=0;},
 onResume(){this.engine.ui.prompt(null);say(this.message,{force:true});},
 reset(){
  this.kid=!!this.engine.input?.kidMode;this.total=this.kid?8:12;
  this.broken=0;this.punches=0;this.kicks=0;this.time=0;this.parts=[];this.pop=0;this.target=null;this.body=null;
  this.strikes=new StrikeTracker();this.engine.finish(null);this.onBlur();this._setupReset();
 },
 _setupReset(){
  this.phase='setup';this.setupTime=0;this.reference=null;this.target=null;this.stance=0;this.sideGrace=0;this.facingAway=0;
  this.strikes?.reset();this.panel.style.display='flex';const hb=this.panel.querySelector?.('button');if(hb)hb.style.display=this.handsOnly?'none':'';this.message=this.handsOnly?'Face the camera to check your stance.':'Face the camera. Stand where your whole body is visible.';
  say(this.handsOnly?'Hands-only training. Face the camera to check your stance.':this.message,{force:true});
 },
 _newBoard(){
  const index=this.broken;
  // Two boards per side create a punch/kick pair, then make the player turn.
  const side=Math.floor(index/2)%2?-1:1;
  const kind=this.handsOnly || index%2===0?'punch':'kick';
  this.target={side,kind,x:500+side*(this.kid?285:345),y:kind==='punch'?270:440,w:this.kid?94:76,h:this.kid?118:96,kid:this.kid};
  this.phase='board';this.clock=.25;this.stance=0;this.sideGrace=0;this.facingAway=0;this.strikes.reset();
  this.message=`Turn ${side<0?'LEFT':'RIGHT'} — ${kind==='punch'?'PUNCH the high board!':'KICK the low board!'}`;
  say(this.message,{force:true});
 },
 _break(){
  const b=this.target;this.broken++;if(b.kind==='punch')this.punches++;else this.kicks++;
  this.parts=Array.from({length:12},(_,i)=>({x:b.x,y:b.y+(Math.random()-.5)*b.h,vx:(Math.random()-.5)*270,vy:-80-Math.random()*200,spin:(Math.random()-.5)*8,a:0,life:1.1,w:10+Math.random()*24}));
  this.pop=.8;this.phase='celebrate';this.clock=1.6;this.message='CRACK! Great strike!';
  say(this.broken%4===0?`${this.broken} boards! Great training!`:'Great strike!',{force:true});
 },
 _finish(){
  this.phase='results';this.target=null;this.message='Training complete!';
  this.engine.finish({title:'Great training!',line:`${this.broken} boards broken · ${this.punches} punches · ${this.kicks} kicks`,stars:this.broken,
   say:`Well done! You broke ${this.broken} boards!`,again:{label:'Train again',onClick:()=>this.reset()}});
 },
 update(dt,input){
  if(this.phase==='results')return;
  // Picked a different distance mid-game: up close is hands only, far is full body again.
  if(settings.distance!==this.dist){this.dist=settings.distance;this.handsOnly=this.dist!=='far';this.reset();return;}
  this.time+=dt;this.pop=Math.max(0,this.pop-dt);this.body=boardBody(input);
  for(const p of this.parts){p.x+=p.vx*dt;p.y+=p.vy*dt;p.vy+=480*dt;p.a+=p.spin*dt;p.life-=dt;}this.parts=this.parts.filter(p=>p.life>0);
  const key=this.keyStrike;this.keyStrike=null;
  if(this.phase==='setup'){
   const b=this.body;
   const valid=b && b.seen(0) && (b.feet || this.handsOnly);
   if(!valid){this.setupTime=0;this.message=b?'Keep your head and feet in view, or choose Hands only.':'Step into view and face the camera.';return;}
   // Up close the shoulders are a big part of the frame, so the margin is capped at 30% of it.
   const margin=Math.min(b.m.scale*1.8,input.view.vw*.3);
   if(b.m.shoulderMid.x<margin || b.m.shoulderMid.x>input.view.vw-margin){
    this.setupTime=0;this.message='Move toward the middle so both boards stay in reach.';return;
   }
   // Holding a face-on view briefly establishes a fixed scale, not a baseline that follows turns.
   const width=Math.abs(b.lm[11].x-b.lm[12].x);
   const faceOn=width>b.m.scale*.75 && (!b.seen(0)||Math.abs(b.lm[0].x-b.m.shoulderMid.x)<b.m.scale*.35);
   if(!faceOn){this.setupTime=0;this.message='Face the camera first, with both shoulders visible.';return;}
   this.message='Face the camera. Hold still to check your stance.';this.setupTime+=dt;
   this.reference={x:b.m.shoulderMid.x,y:b.m.shoulderMid.y,scale:b.m.scale,width,torso:b.torso,footY:b.feet?Math.max(b.lm[27].y,b.lm[28].y):b.m.shoulderMid.y+b.m.scale*3};
   if(this.setupTime>1.25){this.panel.style.display='none';this._newBoard();}return;
  }
  if(this.phase==='celebrate'){
   this.clock-=dt;if(this.clock<=0){if(this.broken>=this.total)this._finish();else if(this.broken===Math.floor(this.total/2)){this.phase='rest';this.clock=4;this.message='Great work! Shake out your arms and legs.';say(this.message,{force:true});}else this._newBoard();}return;
  }
  if(this.phase==='rest'){this.clock-=dt;if(this.clock<=0)this._newBoard();return;}
  const b=this.target;
  this.clock=Math.max(0,this.clock-dt);
  const turned=sideways(this.body,this.reference,b.side)||this.keys.has('t');
  this.stance=turned?Math.min(.22,this.stance+dt):Math.max(0,this.stance-dt);
  if(this.stance>=.18)this.sideGrace=1;
  // Retain an established stance through shoulder/nose jitter during a strike.
  // Turning clearly away or losing the body requires setting the stance again.
  const opposite=this.body?.seen(0) && b.side*(this.body.lm[0].x-this.body.m.shoulderMid.x)<-this.reference.scale*.15;
  const front=this.body && Math.abs(this.body.lm[11].x-this.body.lm[12].x)>this.reference.width*.96;
  this.facingAway=(opposite||front)&&!this.keys.has('t')?this.facingAway+dt:0;
  if(!this.body || this.facingAway>(opposite ? 0.25 : 0.75)){this.sideGrace=0;this.stance=0;}
  const canScore=this.clock===0 && this.sideGrace>0;
  const strike=this.strikes.update(this.body,this.reference,b,dt,canScore);
  this.feetMissing=b.kind==='kick' && ![0,1].some(s=>this.body?.seen(23+s)&&this.body?.seen(27+s));
  const cue=`Turn ${b.side<0?'LEFT':'RIGHT'} — ${b.kind==='punch'?'PUNCH the high board!':'KICK the low board!'}`;
  this.message=this.feetMissing&&!this.keys.has('t')?'Step back so the camera can see your kicking foot.':cue;
  if(this.feetMissing&&!this.keys.has('t'))return;
  if(canScore && (strike || key===b.kind))this._break();
 },
 _holder(c,side,board){
  c.save();c.translate(side<0?28:972,470);c.scale(side<0?1:-1,1);
  c.strokeStyle='#f0e8d0';c.lineWidth=20;c.lineCap='round';
  c.beginPath();c.moveTo(0,-37);c.lineTo(-17,33);c.moveTo(8,-37);c.lineTo(31,33);c.stroke();
  box(c,-32,-124,65,92,'#f8f0dc',12);box(c,-32,-60,65,10,'#466f84',0);oval(c,0,-151,27,29,'#dbb18c');
  box(c,-26,-169,52,8,'#dd7868',3);oval(c,12,-151,3,3,'#31475a');
  const by=board?board.y-470:-65;const bx=board?Math.abs(board.x-(side<0?28:972)):50;
  c.strokeStyle='#dbb18c';c.lineWidth=13;
  for(const dy of [-30,30]){c.beginPath();c.moveTo(16,-104);c.lineTo(bx-26,by+dy);c.stroke();oval(c,bx-26,by+dy,11,10,'#dbb18c');}
  c.restore();
 },
 _avatar(c){
  const b=this.body,r=this.reference;if(!b||!r)return;
  const p=i=>({x:500+(b.lm[i].x-r.x)/r.scale*220,y:240+(b.lm[i].y-r.y)/r.scale*90});
  c.save();c.lineCap='round';c.lineJoin='round';c.strokeStyle='#e7f0ef';c.lineWidth=19;
  for(const [a,d] of LIMBS){if(!b.seen(a)||!b.seen(d))continue;const x=p(a),y=p(d);c.beginPath();c.moveTo(x.x,x.y);c.lineTo(y.x,y.y);c.stroke();}
  if([11,12,23,24].every(b.seen)){const points=[11,12,24,23].map(p);c.fillStyle='#d4e4e6';c.beginPath();points.forEach((q,i)=>i?c.lineTo(q.x,q.y):c.moveTo(q.x,q.y));c.closePath();c.fill();const a=p(23),d=p(24);c.strokeStyle='#dc8a61';c.lineWidth=12;c.beginPath();c.moveTo(a.x,a.y);c.lineTo(d.x,d.y);c.stroke();}
  for(const i of [15,16])if(b.seen(i)){const q=p(i);oval(c,q.x,q.y,16,13,'#f0c8a4');}
  for(const i of [27,28])if(b.seen(i)){const q=p(i);oval(c,q.x,q.y,18,10,'#3d647a');}
  if(b.seen(0)){const q=p(0);oval(c,q.x,q.y,24,25,'#f0c8a4');box(c,q.x-26,q.y-17,52,7,'#dd7868',3);}
  c.restore();
 },
 render(c,{W,H}){
  c.save();c.scale(W/1000,H/650);
  const bg=c.createLinearGradient(0,0,0,650);bg.addColorStop(0,'#24475e');bg.addColorStop(1,'#6a9298');c.fillStyle=bg;c.fillRect(0,0,1000,650);
  // Shoji panels, warm dojo floor and alternating training mats.
  box(c,85,210,830,310,'#88a8a9',0);
  c.strokeStyle='#486f7a';c.lineWidth=7;
  for(let x=95;x<920;x+=92){c.beginPath();c.moveTo(x,210);c.lineTo(x,520);c.stroke();}
  for(let y=220;y<520;y+=65){c.beginPath();c.moveTo(85,y);c.lineTo(915,y);c.stroke();}
  box(c,0,518,1000,132,'#b89d7b',0);
  c.fillStyle='#658d87';c.beginPath();c.moveTo(200,520);c.lineTo(800,520);c.lineTo(920,650);c.lineTo(80,650);c.closePath();c.fill();
  c.strokeStyle='#9bb8a1';c.lineWidth=3;for(let x=200;x<=800;x+=150){c.beginPath();c.moveTo(x,520);c.lineTo(500+(x-500)*1.4,650);c.stroke();}
  if(this.phase!=='setup'){
   this._holder(c,-1,this.target?.side===-1?this.target:null);this._holder(c,1,this.target?.side===1?this.target:null);
   this._avatar(c);
   const b=this.target;
   if(b && this.phase==='board'){
    c.save();c.shadowColor='#ffd797';c.shadowBlur=18;
    box(c,b.x-b.w/2,b.y-b.h/2,b.w,b.h,'#d5a06a',6);c.restore();
    box(c,b.x-b.w/2+8,b.y-b.h/2+5,10,b.h-10,'#edc28d',3);
    c.strokeStyle='#9c6b44';c.lineWidth=2;for(let i=0;i<4;i++){c.beginPath();c.moveTo(b.x-b.w/2+24+i*10,b.y-b.h/2+9);c.lineTo(b.x-b.w/2+20+i*10,b.y+b.h/2-9);c.stroke();}
    text(c,b.kind==='punch'?'PUNCH':'KICK',b.x,b.y-b.h/2-17,20,'#ffe0aa');
    text(c,this.sideGrace>0?'STANCE READY':'TURN SIDEWAYS',500,563,19,this.sideGrace>0?'#cdf5bf':'#ffda9d');
   }
  }else{
   // Face-camera setup guide.
   c.save();c.strokeStyle='#dae8e3';c.lineWidth=15;c.lineCap='round';oval(c,500,259,25,27,'#dae8e3');
   c.beginPath();c.moveTo(500,298);c.lineTo(500,412);c.moveTo(450,313);c.lineTo(550,313);c.moveTo(450,313);c.lineTo(425,394);c.moveTo(550,313);c.lineTo(575,394);c.moveTo(500,412);c.lineTo(462,513);c.moveTo(500,412);c.lineTo(538,513);c.stroke();c.restore();
   text(c,this.handsOnly?'HANDS-ONLY TRAINING':'WHOLE-BODY TRAINING',500,222,22,'#d6ede5');
  }
  for(const p of this.parts){c.save();c.globalAlpha=Math.max(0,p.life);c.translate(p.x,p.y);c.rotate(p.a);box(c,-p.w/2,-7,p.w,14,'#e6b67d',2);c.restore();}
  text(c,'KARATE BOARDS',500,45,34);text(c,`${this.broken} / ${this.total} BOARDS  ·  ${this.punches} PUNCHES  ·  ${this.kicks} KICKS`,500,83,20,'#d5ece7');
  const words=this.message.split(' '),lines=[''];for(const word of words){const i=lines.length-1;if((lines[i]+' '+word).length>64)lines.push(word);else lines[i]+=(lines[i]?' ':'')+word;}lines.forEach((s,i)=>text(c,s,500,132+i*28,23));
  if(this.pop>0)text(c,'CRACK!',this.target.x,this.target.y-70-(.8-this.pop)*50,36,'#ffdf9e');
  if(this.phase==='board')text(c,'Pull back between strikes. Use a controlled punch or kick.',500,595,18);
  if(this.phase!=='setup'&&this.engine.sim)text(c,'Keyboard: hold T for sideways stance · Space punch · K kick',500,622,16,'#f6efd9');
  c.restore();
 },
};
