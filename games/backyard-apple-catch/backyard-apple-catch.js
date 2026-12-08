// One player, three branches. Coordinates use a 1000 × 650 playfield.
import { settings } from '../../engine/settings.js';
import { say } from '../../engine/voice.js';
import { saveResult, topScores } from '../../engine/storage.js';
const ID = 'backyard-apple-catch', ROUND = 60;
const LANES = [230, 500, 770];
const BASKET_WIDTH = 220, SIDE_REACH = 30;
// Short enough to finish before the first apple falls (READY seconds of countdown).
const INTRO = 'Catch the apples! Step side to side to move your basket.', READY = 5;
// Speed-up over the round: falls, branch warnings and gaps all run this much faster by the end.
// Little kids ramp more gently. The pace follows the clock, so it waits too when the clock does.
const RAMP = 0.6, KID_RAMP = 0.3;
const AWAY_LINE = 'Step into view to hold the basket.', AWAY_FIRST = 1, AWAY_EVERY = 8;
// Transparent renders of the original mini-games models; procedural art remains a loading fallback.
const SPRITES = new Map();
function spriteFor(name) {
  if(typeof Image==='undefined')return null;
  if(!SPRITES.has(name)) {
    const image=new Image();
    image.src=new URL(`./assets/${name}.png`,import.meta.url).href;
    SPRITES.set(name,image);
  }
  const image=SPRITES.get(name);
  return image.complete&&image.naturalWidth>0?image:null;
}
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const oval = (c,x,y,rx,ry,color) => { c.fillStyle=color;c.beginPath();c.ellipse(x,y,rx,ry,0,0,Math.PI*2);c.fill(); };
function text(c,s,x,y,size,color='#fff9dc') {
  c.font=`800 ${size}px ui-rounded, system-ui, sans-serif`;c.textAlign='center';c.fillStyle=color;c.fillText(s,x,y);
}
export const backyardAppleCatch = {
  title: 'Backyard Apple Catch', drawsHands: true,
  get wantsMask() { return settings.feed !== 'off'; },
  start(engine) { this.engine=engine; engine.ui.prompt(null);
    for(const name of ['apple','pinecone','basket-0','basket-1','basket-2','basket-3'])spriteFor(name);
    this.reset(); },
  reset() {
    this.kid=!!this.engine.input?.kidMode;
    this.phase='ready';this.ready=READY;this.left=ROUND;this.time=0;this.score=0;this.bonks=0;this.away=0;this.quiet=0;
    this.items=[];this.wave=null;this.next=0.3;this.fx=[];
    this.basket={x:500,y:485,w:BASKET_WIDTH,active:false};this.previous={...this.basket};
    this.engine.finish(null);
    say(INTRO,{force:true});
  },
  _track(input) {
    this.previous={...this.basket};
    const m=input.player?.metrics;
    if (!input.player?.present || !m?.shouldersOk || !input.view?.box) { this.basket.active=false;return; }
    // The body steers between columns; hands can adjust the basket only slightly sideways.
    // Reach + catch half-width = 122, less than half the 270-unit column spacing.
    // Even at maximum reach, a catch requires the body to enter that column's half.
    const anchor=m.hipMid || {x:m.shoulderMid.x,y:m.shoulderMid.y+m.scale*1.15};
    const point=input.view.toScreen(anchor),bodyX=point.x/input.W*1000;
    const hands=Object.values(input.hands||{}).filter(h=>h.visible);
    const handX=hands.length?hands.reduce((sum,h)=>sum+h.x/input.W*1000,0)/hands.length:bodyX;
    const handY=hands.length?hands.reduce((sum,h)=>sum+h.y/input.H*650,0)/hands.length:point.y/input.H*650-25;
    this.basket={x:bodyX+clamp(handX-bodyX,-SIDE_REACH,SIDE_REACH),
      y:clamp(handY,210,550),w:BASKET_WIDTH,active:true};
  },
  _drawCutout(c,input) {
    const video=this.engine.video,mask=this.engine.tracker?.mask;
    if(this.engine.sim || settings.feed==='off' || !input.player?.present ||
      video?.readyState<2 || !video || !mask || !input.view?.box)return false;
    if(!this._cut)this._cut=document.createElement('canvas');
    const {W,H,view}=input;
    if(this._cut.width!==W || this._cut.height!==H){this._cut.width=W;this._cut.height=H;}
    const g=this._cut.getContext('2d');
    g.setTransform(1,0,0,1,0,0);g.clearRect(0,0,W,H);
    view.drawFeed(g,video);
    g.globalCompositeOperation='destination-in';
    view.drawCrop(g,mask.canvas,mask.w,mask.h);
    g.globalCompositeOperation='source-over';
    c.drawImage(this._cut,0,0,1000,650);
    return true;
  },
  // 1 at the start of play, rising evenly to 1 + RAMP when time runs out.
  _pace() { return 1+(1-this.left/ROUND)*(this.kid?KID_RAMP:RAMP); },
  _newWave() {
    // Every nonempty subset is possible. A wave can have zero or one apple.
    const order=[0,1,2];
    for(let i=2;i>0;i--) { const j=Math.floor(Math.random()*(i+1));[order[i],order[j]]=[order[j],order[i]]; }
    // Little kids get fewer pinecones: at most two things at once, and more apples.
    const count=1+Math.floor(Math.random()*(this.kid?2:3)), apple=Math.random()<(this.kid?0.85:0.72);
    // The shaking-branch warning shortens with the pace, but never below a fair look.
    this.wave={left:Math.max(this.kid?0.85:0.55,(this.kid?1.2:0.9)/this._pace()),items:order.slice(0,count).map((lane,i)=>({lane,kind:apple&&i===0?'apple':'pinecone'}))};
  },
  _finish() {
    this.phase='results';this.wave=null;this.items=[];
    const stars=this.score>=15?3:this.score>=7?2:1;
    saveResult(ID,{score:this.score,stars,duration:ROUND},this.kid);
    const best=topScores(ID,this.kid)[0]?.score??this.score;
    const done=this.score===1?'You finished with one apple!':`You finished with ${this.score} apples!`;
    this.engine.finish({title:'Harvest complete!',stars,
      line:`${this.score===1?'1 apple':`${this.score} apples`} · Best: ${best}`,
      say:done,again:{label:'Catch again',onClick:()=>this.reset()}});
  },
  update(dt,input) {
    this._track(input);
    if(this.phase==='results')return;
    this.time+=dt;
    // Out of view: say how to get the basket back, after a moment and then now and again.
    if(this.basket.active||this.phase!=='play')this.away=0;
    else {
      const was=this.away;this.away+=dt;
      if(was<AWAY_FIRST&&this.away>=AWAY_FIRST || was>=AWAY_FIRST&&Math.floor((was-AWAY_FIRST)/AWAY_EVERY)<Math.floor((this.away-AWAY_FIRST)/AWAY_EVERY))say(AWAY_LINE);
    }
    for(const f of this.fx) {f.y-=dt*38;f.life-=dt;}
    this.fx=this.fx.filter(f=>f.life>0);
    if(this.phase==='ready') {this.ready-=dt;if(this.ready<=0)this.phase='play';return;}
    // Freeze the harvest, clock included, when the body disappears: no invisible basket earns
    // apples, and a child who wanders off doesn't lose time without knowing it.
    if(!this.basket.active)return;
    const was=this.left;this.left=Math.max(0,this.left-dt);
    // Time calls for kids who can't read the clock: a warning at 10 s, then a count of the last five.
    if(was>10&&this.left<=10){say('Ten seconds left!',{force:true});this.quiet=this.time+1.6;}
    for(let n=5;n>=1;n--)if(was>n&&this.left<=n){say(`${n}!`,{force:true});this.quiet=Infinity;}
    if(this.left<=0){this._finish();return;}
    if(this.wave) {
      this.wave.left-=dt;
      if(this.wave.left<=0) {
        const pace=this._pace();
        for(const item of this.wave.items)this.items.push({...item,x:LANES[item.lane],y:172,vy:(this.kid?135:175)*pace,pace,rot:0});
        this.wave=null;this.next=(this.kid?1.9:1.45)/pace;
      }
    } else {
      this.next-=dt;
      // Wait for the previous wave to clear: never more than one falling apple at any time.
      if(this.next<=0&&!this.items.length)this._newWave();
    }
    for(const item of this.items) {
      // A bounced pinecone drops off quickly, so the next wave isn't held up.
      const oldY=item.y;item.vy+=dt*(item.bounced?900:65*(item.pace||1)**2);item.y+=item.vy*dt;item.x+=(item.vx||0)*dt;item.rot+=dt*(item.kind==='apple'?0.4:-0.7);
      if(item.bounced){if(item.y>700)item.out=true;continue;}
      const b=this.basket,p=this.previous;
      // Relative swept crossing prevents fast falls or moving hands from skipping the rim.
      const before=oldY-p.y,after=item.y-b.y;
      if(p.active&&before<=0&&after>=0) {
        const k=clamp(-before/(after-before||1),0,1),bx=p.x+(b.x-p.x)*k;
        if(Math.abs(item.x-bx)<b.w*0.42) {
          if(item.kind==='apple') {
            item.out=true;this.score++;
            // The time calls win: no catch count right after the warning or during the countdown.
            if(this.time>=this.quiet)say(this.score===1?'One apple!':`${this.score} apples!`,{force:true});
            this.fx.push({x:b.x,y:b.y-35,life:1,good:true,label:`${this.score}`});
          } else {
            // No-fail: a pinecone just bounces out of the basket. The first one each round is explained.
            this.bonks++;item.bounced=true;item.y=b.y-4;item.vy=-320;item.vx=(item.x<b.x?-1:1)*220;
            if(this.bonks===1&&this.time>=this.quiet)say('Boing! Pinecones bounce out.');
            this.fx.push({x:b.x,y:b.y-35,life:1,good:false,label:'Boing!'});
          }
        }
      }
      if(item.y>700)item.out=true;
    }
    this.items=this.items.filter(i=>!i.out);
  },
  render(c,input) {
    c.save();c.scale(input.W/1000,input.H/650);
    const sky=c.createLinearGradient(0,0,0,650);sky.addColorStop(0,'#bde6ee');sky.addColorStop(1,'#f2f5cf');c.fillStyle=sky;c.fillRect(0,0,1000,650);
    oval(c,870,100,48,48,'#fff0a1');
    oval(c,190,535,380,190,'#93bb69');oval(c,850,550,430,210,'#80ad59');
    c.fillStyle='#96c65e';c.fillRect(0,490,1000,160);
    for(let x=0;x<1000;x+=38){c.fillStyle='#f5eac2';c.fillRect(x,400,22,125);}
    c.fillStyle='#e7d8a6';c.fillRect(0,428,1000,12);c.fillRect(0,490,1000,12);
    // A single backyard tree spans all three drop columns.
    c.strokeStyle='#80522f';c.lineWidth=60;c.lineCap='round';c.beginPath();c.moveTo(950,520);c.lineTo(945,130);c.stroke();
    for(let lane=0;lane<3;lane++) {
      const warning=this.wave?.items.find(i=>i.lane===lane),x=LANES[lane];
      c.save();c.translate(x,145);c.rotate(warning?Math.sin(this.time*38)*0.035:0);
      c.strokeStyle='#80522f';c.lineWidth=22;c.beginPath();c.moveTo(950-x,-10);c.lineTo(-85,0);c.lineTo(-110,-45);c.stroke();
      oval(c,-70,-65,130,77,'#40783f');oval(c,30,-85,145,85,'#558f43');oval(c,100,-40,100,60,'#6ca34c');
      c.restore();
      oval(c,x,588,95,19,'#547c3333');
      text(c,['LEFT','CENTER','RIGHT'][lane],x,625,17,'#406438');
    }
    // Camera cutout behind all waiting and falling objects; action may overlap the player.
    const hasCutout=this._drawCutout(c,input);
    // Pose fallback for simulation or while the person mask is loading.
    const lm=input.player?.lm;
    if(!hasCutout&&settings.feed!=='off'&&input.player?.present&&lm&&input.view?.box) {
      c.strokeStyle='#edfaff99';c.lineWidth=14;c.lineCap='round';
      for(const [a,b] of [[11,12],[11,23],[12,24],[23,24],[11,13],[13,15],[12,14],[14,16],[23,25],[25,27],[24,26],[26,28]]) {
        if(lm[a]?.v<0.5||lm[b]?.v<0.5||!lm[a]||!lm[b])continue;
        const p=input.view.toScreen(lm[a]),q=input.view.toScreen(lm[b]);
        c.beginPath();c.moveTo(p.x/input.W*1000,p.y/input.H*650);c.lineTo(q.x/input.W*1000,q.y/input.H*650);c.stroke();
      }
      if(lm[0]?.v>=0.5){const p=input.view.toScreen(lm[0]);oval(c,p.x/input.W*1000,p.y/input.H*650,23,29,'#edfaffaa');}
    }
    // Keep branch previews and their warning rings in front of the player's camera cutout.
    for(const warning of this.wave?.items||[]) {
      c.save();c.translate(LANES[warning.lane],145);c.rotate(Math.sin(this.time*38)*0.035);
      c.strokeStyle='#ffdc75';c.lineWidth=4;c.beginPath();c.arc(0,24,36,0,Math.PI*2);c.stroke();
      drawItem(c,warning.kind,0,24,20,0);c.restore();
    }
    for(const item of this.items)drawItem(c,item.kind,item.x,item.y,27,item.rot);
    const b=this.basket;
    c.save();c.globalAlpha=b.active?1:0.45;c.translate(b.x,b.y);
    const basketSprite=spriteFor(`basket-${Math.min(3,this.score)}`);
    if(basketSprite) {
      // Projected rim anchor from assets/sprites.json, so the catch plane stays at the rim.
      const scale=b.w/376;
      c.drawImage(basketSprite,-188*scale,-81.51023789989438*scale,376*scale,257*scale);
    } else {
    oval(c,0,0,b.w/2,15,'#704321');
    c.fillStyle='#bd813c';c.beginPath();c.moveTo(-b.w/2,0);c.lineTo(-b.w*.35,66);c.quadraticCurveTo(0,80,b.w*.35,66);c.lineTo(b.w/2,0);c.fill();
    c.save();c.clip();c.strokeStyle='#8c592e';c.lineWidth=3;
    for(let y=16;y<80;y+=14){c.beginPath();c.moveTo(-85,y);c.lineTo(85,y);c.stroke();}
    for(let x=-70;x<80;x+=18){c.beginPath();c.moveTo(x,-5);c.lineTo(x+15,80);c.stroke();}c.restore();
    for(let i=0;i<Math.min(3,this.score);i++)drawItem(c,'apple',(i-1)*28,-5,18,0);
    c.strokeStyle='#ffcf69';c.lineWidth=9;c.beginPath();c.ellipse(0,0,b.w/2,15,0,0,Math.PI*2);c.stroke();
    }
    c.restore();
    c.fillStyle='#fff9e5';c.beginPath();c.roundRect(25,20,215,65,20);c.fill();
    text(c,this.score===1?'1 apple':`${this.score} apples`,132,63,32,'#365d35');
    c.fillStyle='#fff9e5';c.beginPath();c.roundRect(805,20,170,65,20);c.fill();text(c,`${Math.ceil(this.left)}s left`,890,62,28,'#365d35');
    for(const f of this.fx){c.globalAlpha=Math.min(1,f.life*2);text(c,f.label,f.x,f.y,f.good?40:28,f.good?'#fff4a4':'#fff9e5');}c.globalAlpha=1;
    if(this.phase==='ready'||(!b.active&&this.phase==='play')) {
      c.fillStyle='#254c3de8';c.beginPath();c.roundRect(170,260,660,122,24);c.fill();
      text(c,this.phase==='ready'?'Catch the apples!':'Step into view to hold the basket',500,306,28);
      text(c,this.phase==='ready'?`Step side to side to move · ${Math.ceil(this.ready)}`:'Keep your shoulders and body in view',500,348,21);
    }
    c.restore();
  },
};
function drawItem(c,kind,x,y,r,rot) {
  c.save();c.translate(x,y);c.rotate(rot);
  const sprite=spriteFor(kind);
  if(sprite) {
    const width=r*2,height=width*sprite.naturalHeight/sprite.naturalWidth;
    const anchor=kind==='apple'?[104/208,143/239]:[93/191,164/283];
    c.drawImage(sprite,-width*anchor[0],-height*anchor[1],width,height);
    c.restore();return;
  }
  if(kind==='apple') {
    c.strokeStyle='#75502c';c.lineWidth=r*.18;c.beginPath();c.moveTo(0,-r*.7);c.lineTo(r*.1,-r*1.3);c.stroke();
    oval(c,r*.35,-r, r*.38,r*.16,'#4e8c36');
    const g=c.createRadialGradient(-r*.35,-r*.4,1,0,0,r);g.addColorStop(0,'#ff7970');g.addColorStop(0.4,'#ef4035');g.addColorStop(1,'#b61f27');
    oval(c,-r*.25,0,r*.72,r,g);oval(c,r*.25,0,r*.72,r,g);
    oval(c,-r*.4,-r*.4,r*.16,r*.1,'#ffffff66');
  } else {
    oval(c,0,0,r*.65,r*1.15,'#714522');
    for(let row=0;row<5;row++)for(let col=0;col<3;col++) {
      const px=(col-1)*r*.42+(row%2?r*.12:0),py=(row-2)*r*.4;
      c.fillStyle=(row+col)%2?'#a87840':'#8e5d30';c.beginPath();c.moveTo(px-r*.3,py-r*.2);c.lineTo(px+r*.3,py-r*.2);c.lineTo(px,py+r*.35);c.fill();
    }
  }
  c.restore();
}
