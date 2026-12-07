import { drawGameSprite } from '../../engine/game-sprites.js';

// Projection matches export-beach-pool.py and mini-games' fixed south-side camera.
const length=Math.hypot(14,9.5),sin=14/length,cos=9.5/length;
const focal=650/(2*Math.tan(34*Math.PI/180));
export function project(x,z,y=0) {
  const dy=y-14.15,dz=z-9.5,depth=-(dy*sin+dz*cos);
  return {x:500+x*focal/depth,y:325-(dy*cos-dz*sin)*focal/depth,scale:focal/depth};
}
let background,actors;
function load() {
  if (!background&&typeof Image!=='undefined') {
    background=new Image();background.src=new URL('./assets/background.png',import.meta.url).href;
    actors=new Image();actors.src=new URL('./assets/actors.png',import.meta.url).href;
  }
}
function polygon(c,points,fill,stroke) {
  c.beginPath();points.forEach((p,i)=>i?c.lineTo(p.x,p.y):c.moveTo(p.x,p.y));c.closePath();
  if(fill){c.fillStyle=fill;c.fill();}if(stroke){c.strokeStyle=stroke;c.lineWidth=2;c.stroke();}
}
function plane(c,x0,z0,x1,z1,y,fill,stroke) {
  polygon(c,[[x0,z0],[x1,z0],[x1,z1],[x0,z1]].map(([x,z])=>project(x,z,y)),fill,stroke);
}
function text(c,value,x,y,size=20,color='#fff',align='left') {
  c.font=`800 ${size}px ui-rounded,system-ui,sans-serif`;c.textAlign=align;c.textBaseline='middle';c.fillStyle=color;c.fillText(value,x,y);
}
function actor(c,index,x,z,y=0,alpha=1,bob=0) {
  const p=project(x,z,y+.89),size=p.scale*2.5;
  const foot=project(x,z,y+.02);
  c.save();c.globalAlpha=alpha;
  c.fillStyle='#153e4833';c.beginPath();c.ellipse(foot.x,foot.y,foot.scale*.4,foot.scale*.16,0,0,Math.PI*2);c.fill();
  if(actors?.complete&&actors.naturalWidth)c.drawImage(actors,index%8*256,Math.floor(index/8)*256,256,256,p.x-size/2,p.y-size/2+bob,size,size);
  else {c.fillStyle=index<8?'#70caff':'#ffb4d0';c.beginPath();c.arc(p.x,p.y,p.scale*.4,0,Math.PI*2);c.fill();}
  c.restore();
}
function ball(c,x,z,height,spin,alpha=1) {
  const p=project(x,z,height),r=.4*p.scale;
  c.save();c.globalAlpha=alpha;
  const shadow=project(x,z,.67);
  c.fillStyle='#103e422e';c.beginPath();c.ellipse(shadow.x,shadow.y,r*.8,r*.25,0,0,Math.PI*2);c.fill();
  if(!drawGameSprite(c,'beach-ball',Math.floor(spin*2),p.x-r*1.24,p.y-r*1.24,r*2.48)) {
    c.fillStyle='#ff635d';c.beginPath();c.arc(p.x,p.y,r,0,Math.PI*2);c.fill();
  }
  c.restore();
}
export function renderPool(c,{W,H,t=0},g) {
  load();const fit=Math.min(W/1000,H/650),ox=(W-1000*fit)/2,oy=(H-650*fit)/2;
  c.fillStyle='#b6d48c';c.fillRect(0,0,W,H);
  c.save();c.translate(ox,oy);c.scale(fit,fit);
  // Enlarge the world around the pool; keep the HUD at its original size.
  c.save();c.beginPath();c.rect(0,0,1000,650);c.clip();
  c.translate(500,340);c.scale(1.22,1.22);c.translate(-500,-340);
  if(background?.complete&&background.naturalWidth)c.drawImage(background,0,0,1000,650);
  else {
    plane(c,-9,-9,9,9,0,'#f5dfb5');plane(c,-6.5,-6.5,6.5,6.5,.06,'#39cce6','#fffaf0');
    plane(c,-2.5,-2.5,2.5,2.5,.65,'#ffb347','#ff8a73');
  }
  // Subtle surface ripples keep the baked setting alive without moving the camera.
  for(let i=0;i<22;i++) {
    const x=-5.6+(i*3.7)%11.2,z=-5.6+(i*6.3)%11.2;
    if(Math.abs(x)<3&&Math.abs(z)<3)continue;
    const p=project(x,z,.1);c.strokeStyle=`rgba(235,255,255,${.12+.1*Math.sin(t*1.5+i)})`;c.lineWidth=1.5;
    c.beginPath();c.moveTo(p.x,p.y);c.lineTo(p.x+p.scale*.4,p.y);c.stroke();
  }
  // Mark precisely the hit width, only over the raft, as in the source game.
  for(const w of g.schedule) {
    if(!w.settled||(-6.5+w.speed*Math.max(0,g.time-w.launch))>2.9||g.time<w.at)continue;
    c.save();c.globalAlpha=g.time<w.launch?.24+.12*Math.sin(t*9):.15;
    if(w.axis==='z')plane(c,w.lane-.7,-2.5,w.lane+.7,2.5,.675,'#d81e5b');
    else plane(c,-2.5,w.lane-.7,2.5,w.lane+.7,.675,'#d81e5b');
    c.restore();
  }
  const edge=2.5-Math.max(Math.abs(g.me.x),Math.abs(g.me.y));
  if(edge<.6&&g.phase==='play') {
    c.save();c.globalAlpha=.4+.25*Math.sin(t*8);plane(c,-2.5,-2.5,2.5,2.5,.69,null,'#f04458');c.restore();
  }
  const entries=[];
  for(const b of g.bots) {
    const side={top:0,bottom:1,left:2,right:3}[b.side],p=g._botPos(b);
    entries.push({z:p.y,draw(){
      actor(c,side*2+(b.state==='aim'?1:0),p.x,p.y,.03);
      if(b.state==='aim')ball(c,p.x,p.y,1.5,Math.sin(t*3));
    }});
  }
  const me=g.me;
  entries.push({z:me.y,draw(){
    const angle=me.face||0,side=Math.abs(Math.cos(angle))>Math.abs(Math.sin(angle))?(Math.cos(angle)>0?3:2):(Math.sin(angle)>0?1:0);
    const moving=Math.hypot(me.vx,me.vy)>.3,frame=moving?Math.floor(t*9)%2:0;
    const blink=me.grace>0&&Math.floor(t*12)%2===0?.45:1;
    if(me.swim) {
      const p=project(me.swim.x,me.swim.y,.15),r=p.scale*(.5+me.swim.t*.8);
      c.strokeStyle='#e8ffff';c.lineWidth=3;c.beginPath();c.ellipse(p.x,p.y,r,r*.4,0,0,Math.PI*2);c.stroke();
      actor(c,8+side*2,me.swim.x,me.swim.y,-.55,1-Math.min(1,me.swim.t));
    } else {
      const foot=project(me.x,me.y,.69);c.strokeStyle='#fff9bf';c.lineWidth=3;c.beginPath();c.ellipse(foot.x,foot.y,foot.scale*.5,foot.scale*.2,0,0,Math.PI*2);c.stroke();
      actor(c,8+side*2+frame,me.x,me.y,.65,blink,moving?Math.sin(t*15)*1.5:0);
    }
  }});
  for(const b of g.balls)entries.push({z:b.y,draw:()=>ball(c,b.x,b.y,1.1,b.spin,b.fade)});
  entries.sort((a,b)=>a.z-b.z).forEach(e=>e.draw());
  c.restore();
  // Compact cards leave the pool and warning lanes clear.
  c.fillStyle='#123a4be6';c.beginPath();c.roundRect(22,20,310,88,18);c.fill();
  text(c,'BEACH BALL DODGE',40,45,23);text(c,`WAVE ${g.wave}  ·  ${g.dodged} DODGED`,40,78,17,'#bcefeb');
  c.fillStyle='#123a4be6';c.beginPath();c.roundRect(815,20,163,88,18);c.fill();
  text(c,`${Math.floor(g.time)}s`,896,49,30,'#fff4bb','center');text(c,'STAY DRY',896,82,14,'#bcefeb','center');
  if(g.phase==='ready'||g.msgT>0||g.phase==='splash') {
    const message=g.phase==='ready'?(g.ready>1?'Stay on the square float!':'Get ready!'):g.message;
    c.fillStyle='#123a4be6';c.beginPath();c.roundRect(235,548,530,66,18);c.fill();text(c,message,500,581,23,'#fff','center');
  }
  text(c,g.kid?'Step out of the pink lanes · The edges keep you safe':'Dodge the pink lanes · Don’t get pushed into the pool',500,633,16,'#173f48','center');
  c.restore();
}
