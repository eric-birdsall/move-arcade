import { say } from '../../engine/voice.js';
import { saveResult, topScores } from '../../engine/storage.js';

const clamp = (v,a,b) => Math.max(a,Math.min(b,v));
const oval = (c,x,y,rx,ry,color) => { c.fillStyle=color;c.beginPath();c.ellipse(x,y,rx,ry,0,0,Math.PI*2);c.fill(); };
function label(c,s,x,y,size=22,color='#183f59') { c.fillStyle=color;c.font=`800 ${size}px ui-rounded, system-ui, sans-serif`;c.textAlign='center';c.fillText(s,x,y); }
function block(c,x,y,w,h) { c.fillStyle='#c9e7f1';c.beginPath();c.roundRect(x,y,w,h,12);c.fill();c.fillStyle='#f6fdff';c.beginPath();c.roundRect(x+3,y+2,w-6,12,6);c.fill(); }

export const snowballFight = {
  title:'Snowball Fight',
  start(engine) {
    this.engine=engine;
    this.results=document.createElement('div');
    this.results.style.cssText='position:fixed;inset:0;display:none;align-items:center;justify-content:center;background:#173c58bb;text-align:center;color:#173c58';
    this.results.innerHTML='<div style="background:#f0fbff;border:4px solid #94dce8;border-radius:28px;padding:32px;max-width:85vw"><h2>Snow much fun!</h2><p data-summary style="font-size:24px"></p><div style="display:flex;gap:18px;justify-content:center;flex-wrap:wrap"><button class="ma-btn" data-hover data-say="Play again">Play again</button><button class="ma-btn" data-hover data-say="Main menu">Main menu</button></div></div>';
    const [again,menu]=this.results.querySelectorAll('button');
    again.onclick=()=>this.reset();menu.onclick=()=>engine.toMenu();engine.ui.gameLayer.appendChild(this.results);this.reset();
  },
  reset() {
    this.kid=!!this.engine.input?.kidMode;this.time=0;this.remaining=60;this.score=0;this.hits=0;this.blocks=0;
    this.phase='ready';this.clock=4;this.enemyX=500;this.enemyBall=null;this.balls=[];this.particles=[];
    this.held={left:null,right:null};this.scoops={left:0,right:0};this.crouch=false;this.flash=0;this.message='Scoop a snowball. Stand, aim, and release!';
    this.results.style.display='none';
    say('Snowball fight! Crouch behind your snow wall to stay safe. Grab a snowball from either pile. Stand up, aim your hand at your opponent, and open it to throw. Without hand shapes, scoop then swing up!',{force:true});
  },
  stop(){this.results?.remove();},
  onPause(){this.held={left:null,right:null};this.scoops={left:0,right:0};if(this.phase!=='results'){this.enemyBall=null;this.phase='ready';this.clock=2;}},
  burst(x,y,color='#fff',count=20){for(let i=0;i<count;i++)this.particles.push({x,y,vx:(Math.random()-.5)*240,vy:-40-Math.random()*180,life:1,color});},
  feedback(message){this.message=message;this.flash=1.4;},
  finish(){
    this.phase='results';this.held={left:null,right:null};this.enemyBall=null;
    saveResult('snowball-fight',{score:this.score,stars:this.score>=12?3:this.score>=6?2:1,duration:this.time},this.kid);
    this.results.querySelector('[data-summary]').textContent=`${this.score} hits · ${this.blocks} blocked · ${this.hits} splats taken · Best: ${topScores('snowball-fight',this.kid)[0]?.score || 0}`;
    this.results.style.display='flex';say(`Great snowball fight! You landed ${this.score} hits and blocked ${this.blocks} snowballs.`,{force:true});
  },
  update(dt,input){
    if(this.phase==='results')return;
    this.time+=dt;this.flash=Math.max(0,this.flash-dt);this.crouch=!!input.player?.present && !!input.signals?.squatting;
    for(const p of this.particles){p.x+=p.vx*dt;p.y+=p.vy*dt;p.vy+=320*dt;p.life-=dt;}this.particles=this.particles.filter(p=>p.life>0);
    if(input.player?.present===false)return;
    if(this.phase!=='ready')this.remaining=Math.max(0,this.remaining-dt);
    if(this.remaining<=0){this.finish();return;}
    for(const side of ['left','right']){
      const h=input.hands?.[side];
      if(!h?.visible){this.held[side]=null;this.scoops[side]=0;continue;}
      const x=h.x/input.W*1000,y=h.y/input.H*650;
      const inPile=Math.hypot((x-(side==='left'?240:760))/115,(y-520)/85)<1;
      this.scoops[side]=inPile?this.scoops[side]+dt:0;
      if(!this.held[side] && inPile && (input.gripOn?h.grab || h.grip==='fist':this.scoops[side]>.25)){
        this.held[side]={age:0,x,y,lifted:false};this.feedback('Snowball ready! Stand and release toward your opponent.');
      }
      const held=this.held[side];if(!held)continue;
      held.age+=dt;held.x=x;held.y=y;if(y<430)held.lifted=true;
      const release=input.gripOn?h.release:held.lifted && h.vy/input.H<-.45;
      if(release && held.age>.12){
        if(this.crouch){this.feedback('Stand up to throw over your wall!');if(input.gripOn)this.held[side]=null;}
        else {
          this.balls.push({x,y,targetX:clamp(x,125,875),p:0});this.held[side]=null;this.scoops[side]=0;
        }
      }
    }
    for(const b of this.balls){b.p+=dt/.55;if(b.p>=1){
      const exposed=['windup','flight','recover'].includes(this.phase);
      if(exposed && Math.abs(b.targetX-this.enemyX)<(this.kid?105:75)){this.score++;this.burst(this.enemyX,286);this.feedback('Direct hit!');}
      else {this.burst(b.targetX,exposed?330:350,'#e7faff',10);this.feedback(exposed?'A little to the side! Aim your hand at the opponent.':'They ducked! Wait until they pop up.');}
    }}this.balls=this.balls.filter(b=>b.p<1);
    this.clock-=dt;
    if(this.phase==='ready' && this.clock<=0){this.phase='hide';this.clock=1;}
    else if(this.phase==='hide' && this.clock<=0){this.enemyX=[320,500,680][Math.floor(Math.random()*3)];this.phase='windup';this.clock=this.kid?2.4:1.8;this.feedback('They’re winding up… get ready to duck!');}
    else if(this.phase==='windup' && this.clock<=0){this.phase='flight';this.clock=this.kid?1.65:1.15;this.enemyBall={x:this.enemyX,p:0};this.feedback('Incoming! CROUCH!');say('Duck!',{force:true});}
    else if(this.phase==='flight'){
      this.enemyBall.p=clamp(1-this.clock/(this.kid?1.65:1.15),0,1);
      if(this.clock<=0){if(this.crouch){this.blocks++;this.feedback('Safe behind your wall!');this.burst(500,475);}else{this.hits++;this.feedback('SPLAT! Crouch when a snowball comes!');this.burst(500,410,'#fff',36);}this.enemyBall=null;this.phase='recover';this.clock=1.5;}
    }else if(this.phase==='recover' && this.clock<=0){this.phase='hide';this.clock=this.kid?1.8:1.2;}
  },
  render(c,input){
    c.save();c.scale(input.W/1000,input.H/650);
    const sky=c.createLinearGradient(0,0,0,650);sky.addColorStop(0,'#86c5db');sky.addColorStop(.65,'#deeff4');sky.addColorStop(1,'#f5fcff');c.fillStyle=sky;c.fillRect(0,0,1000,650);
    oval(c,825,135,47,47,'#fff8d6');
    for(let i=0;i<13;i++){const x=i*89-30,y=250+(i%3)*20;c.fillStyle=i%2?'#679b9f':'#7baeb0';c.beginPath();c.moveTo(x,y-115);c.lineTo(x-44,y+30);c.lineTo(x+44,y+30);c.fill();}
    oval(c,280,440,620,160,'#f1faff');oval(c,900,440,500,135,'#e5f5fb');
    for(let i=0;i<45;i++){const x=(i*137.7+Math.sin(this.time*.3+i)*14)%1000,y=(i*71+this.time*(9+i%7))%650;oval(c,x,y,2,2,'#ffffffb0');}
    const exposed=['windup','flight','recover'].includes(this.phase),x=this.enemyX,y=exposed?284:352;
    oval(c,x,371,60,10,'#a9d1df');
    if(exposed){
      oval(c,x,y+28,36,43,'#de705c');oval(c,x,y-20,29,31,'#ffe0bc');
      c.fillStyle='#294f68';c.beginPath();c.roundRect(x-31,y-47,62,22,9);c.fill();oval(c,x,y-48,25,19,'#294f68');oval(c,x,y-69,9,9,'#fff');
      oval(c,x-10,y-22,3,4,'#173e59');oval(c,x+10,y-22,3,4,'#173e59');
      c.strokeStyle='#a65e54';c.lineWidth=3;c.beginPath();c.arc(x,y-14,10,.15,Math.PI-.15);c.stroke();
      c.fillStyle='#f2c366';c.fillRect(x-30,y+5,60,10);oval(c,x-40,y+22,13,14,'#294f68');oval(c,x+42,this.phase==='windup'?y-32:y+22,13,14,'#294f68');
      if(this.phase==='windup')oval(c,x+43,y-48,13,13,'#fff');
    }
    for(let row=0;row<2;row++)for(let i=0;i<6;i++)block(c,200+i*100+(row%2)*-20,337+row*32,98,32);
    if(exposed){c.strokeStyle='#edb656';c.lineWidth=3;c.beginPath();c.arc(x,280,65,0,Math.PI*2);c.stroke();}
    for(const b of this.balls){const p=b.p,bx=b.x+(b.targetX-b.x)*p,by=b.y+(280-b.y)*p-Math.sin(p*Math.PI)*110;oval(c,bx,by,19-10*p,19-10*p,'#fff');}
    if(this.enemyBall){const b=this.enemyBall,p=b.p;oval(c,b.x+(500-b.x)*p,285+190*p-Math.sin(p*Math.PI)*100,12+28*p,12+28*p,'#fff');}
    for(let row=0;row<3;row++)for(let i=0;i<10;i++)block(c,-45+i*112-(row%2)*45,465+row*49,110,48);
    for(const px of [240,760]){oval(c,px,550,106,30,'#acd6e5');for(let row=0;row<3;row++)for(let i=0;i<4-row;i++)oval(c,px+(i-(3-row)/2)*29,537-row*22,20,20,'#fff');label(c,'SCOOP HERE',px,590,18);}
    for(const side of ['left','right']){const h=this.held[side];if(h){oval(c,h.x,h.y,23,23,'#a6dbe9');oval(c,h.x,h.y-3,19,19,'#fff');if(!this.crouch){c.strokeStyle='#edb656';c.setLineDash([4,8]);c.beginPath();c.moveTo(h.x,h.y-28);c.lineTo(h.x,280);c.stroke();c.setLineDash([]);}}}
    for(const p of this.particles){c.globalAlpha=Math.max(0,p.life);oval(c,p.x,p.y,5,5,p.color);}c.globalAlpha=1;
    label(c,'SNOWBALL FIGHT',500,45,30);label(c,`${this.score} HITS   /   ${this.blocks} BLOCKED`,500,80,20);label(c,`${Math.ceil(this.remaining)}s`,900,53,27);
    label(c,this.phase==='ready'?'Grab • Stand • Throw • Duck':this.crouch?'BEHIND COVER':this.phase==='flight'?'INCOMING — DUCK!':'ABOVE THE WALL',500,130,25,this.phase==='flight'&&!this.crouch?'#a13c42':'#21576c');
    label(c,this.message,500,167,19);
    label(c,input.gripOn?'Close hand at a pile · Stand and aim · Open to throw':'Hold hand at a pile · Stand and swing upward to throw',500,625,18);
    c.restore();
  },
};
