import { say } from '../../engine/voice.js';
import { readBody, AlternatingMoves } from './movement.js';

const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const oval=(c,x,y,rx,ry,color)=>{c.fillStyle=color;c.beginPath();c.ellipse(x,y,rx,ry,0,0,Math.PI*2);c.fill();};
const box=(c,x,y,w,h,color,r=8)=>{c.fillStyle=color;c.beginPath();c.roundRect(x,y,w,h,r);c.fill();};
const text=(c,s,x,y,size,color='#fff5dc')=>{c.fillStyle=color;c.font=`800 ${size}px ui-rounded,system-ui,sans-serif`;c.textAlign='center';c.fillText(s,x,y);};
const CUES={
 drive:'March with high knees to drive the fire engine!',
 pickup:'Squat down to pick up the hose, then stand up!',
 spray:'Hold hands together. Sweep left and right to spray water!',
 climb:'Climb in place! Alternate a high reach and knee lift on each side!',
 rescue:'Reach both hands above your head to rescue the cat!',
 descend:'Bring the cat down! Keep alternating reaches and knee lifts!',
 rest:'Great rescue! Take a breath before the next call.',
};

export const firefighterRescue={
 title:'Firefighter Rescue',
 get drawsHands(){return ['running','grace'].includes(this.engine?.state) && this.phase!=='results';},
 start(engine){
  this.engine=engine;
  this.results=document.createElement('div');
  this.results.style.cssText='position:fixed;inset:0;display:none;align-items:center;justify-content:center;background:#183f52d9;text-align:center';
  this.results.innerHTML=`<div style="background:#fff5dc;color:#264459;border:6px solid #f6ba54;border-radius:32px;padding:28px;max-width:85vw"><h2>Rescue team heroes!</h2><p data-summary style="font-size:24px"></p><div style="display:flex;gap:16px;justify-content:center;flex-wrap:wrap"><button class="ma-btn" data-hover data-say="Rescue again">Rescue again</button><button class="ma-btn" data-hover data-say="Main menu">Main menu</button></div></div>`;
  const [again,menu]=this.results.querySelectorAll('button');again.addEventListener('click',()=>this.reset());menu.addEventListener('click',()=>engine.toMenu());
  engine.ui.gameLayer.appendChild(this.results);
  this.onKey=e=>{
   if(!['running','grace'].includes(engine.state) || this.phase==='results' || e.target.closest?.('input,select,textarea'))return;
   const k=e.key.toLowerCase();if(k!==' ' && k!=='m')return;
   e.preventDefault();if(!e.repeat)this.keyRep=true;this.keyHold=true;
  };
  this.onUp=e=>{if([' ','m'].includes(e.key.toLowerCase()))this.keyHold=false;};
  this.onBlur=()=>{this.keyHold=false;this.keyRep=false;};
  addEventListener('keydown',this.onKey);addEventListener('keyup',this.onUp);addEventListener('blur',this.onBlur);
  this.reset();
 },
 stop(){removeEventListener('keydown',this.onKey);removeEventListener('keyup',this.onUp);removeEventListener('blur',this.onBlur);this.results?.remove();},
 onPause(){this.onBlur();this.hold=0;this.sweepHold=0;this.tracker=new AlternatingMoves();},
 onResume(){if(CUES[this.phase])say(CUES[this.phase],{force:true});},
 reset(){
  this.kid=!!this.engine.input?.kidMode;this.missions=this.kid?2:3;this.mission=0;
  this.saved=0;this.moves=0;this.time=0;this.anim=0;this.praise=0;this.body=null;
  this.keyHold=false;this.keyRep=false;this.results.style.display='none';this._phase('drive');
 },
 _phase(phase){
  this.phase=phase;this.count=0;this.hold=0;this.sweepHold=0;this.phaseTime=0;this.cooldown=.7;
  this.tracker=new AlternatingMoves();this.squatSeen=false;this.spraySide=-1;this.aim=0;this.fallbackSaid=false;
  this.need=({drive:this.kid?6:12,pickup:1,spray:this.kid?4:6,climb:this.kid?4:8,rescue:1,descend:this.kid?3:6,rest:1})[phase] || 1;
  this.message=CUES[phase] || '';this.keyRep=false;this.keyHold=false;
  if(this.message)say(this.message,{force:true});
 },
 _rep(){this.count++;this.moves++;this.praise=.45;},
 _finish(){
  this.phase='results';this.results.querySelector('[data-summary]').textContent=`${this.saved} cats rescued · ${this.moves} exercise moves · Great teamwork!`;
  this.results.style.display='flex';say(`All safe! You rescued ${this.saved} cats! Great teamwork!`,{force:true});
 },
 update(dt,input){
  if(this.phase==='results')return;
  this.time+=dt;this.anim+=dt;this.phaseTime+=dt;this.cooldown=Math.max(0,this.cooldown-dt);this.praise=Math.max(0,this.praise-dt);
  this.body=readBody(input);
  const key=this.keyRep;this.keyRep=false;
  if(this.phase==='rest'){
   if(this.phaseTime>5){this.mission++;if(this.mission>=this.missions)this._finish();else this._phase('drive');}return;
  }
  if(this.cooldown>0)return;
  const b=this.body;
  if(['drive','climb','descend'].includes(this.phase)){
   if(b && !b.legs && !this.fallbackSaid){this.fallbackSaid=true;this.message='Legs out of view? Alternate big overhead reaches!';say(this.message,{force:true});}
   if(key || this.tracker.update(b,this.phase!=='drive'))this._rep();
  }else if(this.phase==='pickup'){
   if(key){this.squatSeen=true;this._rep();}
   else if(b && input.signals?.squatting)this.squatSeen=true;
   else if(this.squatSeen && b && !input.signals?.squatting)this._rep();
  }else if(this.phase==='spray'){
   this.aim=b?.aim ?? 0;
   const hit=b?.aim!=null && (this.spraySide<0?b.aim<-.5:b.aim>.5);
   this.sweepHold=hit?this.sweepHold+dt:0;
   if(key || this.sweepHold>.2){this._rep();this.spraySide*=-1;this.sweepHold=0;}
  }else if(this.phase==='rescue'){
   this.hold=b?.overhead || this.keyHold ? this.hold+dt:0;
   if(this.hold>=(this.kid ? 0.65 : 1))this._rep();
  }
  if(this.count>=this.need){
   const next={drive:'pickup',pickup:'spray',spray:'climb',climb:'rescue',rescue:'descend',descend:'rest'}[this.phase];
   if(this.phase==='descend')this.saved++;
   this._phase(next);
  }
 },
 _cat(c,x,y,color='#eda15e'){
  oval(c,x,y,22,19,color);c.fillStyle=color;c.beginPath();c.moveTo(x-20,y-6);c.lineTo(x-20,y-28);c.lineTo(x-5,y-16);c.moveTo(x+20,y-6);c.lineTo(x+20,y-28);c.lineTo(x+5,y-16);c.fill();
  oval(c,x-8,y-3,2.5,3,'#314657');oval(c,x+8,y-3,2.5,3,'#314657');oval(c,x,y+5,3,2,'#f6c1ae');
 },
 _firefighter(c,x,y,climb=false,carrying=false){
  const swing=Math.sin(this.anim*5)*15;const side=this.tracker.last===0?-1:1;
  c.save();c.translate(x,y);c.lineCap='round';c.lineWidth=13;c.strokeStyle='#efc35e';
  for(const s of [-1,1]){
   c.beginPath();c.moveTo(s*13,-29);c.lineTo(s*18,-7-(climb && s===side?18:0));c.lineTo(s*24,0);c.stroke();
   c.beginPath();c.moveTo(s*19,-64);c.lineTo(s*37,-50-(climb && s===side?54:swing*s));c.stroke();
  }
  box(c,-25,-72,50,48,'#f0be4d',9);box(c,-25,-43,50,7,'#f8f5ce',0);
  oval(c,0,-93,22,23,'#eac6a3');box(c,-30,-116,60,13,'#e84b43',5);oval(c,0,-116,22,17,'#e84b43');
  oval(c,-7,-96,2,3,'#294759');oval(c,7,-96,2,3,'#294759');
  if(carrying)this._cat(c,9,-48);c.restore();
 },
 render(c,{W,H}){
  c.save();c.scale(W/1000,H/650);
  const sky=c.createLinearGradient(0,0,0,650);sky.addColorStop(0,'#20465f');sky.addColorStop(1,'#a7d6dc');c.fillStyle=sky;c.fillRect(0,0,1000,650);
  oval(c,110,196,46,46,'#ffedb0');
  const driving=this.phase==='drive';const progress=clamp(this.count/this.need,0,1);
  const scroll=driving?progress*300:300;
  for(let i=-1;i<7;i++){const x=i*210-scroll%210;box(c,x,290-(i%3)*25,165,245,'#638b9a');for(let r=0;r<3;r++)for(let k=0;k<3;k++)box(c,x+17+k*46,320+r*54,23,30,'#c3e1dc',3);}
  box(c,0,518,1000,132,'#557886',0);box(c,0,516,1000,10,'#b4d6d7',0);
  for(let x=-100;x<1100;x+=180)box(c,x-(driving?progress*600%180:0),595,95,6,'#e9e6bd',0);
  // The rescue building and three separate fire windows.
  box(c,590,202,320,316,'#e7b08d');box(c,574,192,352,22,'#f6cf9c');
  const fires= ['drive','pickup','spray'].includes(this.phase);
  for(let i=0;i<3;i++){
   box(c,622+i*91,303,64,86,'#355466');
   if(fires && (this.phase!=='spray' || i>=Math.floor(progress*3))){
    for(let j=0;j<3;j++){const x=638+i*91+j*15,y=366;const flicker=Math.sin(this.anim*7+i+j)*8;
     c.fillStyle='#f89848';c.beginPath();c.moveTo(x-12,y);c.quadraticCurveTo(x-22,y-30,x+flicker,y-58);c.quadraticCurveTo(x+25,y-25,x+12,y);c.fill();oval(c,x,y-11,7,15,'#ffde76');}
   }
  }
  const rescued=['descend','rest','results'].includes(this.phase);
  box(c,715,231,70,59,'#355466');if(!rescued)this._cat(c,750,270,['#eda15e','#d3dce5','#f0c278'][this.mission%3]);
  // Fire engine, lights and hose reel.
  c.save();c.translate(driving?-230+progress*430:160,0);
  box(c,0,425,292,105,'#dc514c',14);box(c,195,395,97,95,'#e66553');box(c,213,410,61,43,'#bbebef');
  box(c,25,447,134,57,'#f1b76c');oval(c,92,475,23,23,'#f6e0a8');oval(c,92,475,14,14,'#ae5148');
  box(c,17,518,274,12,'#c3dae0');for(const x of [57,242]){oval(c,x,533,29,29,'#2b4353');oval(c,x,533,15,15,'#b7d2d8');}
  box(c,205,385,30,12,Math.sin(this.anim*8)>0?'#fff2b1':'#8fd4ee',4);
  c.restore();
  const ladder=['climb','rescue','descend','rest','results'].includes(this.phase);
  if(ladder){
   c.save();c.strokeStyle='#e9e2bd';c.lineWidth=8;
   for(const x of [649,699]){c.beginPath();c.moveTo(x,524);c.lineTo(x+64,273);c.stroke();}
   for(let i=0;i<11;i++){const y=515-i*23,x=651+(515-y)*.255;c.beginPath();c.moveTo(x,y);c.lineTo(x+48,y);c.stroke();}c.restore();
   let height=this.phase==='climb'?progress:this.phase==='descend'?1-progress:this.phase==='rescue'?1:0;
   this._firefighter(c,674+height*64,522-height*235,['climb','descend'].includes(this.phase),this.phase==='descend');
  } else if(!driving){
   this._firefighter(c,490,this.phase==='pickup'&&this.squatSeen?545:520);
   c.strokeStyle='#e8c481';c.lineWidth=9;c.lineCap='round';c.beginPath();c.moveTo(292,488);c.quadraticCurveTo(375,548,512,468);c.stroke();
   if(this.phase==='spray'){
    const tx=750+clamp(this.aim,-1,1)*115;
    c.strokeStyle='#ffe1a0';c.lineWidth=4;c.beginPath();c.arc(this.spraySide<0?650:840,343,31,0,Math.PI*2);c.stroke();
    c.save();c.strokeStyle='#a7ecff';c.lineWidth=9;c.globalAlpha=.75;c.beginPath();c.moveTo(520,462);c.quadraticCurveTo(590,270,tx,342);c.stroke();
    for(let i=0;i<14;i++)oval(c,tx+Math.sin(i*7+this.anim*8)*28,322+(i*13+this.anim*100)%70,3,6,'#d5f8ff');c.restore();
    text(c,this.spraySide<0?'SWEEP LEFT':'SWEEP RIGHT',745,420,21,'#fff6cf');
   }
  }
  if(this.phase==='rest' || this.phase==='results')for(let i=0;i<this.saved;i++)this._cat(c,545+i*68,504,['#eda15e','#d3dce5','#f0c278'][i%3]);
  // A simple exercise guide mirrors the movement currently requested.
  box(c,35,235,195,161,'#244b60',20);
  text(c,'YOUR MOVE',132,262,17,'#ccecf1');
  c.save();c.translate(132,365);c.strokeStyle='#ffe1a0';c.lineWidth=9;c.lineCap='round';
  const t=this.anim*3,s=Math.sin(t)>0?1:-1;
  const reach=['climb','rescue','descend'].includes(this.phase),squat=this.phase==='pickup';
  const headY=squat?-40+Math.sin(t)*9:-75;
  oval(c,0,headY,12,12,'#ffe1a0');
  c.beginPath();c.moveTo(0,headY+18);c.lineTo(0,-25);
  for(const side of [-1,1]){
   c.moveTo(0,headY+26);c.lineTo(side*31,reach?(this.phase==='rescue'||side===s?headY-15:headY+44):this.phase==='spray'?headY+15+Math.sin(t)*side*15:headY+45);
   c.moveTo(0,-25);c.lineTo(side*19,(['drive','climb','descend'].includes(this.phase)&&side===s)?-35:0);c.lineTo(side*26,3);
  }c.stroke();c.restore();
  text(c,'FIREFIGHTER RESCUE',500,44,32);
  text(c,`CALL ${Math.min(this.mission+1,this.missions)} / ${this.missions}  ·  ${this.saved} CATS SAFE`,500,80,21,'#ccecf1');
  box(c,300,98,400,8,'#183b50');box(c,300,98,Math.max(1,400*(this.phase==='rescue'?clamp(this.hold/(this.kid ? 0.65 : 1),0,1):progress)),8,'#ffd478');
  // Long movement cues wrap at word boundaries to stay inside the play area.
  const words=this.message.split(' ');let lines=[''];
  for(const word of words){const i=lines.length-1;if((lines[i]+' '+word).length>57)lines.push(word);else lines[i]+=(lines[i]?' ':'')+word;}
  lines.forEach((line,i)=>text(c,line,500,144+i*29,23));
  if(this.praise>0)text(c,'Great move!',350,350-this.praise*30,25,'#ffe1a0');
  const counter=['drive','spray','climb','descend'].includes(this.phase)?`${this.count} / ${this.need} moves` : this.phase==='rest'?'Take a breath!':this.phase==='pickup'?'Squat, then stand':this.phase==='rescue'?'Reach up and hold!':'';
  text(c,counter,500,577,24);
  text(c,'Keyboard: Space or M = one move; hold to reach',500,623,17,'#d9edf1');
  c.restore();
 },
};
