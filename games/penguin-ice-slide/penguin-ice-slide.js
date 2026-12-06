import { say } from '../../engine/voice.js';
import { saveResult, topScores } from '../../engine/storage.js';

const clamp = (x,a,b) => Math.max(a,Math.min(b,x));
const rnd = (a,b) => a+Math.random()*(b-a);
const TYPES = ['crack','bank','arch'];
const oval = (c,x,y,rx,ry,color) => { c.fillStyle=color;c.beginPath();c.ellipse(x,y,rx,ry,0,0,Math.PI*2);c.fill(); };
function label(c,s,x,y,size,color='#173d58') {
  c.fillStyle=color;c.font=`800 ${size}px ui-rounded, system-ui, sans-serif`;c.textAlign='center';c.fillText(s,x,y);
}

export const penguinIceSlide = {
  title: 'Penguin Ice Slide',
  get drawsHands() {
    return ['running','grace'].includes(this.engine?.state) && this.phase!=='results';
  },
  start(engine) {
    this.engine=engine;this.keys=new Set();
    this.results=document.createElement('div');
    this.results.style.cssText='position:fixed;inset:0;display:none;align-items:center;justify-content:center;background:#133853c9;text-align:center';
    this.results.innerHTML=`<div style="background:#eefbff;color:#173d58;border:6px solid #86cfdf;border-radius:32px;padding:28px;max-width:85vw">
      <h2>Home to the penguin colony!</h2><p data-summary style="font-size:24px"></p>
      <div style="display:flex;gap:18px;justify-content:center;flex-wrap:wrap">
        <button class="ma-btn" data-hover data-say="Slide again">Slide again</button>
        <button class="ma-btn" data-hover data-say="Main menu">Main menu</button>
      </div></div>`;
    const [again,menu]=this.results.querySelectorAll('button');
    again.addEventListener('click',()=>this.reset());menu.addEventListener('click',()=>engine.toMenu());
    engine.ui.gameLayer.appendChild(this.results);
    this.onKey=(e)=>{
      if(e.target.closest?.('input,select,textarea') || !['running','grace'].includes(engine.state) || this.phase==='results')return;
      const k=e.key.toLowerCase();
      if([' ','arrowup','arrowdown','a','d','s'].includes(k)){
        e.preventDefault();this.keys.add(k);
        if(!e.repeat && [' ','arrowup'].includes(k))this._jump();
      }
    };
    this.onUp=e=>this.keys.delete(e.key.toLowerCase());this.onBlur=()=>this.keys.clear();
    addEventListener('keydown',this.onKey);addEventListener('keyup',this.onUp);addEventListener('blur',this.onBlur);
    this.reset();
  },
  stop() {
    removeEventListener('keydown',this.onKey);removeEventListener('keyup',this.onUp);removeEventListener('blur',this.onBlur);
    this.results?.remove();
  },
  onPause() {this.keys.clear();},
  reset() {
    this.kid=!!this.engine.input?.kidMode;this.speed=this.kid?175:240;
    this.x=0;this.y=0;this.vy=0;this.travel=0;this.time=0;this.fish=0;this.cleared=0;this.bumps=0;
    this.slow=0;this.flash=0;this.particles=[];this.phase='ready';this.ready=4;
    this.center=null;this.crouch=false;this.help=false;this.keys.clear();
    this.message='Lean or step to steer. Jump cracks. Squat under arches!';
    this.obstacles=Array.from({length:this.kid?9:15},(_,i)=>({
      z:950+i*700,type:TYPES[i%3],lane:(i%2?1:-1),done:false,announced:false,
    }));
    this.fishes=Array.from({length:this.obstacles.length*2},(_,i)=>({z:600+i*350,lane:[0,-.72,.72][i%3],got:false,passed:false}));
    this.finish=this.obstacles.at(-1).z+750;
    this.results.style.display='none';
    say('Let’s slide home! Lean or step sideways to steer. Jump over cracks. Squat under ice arches. Collect the fish!',{force:true});
  },
  _jump() {
    if(this.phase==='slide' && this.y<=0){this.vy=660;this.y=1;}
  },
  _steer(dt,input) {
    const m=input.player?.present && input.player.metrics;
    let step=0;
    if(m?.shoulderMid && input.view?.box){
      const p=input.view.toScreen(m.hipMid || m.shoulderMid).x/input.W;
      if(this.center===null)this.center=p;
      step=(p-this.center)*3.2;
    }
    let target=clamp(step+(input.signals?.lean || 0)*.9,-1,1);
    if(this.keys.has('a'))target=-1;if(this.keys.has('d'))target=1;
    this.x+=(target-this.x)*Math.min(1,dt*7);
    this.crouch=!!input.signals?.squatting || this.keys.has('arrowdown') || this.keys.has('s');
  },
  _safe(o) {
    if(o.type==='crack')return this.y>38;
    if(o.type==='arch')return this.crouch && this.y<20;
    return Math.abs(this.x-o.lane)>.65;
  },
  _burst(color) {
    for(let i=0;i<14;i++)this.particles.push({x:500+this.x*315,y:526-this.y*.65,vx:rnd(-150,150),vy:rnd(-200,-50),life:.8,color});
  },
  _end() {
    this.phase='results';
    const stars=this.cleared>=this.obstacles.length*.85?3:this.cleared>=this.obstacles.length*.5?2:1;
    saveResult('penguin-ice-slide',{score:this.fish,stars,duration:this.time},this.kid);
    const best=topScores('penguin-ice-slide',this.kid)[0]?.score || this.fish;
    this.results.querySelector('[data-summary]').textContent=`${this.fish} fish · ${this.cleared} / ${this.obstacles.length} obstacles cleared · Best: ${best} fish`;
    this.results.style.display='flex';
    say(`Home sweet home! You brought ${this.fish} fish! Great sliding!`,{force:true});
  },
  update(dt,input) {
    if(this.phase==='results')return;
    this.time+=dt;this._steer(dt,input);
    this.flash=Math.max(0,this.flash-dt);this.slow=Math.max(0,this.slow-dt);
    for(const p of this.particles){p.x+=p.vx*dt;p.y+=p.vy*dt;p.vy+=400*dt;p.life-=dt;}
    this.particles=this.particles.filter(p=>p.life>0);
    if(this.phase==='ready'){
      this.ready-=dt;
      if(this.ready<=0){this.phase='slide';this.message='Follow the fish!';say('Go!',{force:true});}
      return;
    }
    if(input.events?.includes('jump'))this._jump();
    if(this.y>0){this.vy-=1400*dt;this.y=Math.max(0,this.y+this.vy*dt);if(this.y===0)this.vy=0;}
    const next=this.obstacles.find(o=>!o.done);
    this.help=false;
    let advance=this.speed*dt*(this.slow > 0 ? 0.55 : 1);
    if(next){
      const d=next.z-this.travel;
      if(d<650 && !next.announced){
        next.announced=true;
        this.message=next.type==='crack'?'Crack ahead — get ready!':next.type==='arch'?'Ice arch — SQUAT!':next.lane<0?'Snowbank — move RIGHT!':'Snowbank — move LEFT!';
        say(this.message,{force:true});
      }
      if(next.type==='crack' && d<=Math.max(140,this.speed*.55) && !next.cued){
        next.cued=true;this.message='JUMP NOW!';say('Jump!',{force:true});
      }
      // Give little kids time to find the move, including steering away from a bank.
      if(this.kid && d<=100 && !this._safe(next)){advance=0;this.help=true;}
      else if(this.kid && d>100 && d-advance<100 && !this._safe(next))advance=d-100;
      // Once the requested action is made, commit to clearing this obstacle. This avoids
      // making a small child hold a jump longer than its natural duration.
      if(this.kid && d<=100 && this._safe(next))next.helped=true;
      if(next.helped){advance=this.speed*dt;this.help=false;}
    }
    this.travel+=advance;
    for(const o of this.obstacles){
      if(o.done || o.z>this.travel)continue;
      o.done=true;
      if(o.helped || this._safe(o)){this.cleared++;this.message=o.type==='bank'?'Smooth steering!':'Great move!';}
      else{this.bumps++;this.slow=.85;this.flash=.65;this.message='Whoops! Shake off the snow and keep sliding!';this._burst('#f5fcff');say('Whoops! Keep sliding!',{force:true});}
    }
    for(const f of this.fishes){
      if(f.got || f.passed || f.z>this.travel)continue;
      f.passed=true;
      if(Math.abs(this.x-f.lane)<(this.kid ? 0.47 : 0.34)){this.fish++;f.got=true;this._burst('#ffd77d');}
    }
    if(this.travel>=this.finish)this._end();
  },
  // Project the fixed ice course toward the penguin, from horizon to foreground.
  _project(z,lane=0){const q=clamp(1-(z-this.travel)/1900,0,1.13);const p=q*q;return{x:500+lane*(65+250*p),y:238+310*p,s:.15+.85*p};},
  _penguin(c,x,y,s=1,duck=false,lean=0){
    c.save();c.translate(x,y);c.scale(s,s);c.rotate(lean*.13);
    oval(c,0,4,38,9,'#23486733');
    c.scale(duck?1.18:1,duck ? 0.57 : 1);
    oval(c,-20,-1,22,9,'#f8b75c');oval(c,20,-1,22,9,'#f8b75c');
    oval(c,0,-45,34,49,'#263e59');oval(c,0,-36,24,34,'#f2fbff');
    oval(c,-34,-45,10,29,'#263e59');oval(c,34,-45,10,29,'#263e59');
    oval(c,0,-81,29,28,'#263e59');oval(c,-11,-81,12,15,'#fff');oval(c,11,-81,12,15,'#fff');
    oval(c,-9,-80,3.5,5,'#173349');oval(c,9,-80,3.5,5,'#173349');
    c.fillStyle='#ffba61';c.beginPath();c.moveTo(-11,-72);c.lineTo(11,-72);c.lineTo(0,-62);c.fill();
    c.fillStyle='#ee7f87';c.fillRect(-27,-61,54,10);c.fillRect(19,-57,12,29);
    c.restore();
  },
  render(c,{W,H}) {
    c.save();c.scale(W/1000,H/650);
    const sky=c.createLinearGradient(0,0,0,650);sky.addColorStop(0,'#23455f');sky.addColorStop(.6,'#a3d9e5');sky.addColorStop(1,'#e1faff');c.fillStyle=sky;c.fillRect(0,0,1000,650);
    c.save();c.globalAlpha=.22;c.strokeStyle='#a2ffce';c.lineWidth=42;
    c.beginPath();c.moveTo(-40,100);c.bezierCurveTo(240,20,390,235,720,90);c.bezierCurveTo(820,50,920,70,1040,25);c.stroke();c.restore();
    oval(c,859,106,34,34,'#fff8dd');
    for(let i=0;i<22;i++)oval(c,(i*137+32)%1000,30+(i*53)%160,1.6,1.6,'#eefcff');
    c.fillStyle='#c6e8ef';c.beginPath();c.moveTo(0,270);for(let i=0;i<9;i++)c.lineTo(i*140,180+(i%2)*100);c.lineTo(1000,310);c.lineTo(0,310);c.fill();
    c.fillStyle='#eefbff';c.beginPath();c.moveTo(395,238);c.lineTo(605,238);c.lineTo(995,650);c.lineTo(5,650);c.closePath();c.fill();
    c.fillStyle='#a2dbea';c.beginPath();c.moveTo(425,238);c.lineTo(575,238);c.lineTo(890,650);c.lineTo(110,650);c.closePath();c.fill();
    // Streaks scroll with course distance, without moving the camera.
    c.strokeStyle='#e2f9ff';c.lineWidth=3;
    for(let i=0;i<25;i++){const z=this.travel+((i*83-this.travel%83+1900)%1900);const p=this._project(z,((i%5)-2)*.36);c.beginPath();c.moveTo(p.x,p.y);c.lineTo(p.x+(p.x-500)*.03,p.y+12*p.s);c.stroke();}
    const items=[...this.obstacles.filter(o=>o.z-this.travel<1900 && o.z-this.travel>-140).map(o=>({...o,kind:'obstacle'})),...this.fishes.filter(f=>!f.got && !f.passed && f.z-this.travel<1900).map(f=>({...f,kind:'fish'}))].sort((a,b)=>b.z-a.z);
    for(const o of items){
      const p=this._project(o.z,o.kind==='fish'||o.type==='bank'?o.lane:0);
      c.save();c.translate(p.x,p.y);c.scale(p.s,p.s);
      if(o.kind==='fish'){
        c.fillStyle='#ffca6b';c.beginPath();c.moveTo(-14,-15);c.lineTo(-29,-28);c.lineTo(-29,-2);c.closePath();c.fill();oval(c,0,-15,19,11,'#ffca6b');oval(c,9,-17,2.5,2.5,'#344b64');
      } else if(o.type==='crack'){
        c.fillStyle='#244761';c.beginPath();c.moveTo(-310,-5);for(let i=0;i<=12;i++)c.lineTo(-310+i*52,i%2?-19:0);c.lineTo(315,12);for(let i=12;i>=0;i--)c.lineTo(-310+i*52,20+(i%2?-14:0));c.closePath();c.fill();
      } else if(o.type==='bank'){
        oval(c,0,-12,105,26,'#77b8cd');oval(c,0,-32,96,44,'#f5fcff');oval(c,-29,-54,45,33,'#f5fcff');
      } else {
        c.strokeStyle='#64a9c2';c.lineWidth=28;c.lineJoin='round';c.beginPath();c.moveTo(-310,0);c.lineTo(-310,-145);c.quadraticCurveTo(0,-195,310,-145);c.lineTo(310,0);c.stroke();
        c.strokeStyle='#d4f7ff';c.lineWidth=17;c.stroke();
        c.fillStyle='#c6f2ff';for(let i=-250;i<=250;i+=62){c.beginPath();c.moveTo(i,-160);c.lineTo(i+21,-160);c.lineTo(i+10,-96);c.fill();}
      }
      c.restore();
    }
    // The colony appears as the finish approaches.
    if(this.finish-this.travel<1600){const p=this._project(this.finish);this._penguin(c,p.x-50*p.s,p.y,p.s*.6);this._penguin(c,p.x+50*p.s,p.y,p.s*.6);}
    oval(c,500+this.x*315,560,43,9,'#2c5d7833');
    this._penguin(c,500+this.x*315,553-this.y*.65,1,this.crouch,this.x);
    for(const p of this.particles){c.save();c.globalAlpha=Math.max(0,p.life);oval(c,p.x,p.y,5,5,p.color);c.restore();}
    if(this.flash>0){c.save();c.globalAlpha=this.flash*.3;c.fillStyle='#fff';c.fillRect(0,0,1000,650);c.restore();}
    label(c,'PENGUIN ICE SLIDE',500,45,32,'#fff5df');
    label(c,`${this.fish} FISH   ·   ${this.cleared} CLEARED`,500,82,21,'#d9faff');
    const progress=clamp(this.travel/this.finish,0,1);c.fillStyle='#173d5866';c.fillRect(300,99,400,7);c.fillStyle='#ffd77d';c.fillRect(300,99,400*progress,7);
    label(c,this.message,500,145,24,'#fff5df');
    if(this.help)label(c,'Take your time — the slide is waiting for your move!',500,194,21,'#fff5df');
    label(c,this.crouch?'Squatting!':this.y>0?'Jumping!':'Lean or step left and right to steer',500,617,20);
    c.restore();
  },
};
