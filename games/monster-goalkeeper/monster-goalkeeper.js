import { drawGameSprite } from '../../engine/game-sprites.js';
// Monster Goalkeeper: friendly monsters kick soft balls at your goal; block them.
// Far (TV, whole body): step sideways and block with hands, feet or body.
// Close (laptop) or Middle (waist up): your feet aren't in view and your body fills the goal, so only
// your hands count, and the shots come within arm's reach of your shoulders.
import { say } from '../../engine/voice.js';
import { settings } from '../../engine/settings.js';
import { segmentHitsCircle } from '../../engine/signals.js';
import { saveResult, topScores } from '../../engine/storage.js';
import { bodyOnScreen, bodyZones, overlapsBody } from '../../engine/body-space.js';

const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const COLORS = ['#bfa4ff', '#80d9aa', '#ffb68b'];
const LIMBS = [[11,12],[11,23],[12,24],[23,24],[11,13],[13,15],[12,14],[14,16],[23,25],[25,27],[24,26],[26,28],[27,31],[28,32]];
function oval(c, x, y, rx, ry, color) {
  c.fillStyle = color; c.beginPath(); c.ellipse(x,y,rx,ry,0,0,Math.PI*2); c.fill();
}
function text(c, label, x, y, size, color = '#fff7df') {
  c.font = `800 ${size}px ui-rounded, system-ui, sans-serif`; c.fillStyle = color;
  c.textAlign = 'center'; c.fillText(label,x,y);
}

export const monsterGoalkeeper = {
  title: 'Monster Goalkeeper',
  start(engine) {
    this.engine = engine;
    engine.ui.prompt(null); // clear the setup screen's "Hold still…"; this game writes its own messages
    this.reset();
  },
  reset() {
    this.kid = !!this.engine.input?.kidMode;
    this.hands = settings.distance !== 'far';
    this.total = this.kid ? 8 : 12;
    this.saves = 0; this.shots = 0; this.streak = 0; this.bestStreak = 0;
    this.time = 0; this.phase = 'ready'; this.clock = 3; this.ball = null;
    this.flash = 0; this.particles = []; this.body = []; this.gloves = [];
    this.engine.finish(null);
    if (this.hands) {
      this.message = 'Reach out. Block the balls with your hands!';
      say('You are the goalkeeper! Reach out and block the soft balls with your hands. Watch the golden target!', { force: true });
    } else {
      this.message = 'Move sideways. Block the balls with your body!';
      say('You are the goalkeeper! Move sideways and block the soft balls with your hands, feet, or body. Watch the golden target!', { force: true });
    }
  },
  onPause() {
    // Re-announce the same shot after pausing, giving the player time to get ready.
    if (this.phase === 'flight' || this.phase === 'windup') {
      this.phase = 'windup'; this.clock = 1.2;
      if (this.ball) this.ball.progress = 0;
    }
  },
  _track(input) {
    this.body = []; this.gloves = [];
    if (!input.player?.present || !input.view?.box) return;
    this.body = (input.player.lm || []).map(p => {
      const s = input.view.toScreen(p);
      return { x: s.x / input.W * 1000, y: s.y / input.H * 650, v: p.v };
    });
    for (const hand of Object.values(input.hands || {})) {
      if (hand.visible) this.gloves.push({x:hand.x/input.W*1000, y:hand.y/input.H*650,
        px:(hand.px ?? hand.x)/input.W*1000, py:(hand.py ?? hand.y)/input.H*650});
    }
  },
  _newShot(input) {
    this._track(input);
    // Targets stay inside the goal and in the player's visible vertical reach.
    const m = input.player?.metrics;
    const shoulder = m?.shoulderMid && input.view?.box ? input.view.toScreen(m.shoulderMid).y/input.H*650 : 290;
    const hip = m?.hipMid && input.view?.box ? input.view.toScreen(m.hipMid).y/input.H*650 : shoulder + 190;
    // Hands only: from above the head down to about the elbows, so every shot is a reach.
    const high = clamp(shoulder - (this.hands ? 120 : 85), 205, 380);
    const low = this.hands ? clamp(shoulder + 110, high + 50, 525) : clamp(hip + 65, high + 50, 525);
    const lane = this.shots === 0 ? 1 : (this.lastLane + 1 + Math.floor(Math.random()*2)) % 3;
    this.lastLane = lane;
    let target = {x:[265,500,735][lane], y:high + Math.random()*(low-high)};
    let where = ['To your left!', 'Get ready in the middle!', 'To your right!'][lane];
    // Hands only (Close, Middle): a ball is never aimed at your face or chest. It goes over your
    // head when there's room, else out beside you. (Far: blocking with your body is the game.)
    if (this.hands && input.view?.box) {
      const b = bodyOnScreen(input.player, q => { const s = input.view.toScreen(q); return {x:s.x/input.W*1000, y:s.y/input.H*650}; });
      const clear = b && this._clearOfBody(b, target);
      if (clear) { target = clear.target; if (clear.where) where = clear.where; }
    }
    this.ball = {target, progress:0, monster:this.shots%3};
    this.phase = 'windup'; this.clock = this.kid ? 1.5 : 1.05;
    this.message = where;
    say(this.message, {force:true});
  },
  // Move a shot that would land on the player's head or body (b, in game units) to just over the
  // head, or else just beside the body, inside the goal. Null when it's already clear.
  _clearOfBody(b, t) {
    const r = (this.kid ? 54 : 37) + 12;
    const around = (p) => ({x0:p.x-r, x1:p.x+r, y0:p.y-r, y1:p.y+r});
    if (!overlapsBody(b, around(t))) return null;
    const over = {x:clamp(b.hx, 150, 850), y:b.headTop - r - 4};
    if (over.y >= 200 && !overlapsBody(b, around(over))) return {target:over, where:'Up high!'};
    const zones = bodyZones(b).filter(z => t.y + r > z.y0 && t.y - r < z.y1);
    const left = Math.min(...zones.map(z => z.x0)) - r - 6, right = Math.max(...zones.map(z => z.x1)) + r + 6;
    // The nearer side (either, for a ball aimed at your middle), unless it's outside the goal.
    let goRight = Math.abs(t.x - b.hx) < b.u * 0.2 ? Math.random() < 0.5 : t.x > b.hx;
    if (goRight && right > 850) goRight = false; else if (!goRight && left < 150) goRight = true;
    const x = clamp(goRight ? right : left, 150, 850);
    return {target:{x, y:t.y}, where:goRight ? 'To your right!' : 'To your left!'};
  },
  _blocks(target) {
    const radius = this.kid ? 54 : 37;
    // Hands sweep between frames so a quick glove still counts at the goal plane.
    if (this.gloves.some(h => segmentHitsCircle(h.px,h.py,h.x,h.y,target.x,target.y,radius+21))) return true;
    if (this.hands) return false; // up close the body fills the goal: only hands save
    const valid = i => this.body[i]?.v >= 0.5;
    for (const [a,b] of LIMBS) {
      if (valid(a) && valid(b) && segmentHitsCircle(this.body[a].x,this.body[a].y,this.body[b].x,this.body[b].y,target.x,target.y,radius+14)) return true;
    }
    if (valid(0) && Math.hypot(this.body[0].x-target.x,this.body[0].y-target.y) < radius+28) return true;
    // Fill the torso as well as its edges; balls hitting the stomach are saves.
    if ([11,12,24,23].every(valid)) {
      const polygon = [11,12,24,23].map(i => this.body[i]);
      let inside = false;
      for (let i=0,j=3;i<4;j=i++) {
        const a=polygon[i], b=polygon[j];
        if ((a.y>target.y)!==(b.y>target.y) && target.x<(b.x-a.x)*(target.y-a.y)/(b.y-a.y)+a.x) inside=!inside;
      }
      if (inside) return true;
    }
    return false;
  },
  _resolve(saved) {
    this.shots++;
    this.streak = saved ? this.streak+1 : 0;
    this.bestStreak = Math.max(this.bestStreak,this.streak);
    if (saved) this.saves++;
    this.message = saved ? (this.streak >= 3 ? `${this.streak} saves in a row!` : 'SUPER SAVE!') : 'Good try! Get the next one!';
    this.saved = saved; this.flash = 1;
    say(this.message, {force:true});
    const t=this.ball.target;
    this.particles = Array.from({length:saved?24:8},(_,i)=>({x:t.x,y:t.y,
      vx:Math.cos(i*2.4)*(70+Math.random()*150),vy:-70-Math.random()*180,life:1,color:saved?'#ffe39a':'#b4deef'}));
    this.phase='feedback'; this.clock=1.5;
  },
  _finish() {
    this.phase='results'; this.ball=null;
    const stars=this.saves>=this.total*0.8?3:this.saves>=this.total*0.5?2:1;
    saveResult('monster-goalkeeper',{score:this.saves,stars,duration:this.time},this.kid);
    const best=topScores('monster-goalkeeper',this.kid)[0]?.score || this.saves;
    this.engine.finish({
      title: 'Super keeping!', stars,
      line: `${this.saves} saves from ${this.total} shots · Best: ${best} · Longest streak: ${this.bestStreak}`,
      say: `Well done! You saved ${this.saves} of ${this.total} shots!`,
      again: { onClick: () => this.reset() },
    });
  },
  update(dt,input) {
    if ((settings.distance !== 'far') !== this.hands) { this.reset(); return; }
    this._track(input);
    if (this.phase==='results') return;
    this.time+=dt; this.flash=Math.max(0,this.flash-dt);
    for (const p of this.particles) { p.x+=p.vx*dt; p.y+=p.vy*dt; p.vy+=300*dt; p.life-=dt; }
    this.particles=this.particles.filter(p=>p.life>0);
    this.clock-=dt;
    if (this.phase==='ready' && this.clock<=0) this._newShot(input);
    else if (this.phase==='windup' && this.clock<=0) { this.phase='flight'; this.clock=this.kid?2.8:1.9; }
    else if (this.phase==='flight') {
      this.ball.progress=clamp(1-this.clock/(this.kid?2.8:1.9),0,1);
      // Only catch near the keeper, never while the ball is still at the kicker.
      if (this.ball.progress>=0.84 && this._blocks(this.ball.target)) this._resolve(true);
      else if (this.clock<=0) this._resolve(false);
    } else if (this.phase==='feedback' && this.clock<=0) {
      if (this.shots>=this.total) this._finish();
      else this._newShot(input);
    }
  },
  _monster(c,x,y,index,active) {
    c.save(); c.translate(x,y);
    const kick=active && this.phase==='flight' ? Math.max(0,1-this.ball.progress*5) : 0;
    oval(c,0,53,50,10,'#173a4466');
    c.filter = `hue-rotate(${index*65}deg)`;
    const sprite = drawGameSprite(c, 'dragon', (kick>0?2:0)+Math.floor(this.time*5)%2, -85, -102-kick*10, 170, 170);
    c.filter = 'none';
    if (sprite) { c.restore(); return; }
    oval(c,-22,38,16,19,COLORS[index]); oval(c,24+kick*25,38-kick*18,18,16,COLORS[index]);
    oval(c,0,0,45,48,COLORS[index]);
    c.fillStyle='#fff1bf';
    for (const side of [-1,1]) { c.beginPath();c.moveTo(side*24,-32);c.lineTo(side*32,-65);c.lineTo(side*9,-41);c.fill(); }
    for (const side of [-1,1]) { oval(c,side*17,-9,12,15,'#fff');oval(c,side*17,-6,5,8,'#243748'); }
    c.strokeStyle='#334554';c.lineWidth=4;c.beginPath();c.arc(0,10,17,0.15,Math.PI-0.15);c.stroke();
    oval(c,-43,9+Math.sin(this.time*3+index)*5,12,17,COLORS[index]);oval(c,43,9,12,17,COLORS[index]);
    c.restore();
  },
  render(c,input) {
    const {W,H}=input;
    c.save();c.scale(W/1000,H/650);
    const sky=c.createLinearGradient(0,0,0,650);sky.addColorStop(0,'#173e59');sky.addColorStop(1,'#4d9086');
    c.fillStyle=sky;c.fillRect(0,0,1000,650);
    // Stadium lights and stands.
    for(let i=0;i<32;i++) { oval(c,20+i*32,160+(i%3)*15,7,7,['#e9ba91','#bfa4ff','#80d9aa'][i%3]); }
    c.fillStyle='#326f61';c.fillRect(0,410,1000,240);
    c.strokeStyle='#97d6a366';c.lineWidth=2;
    for(let x=-500;x<1500;x+=180){c.beginPath();c.moveTo(500+(x-500)*.22,405);c.lineTo(x,650);c.stroke();}
    // Goal and net: the player stands in front of it.
    c.save();c.strokeStyle='#d8f5e01c';c.lineWidth=1;
    for(let x=105;x<=895;x+=40){c.beginPath();c.moveTo(x,185);c.lineTo(x,566);c.stroke();}
    for(let y=185;y<=566;y+=32){c.beginPath();c.moveTo(105,y);c.lineTo(895,y);c.stroke();}
    c.strokeStyle='#fff1ce';c.lineWidth=10;c.lineJoin='round';c.beginPath();c.moveTo(100,570);c.lineTo(100,180);c.lineTo(900,180);c.lineTo(900,570);c.stroke();c.restore();
    for(let i=0;i<3;i++)this._monster(c,[300,500,700][i],365,i,this.ball?.monster===i);
    // Visible pose makes hands, feet and body line up exactly with save collisions.
    c.save();c.strokeStyle='#b9f1ed';c.fillStyle='#b9f1ed';c.lineWidth=26;c.lineCap='round';c.globalAlpha=.5;
    for(const [a,b] of LIMBS){const p=this.body[a],q=this.body[b];if(!p||!q||p.v<.5||q.v<.5)continue;c.beginPath();c.moveTo(p.x,p.y);c.lineTo(q.x,q.y);c.stroke();}
    if(this.body[0]?.v>=.5)oval(c,this.body[0].x,this.body[0].y,25,30,'#b9f1ed');
    if([11,12,24,23].every(i=>this.body[i]?.v>=.5)){c.beginPath();[11,12,24,23].forEach((i,n)=>n?c.lineTo(this.body[i].x,this.body[i].y):c.moveTo(this.body[i].x,this.body[i].y));c.closePath();c.fill();}
    c.restore();
    for(const h of this.gloves){oval(c,h.x,h.y,25,29,'#ffe39a');oval(c,h.x-5,h.y-6,12,15,'#fff5d6');}
    const b=this.ball;
    if(b && ['windup','flight'].includes(this.phase)) {
      const t=b.target;
      c.save();c.strokeStyle='#ffe39a';c.lineWidth=4;c.setLineDash([9,8]);c.beginPath();c.arc(t.x,t.y,(this.kid?60:45)+Math.sin(this.time*5)*3,0,Math.PI*2);c.stroke();c.restore();
      const p=this.phase==='flight'?b.progress:0;
      const startX=[300,500,700][b.monster];
      const x=startX+(t.x-startX)*p,y=420+(t.y-420)*p-Math.sin(p*Math.PI)*75,r=12+(this.kid?42:25)*p*p;
      oval(c,x,570, r*.9,r*.22,'#102e3c44');
      c.save();c.translate(x,y);c.rotate(p*5);
      if (!drawGameSprite(c, 'soccer-ball', Math.floor(p*12), -r*1.24, -r*1.24, r*2.48)) {
        oval(c,0,0,r,r,'#fff8e7');
        c.fillStyle='#755d9e';c.beginPath();for(let i=0;i<5;i++){const a=i*Math.PI*2/5-Math.PI/2;c.lineTo(Math.cos(a)*r*.48,Math.sin(a)*r*.48);}c.closePath();c.fill();
        c.strokeStyle='#baa4cf';c.lineWidth=2;c.beginPath();c.arc(0,0,r*.85,0,Math.PI*2);c.stroke();
      }
      c.restore();
    }
    for(const p of this.particles){c.save();c.globalAlpha=Math.max(0,p.life);oval(c,p.x,p.y,5,5,p.color);c.restore();}
    text(c,'MONSTER GOALKEEPER',500,49,32);
    text(c,`${this.saves} SAVES   ·   ${Math.min(this.shots+1,this.total)} / ${this.total} SHOTS`,500,87,22,'#b9f1ed');
    text(c,this.message,500,133,25,this.flash>0&&this.saved?'#ffe39a':'#fff7df');
    text(c,this.hands?'Reach out with your hands to block!':'Hands, feet, or body — every block counts!',500,615,20,'#e0f5e8');
    c.restore();
  },
};
