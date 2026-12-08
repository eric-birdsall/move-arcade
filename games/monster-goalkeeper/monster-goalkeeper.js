import { drawGameSprite } from '../../engine/game-sprites.js';
// Monster Goalkeeper: one friendly monster kicks soft balls at your goal. A golden circle shows
// where each ball is going, placed somewhere you aren't, so you have to move. A save is any part
// of you (hands, arms, head, body, legs, feet) in the circle when the ball arrives.
// Close (laptop) or Middle (waist up): the circles come within reach of your arms and head.
import { say } from '../../engine/voice.js';
import { settings } from '../../engine/settings.js';
import { segmentHitsCircle } from '../../engine/signals.js';
import { saveResult, topScores } from '../../engine/storage.js';

const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
// Seconds of wind-up and of flight per shot. Little kids start slow and speed up a little each
// shot: about 4.3 s per shot at first, 3.3 s by the eighth (normal mode stays at about 3 s).
export function shotTimes(kid, shot, total) {
  if (!kid) return { windup: 1.05, flight: 1.9 };
  const k = clamp(shot / Math.max(1, total - 1), 0, 1);
  return { windup: 1.5 - 0.35 * k, flight: 2.8 - 0.65 * k };
}
// The golden circle's radius, in the game's 1000 × 650 units: what you see is what counts.
const CIRCLE = { kid: 60, normal: 45 };
// A body part's own size, as drawn: hand, limb half-width, head.
const PART = { hand: 22, limb: 13, head: 28 };
const GOAL = { x0: 100, x1: 900, y0: 180, y1: 570 };
const COLOR = '#80d9aa';
const LIMBS = [[11,12],[11,23],[12,24],[23,24],[11,13],[13,15],[12,14],[14,16],[23,25],[25,27],[24,26],[26,28],[27,31],[28,32]];
function oval(c, x, y, rx, ry, color) {
  c.fillStyle = color; c.beginPath(); c.ellipse(x,y,rx,ry,0,0,Math.PI*2); c.fill();
}
function text(c, label, x, y, size, color = '#fff7df') {
  c.font = `800 ${size}px ui-rounded, system-ui, sans-serif`; c.fillStyle = color;
  c.textAlign = 'center';
  // A soft dark outline keeps the words readable on the sky and the grass.
  c.save(); c.lineJoin = 'round'; c.lineWidth = Math.max(4, size * 0.22); c.strokeStyle = 'rgba(12,30,48,.65)';
  c.strokeText(label,x,y); c.restore();
  c.fillText(label,x,y);
}

// ---------- the stadium (drawn once per screen size; see _scene) ----------
// You're the keeper, seen from just behind your goal: the pitch runs away from you to the stands.
const HORIZON = 300; // where the pitch meets the far stands
const KICKER = { x: 775, y: 360 }; // off to one side, so you can stand in the middle and still see it
const BALL_FROM = { x: 728, y: 410 }; // the kicker's foot
// The pitch in perspective: X in goal half-widths (a post is ±1), depth d from the goal line (in
// the same units), to screen. The goal line itself (d = 0) is the bottom of the goal.
function pitch(X, d) {
  const z = 1 + d * 0.8;
  return { x: 500 + X * 400 / z, y: HORIZON + (GOAL.y1 - HORIZON) / z };
}
function drawStadium(c) {
  // Sky
  const sky = c.createLinearGradient(0, 0, 0, HORIZON);
  sky.addColorStop(0, '#5aa7e0'); sky.addColorStop(1, '#bfe2f6');
  c.fillStyle = sky; c.fillRect(0, 0, 1000, HORIZON);
  // Stands: a roof, then rows of fans in team colours
  c.fillStyle = '#2d3a4a'; c.fillRect(0, 150, 1000, 12);
  c.fillStyle = '#5b6878'; c.fillRect(0, 162, 1000, HORIZON - 162);
  const fans = ['#f4f1e8', '#e2534b', '#ffd35c', '#4f8fe0', '#f29bc0', '#7fd18a', '#30343b'];
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let row = 0; row < 9; row++) {
    const y = 172 + row * 11.5, step = 9;
    c.fillStyle = row % 2 ? '#56626f' : '#4d5865'; c.fillRect(0, y - 6, 1000, 11.5);
    for (let x = (row % 2) * 4; x < 1000; x += step) {
      c.fillStyle = fans[Math.floor(rnd() * fans.length)];
      c.beginPath(); c.arc(x + rnd() * 2, y + rnd() * 2, 3.3, 0, Math.PI * 2); c.fill();
    }
  }
  // Advertising boards along the far touchline
  const boards = ['#e2534b', '#2f6fd0', '#f2b632', '#24a866'];
  for (let i = 0; i < 10; i++) {
    c.fillStyle = boards[i % boards.length]; c.fillRect(i * 100, HORIZON - 14, 100, 14);
    c.fillStyle = 'rgba(255,255,255,.75)'; c.fillRect(i * 100 + 22, HORIZON - 9, 56, 4);
  }
  // Grass, mowed in stripes that get wider as they come toward you
  c.fillStyle = '#3f9a49'; c.fillRect(0, HORIZON, 1000, 650 - HORIZON);
  for (let k = 0; k < 40; k++) {
    const a = pitch(0, k * 0.4), b = pitch(0, (k + 1) * 0.4);
    if (b.y < HORIZON + 1) break;
    if (k % 2) continue;
    c.fillStyle = '#48a853'; c.fillRect(0, b.y, 1000, a.y - b.y);
  }
  // Below the goal line too (where you stand)
  c.fillStyle = '#48a853'; c.fillRect(0, GOAL.y1, 1000, 650 - GOAL.y1);
  // Pitch markings: goal line, six-yard box, penalty box, penalty spot and the arc
  c.strokeStyle = 'rgba(255,255,255,.9)'; c.lineCap = 'round';
  const line = (pts, w) => {
    c.lineWidth = w; c.beginPath();
    pts.forEach(([X, d], i) => { const p = pitch(X, d); i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y); });
    c.stroke();
  };
  line([[-12, 0], [12, 0]], 5);
  line([[-2.5, 0], [-2.5, 1.5], [2.5, 1.5], [2.5, 0]], 4);
  line([[-5.5, 0], [-5.5, 4.5], [5.5, 4.5], [5.5, 0]], 3);
  const spot = pitch(0, 3);
  c.fillStyle = 'rgba(255,255,255,.9)'; c.beginPath(); c.ellipse(spot.x, spot.y, 5, 2.2, 0, 0, Math.PI * 2); c.fill();
  const arc = [];
  for (let a = -0.93; a <= 0.93; a += 0.06) arc.push([Math.sin(a) * 2.5, 3 + Math.cos(a) * 2.5]);
  line(arc.filter(([, d]) => d >= 4.5), 3);
}

// The goal, from behind: round white posts and crossbar, the net's roof and sides running back
// toward you, and the back netting you look through, a fine diamond mesh.
function drawGoal(c) {
  const { x0, x1, y0, y1 } = GOAL, P = 9; // post radius
  // Shadows of the frame on the grass
  c.fillStyle = 'rgba(10,40,20,.22)';
  c.beginPath(); c.ellipse(x0, y1 + 4, 26, 6, 0, 0, Math.PI * 2); c.ellipse(x1, y1 + 4, 26, 6, 0, 0, Math.PI * 2); c.fill();
  // Net roof and sides: panels from the frame out to the edges of the screen (the back of the net
  // is behind you, nearer than the posts)
  const back = { x0: -60, x1: 1060, y0: 95, y1: 700 };
  c.save();
  c.strokeStyle = 'rgba(255,255,255,.35)'; c.lineWidth = 1.2;
  const panel = (a, b, A, B, n, m) => {
    // a-b: the edge on the frame; A-B: the same edge at the back. n lines across, m lines along.
    const lerp = (p, q, t) => ({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t });
    c.fillStyle = 'rgba(255,255,255,.05)';
    c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.lineTo(B.x, B.y); c.lineTo(A.x, A.y); c.closePath(); c.fill();
    for (let i = 0; i <= n; i++) {
      const p = lerp(a, b, i / n), q = lerp(A, B, i / n);
      c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(q.x, q.y); c.stroke();
    }
    for (let j = 1; j <= m; j++) {
      const t = Math.pow(j / m, 1.6); // closer lines spread out, like the mesh coming toward you
      const p = lerp(a, A, t), q = lerp(b, B, t);
      c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(q.x, q.y); c.stroke();
    }
  };
  panel({ x: x0, y: y0 }, { x: x1, y: y0 }, { x: back.x0, y: back.y0 }, { x: back.x1, y: back.y0 }, 32, 5); // roof
  panel({ x: x0, y: y0 }, { x: x0, y: y1 }, { x: back.x0, y: back.y0 }, { x: back.x0, y: back.y1 }, 14, 5); // left
  panel({ x: x1, y: y0 }, { x: x1, y: y1 }, { x: back.x1, y: back.y0 }, { x: back.x1, y: back.y1 }, 14, 5); // right
  c.restore();
  // Posts and crossbar: white tubes, lit from the left
  const post = (x) => {
    const g = c.createLinearGradient(x - P, 0, x + P, 0);
    g.addColorStop(0, '#ffffff'); g.addColorStop(0.55, '#eef2f4'); g.addColorStop(1, '#a9b4bc');
    c.fillStyle = g; c.fillRect(x - P, y0 - P, P * 2, y1 - y0 + P);
  };
  post(x0); post(x1);
  const bar = c.createLinearGradient(0, y0 - P, 0, y0 + P);
  bar.addColorStop(0, '#ffffff'); bar.addColorStop(0.55, '#eef2f4'); bar.addColorStop(1, '#a9b4bc');
  c.fillStyle = bar; c.fillRect(x0 - P, y0 - P, x1 - x0 + P * 2, P * 2);
  // The back netting, between you and the pitch: a faint diamond mesh over the whole view
  c.save();
  c.strokeStyle = 'rgba(255,255,255,.13)'; c.lineWidth = 1;
  for (let k = -700; k < 1700; k += 24) {
    c.beginPath(); c.moveTo(k, 0); c.lineTo(k + 650, 650); c.stroke();
    c.beginPath(); c.moveTo(k + 650, 0); c.lineTo(k, 650); c.stroke();
  }
  c.restore();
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
    const R = this.kid ? CIRCLE.kid : CIRCLE.normal;
    // How high and low the circle may go: within the player's reach.
    const m = input.player?.metrics;
    const shoulder = m?.shoulderMid && input.view?.box ? input.view.toScreen(m.shoulderMid).y/input.H*650 : 290;
    const hip = m?.hipMid && input.view?.box ? input.view.toScreen(m.hipMid).y/input.H*650 : shoulder + 190;
    const high = clamp(shoulder - (this.hands ? 120 : 85), GOAL.y0 + R + 8, 400);
    const low = clamp(this.hands ? shoulder + 110 : hip + 65, high + 40, GOAL.y1 - R - 8);
    const x0 = GOAL.x0 + R + 10, x1 = GOAL.x1 - R - 10;
    // Somewhere you aren't: the circle should touch no part of you right now, with room to spare.
    // Prefer the other side from the last shot, so you move back and forth.
    const seen = this.body.some(p => p?.v >= 0.5) || this.gloves.length > 0;
    const cx = this._centerX();
    let target = null, best = -Infinity;
    for (let i = 0; i < 60; i++) {
      const t = {x: x0 + Math.random()*(x1-x0), y: high + Math.random()*(low-high)};
      if (!seen) { target = t; break; }
      const otherSide = this.lastSide == null || Math.sign(t.x - cx) !== this.lastSide;
      const score = Math.min(this._gap(t, R), 60) + (otherSide ? 40 : 0) + Math.random()*10;
      if (score > best) { best = score; target = t; }
    }
    this.lastSide = Math.sign(target.x - cx);
    const headTop = this._headTop();
    const where = headTop != null && target.y + R < headTop ? 'Up high!' : target.x < cx ? 'To your left!' : 'To your right!';
    this.ball = {target, progress:0};
    this.times = shotTimes(this.kid, this.shots, this.total);
    this.phase = 'windup'; this.clock = this.times.windup;
    this.message = where;
    say(this.message, {force:true});
  },
  _visible(i) { return this.body[i]?.v >= 0.5 ? this.body[i] : null; },
  // The middle of you across the goal (shoulders, else hands), for "left" and "right".
  _centerX() {
    const a = this._visible(11), b = this._visible(12);
    if (a && b) return (a.x + b.x) / 2;
    if (this.gloves.length) return this.gloves.reduce((s, h) => s + h.x, 0) / this.gloves.length;
    return 500;
  },
  _headTop() {
    const n = this._visible(0);
    return n ? n.y - PART.head : null;
  },
  // How far the nearest part of you is from the circle's edge (negative: inside it).
  _gap(t, R) {
    let gap = Infinity;
    const d = (x, y) => Math.hypot(x - t.x, y - t.y);
    for (const h of this.gloves) gap = Math.min(gap, d(h.x, h.y) - PART.hand - R);
    const n = this._visible(0);
    if (n) gap = Math.min(gap, d(n.x, n.y) - PART.head - R);
    for (const [a, b] of LIMBS) {
      const p = this._visible(a), q = this._visible(b);
      if (!p || !q) continue;
      const vx = q.x - p.x, vy = q.y - p.y, L = vx*vx + vy*vy || 1;
      const k = clamp(((t.x - p.x)*vx + (t.y - p.y)*vy) / L, 0, 1);
      gap = Math.min(gap, d(p.x + vx*k, p.y + vy*k) - PART.limb - R);
    }
    if (this._inTorso(t)) gap = Math.min(gap, -R);
    return gap;
  },
  _inTorso(t) {
    const poly = [11,12,24,23].map(i => this._visible(i));
    if (poly.some(p => !p)) return false;
    let inside = false;
    for (let i=0,j=3;i<4;j=i++) {
      const a=poly[i], b=poly[j];
      if ((a.y>t.y)!==(b.y>t.y) && t.x<(b.x-a.x)*(t.y-a.y)/(b.y-a.y)+a.x) inside=!inside;
    }
    return inside;
  },
  // A save: any part of you in the circle. Hands sweep between frames, so a quick reach still counts.
  _blocks(t) {
    const R = this.kid ? CIRCLE.kid : CIRCLE.normal;
    if (this.gloves.some(h => segmentHitsCircle(h.px,h.py,h.x,h.y,t.x,t.y,R+PART.hand))) return true;
    return this._gap(t, R) < 0;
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
    else if (this.phase==='windup' && this.clock<=0) { this.phase='flight'; this.clock=this.times.flight; }
    else if (this.phase==='flight') {
      this.ball.progress=clamp(1-this.clock/this.times.flight,0,1);
      // Only catch near the keeper, never while the ball is still at the kicker.
      if (this.ball.progress>=0.84 && this._blocks(this.ball.target)) this._resolve(true);
      else if (this.clock<=0) this._resolve(false);
    } else if (this.phase==='feedback' && this.clock<=0) {
      if (this.shots>=this.total) this._finish();
      else this._newShot(input);
    }
  },
  _monster(c,x,y) {
    const active = !!this.ball;
    c.save(); c.translate(x,y);
    const kick=active && this.phase==='flight' ? Math.max(0,1-this.ball.progress*5) : 0;
    oval(c,0,53,50,10,'#173a4466');
    const sprite = drawGameSprite(c, 'dragon', (kick>0?2:0)+Math.floor(this.time*5)%2, -85, -102-kick*10, 170, 170);
    if (sprite) { c.restore(); return; }
    oval(c,-22,38,16,19,COLOR); oval(c,24+kick*25,38-kick*18,18,16,COLOR);
    oval(c,0,0,45,48,COLOR);
    c.fillStyle='#fff1bf';
    for (const side of [-1,1]) { c.beginPath();c.moveTo(side*24,-32);c.lineTo(side*32,-65);c.lineTo(side*9,-41);c.fill(); }
    for (const side of [-1,1]) { oval(c,side*17,-9,12,15,'#fff');oval(c,side*17,-6,5,8,'#243748'); }
    c.strokeStyle='#334554';c.lineWidth=4;c.beginPath();c.arc(0,10,17,0.15,Math.PI-0.15);c.stroke();
    oval(c,-43,9+Math.sin(this.time*3)*5,12,17,COLOR);oval(c,43,9,12,17,COLOR);
    c.restore();
  },
  render(c,input) {
    const {W,H}=input;
    c.save();c.scale(W/1000,H/650);
    // The pitch, stands and goal don't change: draw them once per screen size.
    if (!this._bg || this._bg.width !== Math.round(W) || this._bg.height !== Math.round(H)) {
      this._bg = document.createElement('canvas');
      this._bg.width = Math.round(W); this._bg.height = Math.round(H);
      const g = this._bg.getContext('2d'); g.scale(W/1000, H/650);
      drawStadium(g);
      this._bgGoal = document.createElement('canvas');
      this._bgGoal.width = this._bg.width; this._bgGoal.height = this._bg.height;
      const n = this._bgGoal.getContext('2d'); n.scale(W/1000, H/650);
      drawGoal(n);
    }
    c.drawImage(this._bg,0,0,1000,650);
    this._monster(c,KICKER.x,KICKER.y);
    c.drawImage(this._bgGoal,0,0,1000,650);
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
      c.save();c.strokeStyle='#ffe39a';c.lineWidth=4;c.setLineDash([9,8]);c.beginPath();c.arc(t.x,t.y,this.kid?CIRCLE.kid:CIRCLE.normal,0,Math.PI*2);c.stroke();
      c.globalAlpha=.16+.08*Math.sin(this.time*5);c.fillStyle='#ffe39a';c.fill();c.restore();
      const p=this.phase==='flight'?b.progress:0;
      const x=BALL_FROM.x+(t.x-BALL_FROM.x)*p,y=BALL_FROM.y+(t.y-BALL_FROM.y)*p-Math.sin(p*Math.PI)*75,r=10+(this.kid?44:27)*p*p;
      const ground=BALL_FROM.y+(GOAL.y1-BALL_FROM.y)*p;
      oval(c,x,ground+r*.5, r*.9,r*.22,'#0a281444');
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
    text(c,'Get any part of you in the golden circle!',500,615,20,'#e0f5e8');
    c.restore();
  },
};
