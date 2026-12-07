import { drawReusedArt } from '../../engine/reused-art.js';
import { say } from '../../engine/voice.js';
const NAMES = ['index', 'middle', 'ring', 'pinky'];
const LINKS = [[0,1,2,3,4],[0,5,6,7,8],[5,9,10,11,12],[9,13,14,15,16],[13,17,18,19,20],[0,17]];
export const fingerGarden = {
  title: 'Finger Garden', usesFingers: true, drawsHands: true,
  start(engine) {
    this.engine = engine; engine._loadGrip(); this.round = 0; this.flowers = 0; this.hold = 0;
    this.last = {}; this.armed = {}; this.cooldown = 0; this.key = null;
    this.onKey = e => {
      if (e.target.closest?.('input,select,textarea') || e.repeat || engine.state !== 'running') return;
      if (/^[0-5]$/.test(e.key)) this.key = {count: Number(e.key)};
      const n = 'qwer'.indexOf(e.key.toLowerCase());
      if (n >= 0) this.key = {tap: NAMES[n]};
    };
    this.onBlur = () => { this.key = null; this.hold = 0; this.armed = {}; };
    addEventListener('keydown', this.onKey); addEventListener('blur', this.onBlur);
    this.next();
  },
  next() {
    // Each set practices every count and each finger, with no repeated adjacent target.
    const sequence = [1,2,'index',3,'middle',4,'ring',5,'pinky',0];
    const value = sequence[this.round % sequence.length];
    this.target = typeof value === 'number' ? {count:value} : {tap:value};
    this.hold = 0; this.holdSide = null; this.armed = {}; this.last = {};
    say(this.prompt());
  },
  prompt() { return this.target.tap ? `Tap your ${this.target.tap} finger to your thumb` : `Hold up ${this.target.count} finger${this.target.count === 1 ? '' : 's'} on one hand`; },
  update(dt, input) {
    if (this.cooldown > 0) {
      this.cooldown -= dt; this.key = null;
      if (this.cooldown <= 0) this.next();
      return;
    }
    let matched = null, tapped = false;
    for (const side of ['left','right']) {
      const f = input.hands[side].fingers;
      if (!f) { delete this.armed[side]; continue; }
      if (this.target.tap) {
        // Require a visible separation before contact; a held pinch cannot score again.
        if (f.sample !== this.last[side]) {
          if (!f.touches[this.target.tap]) this.armed[side] = true;
          else if (this.armed[side]) tapped = true;
        }
      } else if (f.count === this.target.count) matched = side;
      this.last[side] = f.sample;
    }
    if (matched && matched === this.holdSide) this.hold += dt;
    else { this.hold = 0; this.holdSide = matched; }
    const keyboard = this.key && (this.target.tap ? this.key.tap === this.target.tap : this.key.count === this.target.count);
    this.key = null;
    if (tapped || this.hold >= (input.kidMode ? 0.55 : 0.85) || keyboard) {
      this.flowers++; this.round++; this.cooldown = 1.3; this.hold = 0;
      say(this.flowers % 10 === 0 ? 'A whole garden! Keep growing!' : 'Beautiful!');
    }
  },
  render(c, input) {
    const {W,H,hands} = input;
    c.save();
    const bg = c.createLinearGradient(0,0,0,H); bg.addColorStop(0,'#112745'); bg.addColorStop(1,'#1e584b');
    c.fillStyle = bg; c.fillRect(0,0,W,H);
    c.textAlign = 'center'; c.textBaseline = 'middle';
    const text = (s,y,size,color='#fff') => { c.fillStyle=color;c.font=`700 ${size}px system-ui`;c.fillText(s,W/2,y,W*.92); };
    text('FINGER GARDEN', H*.09, Math.min(30,W*.05),'#9de4c4');
    text(this.cooldown > 0 ? 'You grew a flower!' : this.prompt(), H*.20, Math.min(38,W*.055));
    text('Either hand • Keep your palm facing the camera', H*.29, Math.min(19,W*.031),'#c5e3e9');
    const available = Object.values(hands).some(h=>h.fingers);
    text(this.engine.sim ? 'Keyboard: 0–5 fingers • Q/W/E/R thumb taps' : this.engine.grip.failed ? 'Finger tracking unavailable • Reopen the game to retry' : !this.engine.grip.ready ? 'Loading finger tracking…' : available ? Object.entries(hands).filter(([,h])=>h.fingers).map(([s,h])=>`${s}: ${h.fingers.count} fingers`).join('     ') : 'Raise a hand near your shoulder. Move closer in good light.', H*.37, Math.min(20,W*.033),'#ffe8a3');
    for (const h of Object.values(hands)) {
      const f = h.fingers; if (!f) continue;
      c.strokeStyle = '#8feee1'; c.lineWidth = 4; c.lineCap = 'round';
      for (const chain of LINKS) {
        c.beginPath(); chain.forEach((n,i)=>{ const p=f.landmarks[n]; i?c.lineTo(p.x,p.y):c.moveTo(p.x,p.y); }); c.stroke();
      }
      f.landmarks.forEach((p,i)=>{c.fillStyle=[4,8,12,16,20].includes(i)?'#ffe19a':'#fff';c.beginPath();c.arc(p.x,p.y,5,0,Math.PI*2);c.fill();});
    }
    c.fillStyle='#ffffff30';c.fillRect(W*.25,H*.45,W*.5,10);
    c.fillStyle='#ffe19a';c.fillRect(W*.25,H*.45,W*.5*Math.min(1,this.hold/(input.kidMode ? .55 : .85)),10);
    const total = Math.min(this.flowers,10);
    for(let i=0;i<total;i++) {
      const x=W*(.08+i*.093), y=H*(.76+.035*Math.sin(i*2));
      const size = Math.min(W * .085, H * .22);
      if (drawReusedArt(c, ['flower','tulip','blossom'][i%3], x-size/2, H*.93-size, size)) continue;
      c.strokeStyle='#6ad794';c.lineWidth=5;c.beginPath();c.moveTo(x,H*.93);c.lineTo(x,y);c.stroke();
      c.fillStyle=['#ff91bc','#c3a2ff','#ffcf70'][i%3];
      for(let k=0;k<6;k++){const a=k*Math.PI/3;c.beginPath();c.arc(x+Math.cos(a)*15,y+Math.sin(a)*15,12,0,Math.PI*2);c.fill();}
      c.fillStyle='#fff0a8';c.beginPath();c.arc(x,y,9,0,Math.PI*2);c.fill();
    }
    text(`${this.flowers} flowers grown • Take your time`,H*.58,Math.min(24,W*.04),'#c5e3e9');
    if (this.engine.sim) text('Keyboard alternative: 0–5 • Q index / W middle / E ring / R pinky',H*.97,Math.min(15,W*.024),'#c5e3e9');
    c.restore();
  },
  onPause() { this.onBlur(); },
  onResume() { this.onBlur(); },
  stop() { removeEventListener('keydown',this.onKey);removeEventListener('blur',this.onBlur); },
};
