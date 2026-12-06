// All geometry uses mirrored camera pixels, with a fixed face-on body reference.
export function jointAngle(a, b, c) {
  const ux=a.x-b.x, uy=a.y-b.y, vx=c.x-b.x, vy=c.y-b.y;
  const length=Math.hypot(ux,uy)*Math.hypot(vx,vy);
  return length ? Math.acos(Math.max(-1,Math.min(1,(ux*vx+uy*vy)/length)))*180/Math.PI : 0;
}
export function boardBody(input) {
  const p=input.player, m=p?.metrics, lm=p?.lm;
  if(!p?.present || !m?.shouldersOk || !lm || !(m.scale>0))return null;
  const seen=i=>lm[i]?.v>=.5 && lm[i].x>=0 && lm[i].x<=input.view.vw && lm[i].y>=0 && lm[i].y<=input.view.vh;
  const torso=m.hipMid && [11,12,23,24].every(seen) ? Math.hypot(m.shoulderMid.x-m.hipMid.x,m.shoulderMid.y-m.hipMid.y) : null;
  return {lm,m,seen,torso,feet:[23,24,25,26,27,28].every(seen)};
}
export function sideways(body, reference, side) {
  if(!body || !reference)return false;
  const {lm,m,torso}=body;
  const ratio=torso && reference.torso ? Math.max(.8,Math.min(1.25,torso/reference.torso)) : 1;
  const width=Math.abs(lm[11].x-lm[12].x)/(reference.width*ratio);
  // A partial turn is enough. Looking clearly away still rejects the stance;
  // a briefly hidden nose can use the stronger shoulder-profile cue instead.
  if(!body.seen(0))return width<.7;
  return width<.86 && side*(lm[0].x-m.shoulderMid.x)>-reference.scale*ratio*.04;
}
function segmentRect(a,b,r){
  // Liang–Barsky clipping, including fast strikes that cross the whole board in one frame.
  const dx=b.x-a.x,dy=b.y-a.y;let low=0,high=1;
  for(const [p,q] of [[-dx,a.x-r.x],[dx,r.x+r.w-a.x],[-dy,a.y-r.y],[dy,r.y+r.h-a.y]]){
    if(p===0){if(q<0)return false;continue;}
    const t=q/p;if(p<0)low=Math.max(low,t);else high=Math.min(high,t);
    if(low>high)return false;
  }
  return true;
}
export class StrikeTracker {
  constructor(){this.previous=new Map();this.ready=new Map();this.motion=new Map();}
  reset(){this.previous.clear();this.ready.clear();this.motion.clear();}
  update(body,reference,board,dt,canScore=true){
    if(!body || !reference || dt<=0 || dt>.15){this.reset();return null;}
    let hit=null;
    for(const kind of ['punch','kick'])for(let side=0;side<2;side++){
      const ids=kind==='punch'?[11+side,13+side,15+side]:[23+side,25+side,27+side];
      const key=kind+side;
      // The far elbow/knee often disappears in a sideways stance. Root and
      // endpoint still describe the strike; use the joint angle when visible.
      if(![ids[0],ids[2]].every(body.seen)){
        this.previous.delete(key);this.ready.delete(key);this.motion.delete(key);continue;
      }
      const [root,joint,end]=ids.map(i=>body.lm[i]);
      const local=(end.x-root.x)/reference.scale;
      const recovered=Math.abs(local)<(kind === 'punch' ? 0.9 : 0.8) && (kind==='punch' || end.y>root.y+reference.scale*.5);
      if(recovered && !this.ready.get(key)){
        this.ready.set(key,true);this.motion.set(key,{base:local,window:0});
      }
      const point={x:500+(end.x-reference.x)/reference.scale*220,y:240+(end.y-reference.y)/reference.scale*90};
      const previous=this.previous.get(key);
      this.previous.set(key,{...point,local});
      const motion=this.motion.get(key);
      if(motion)motion.window=Math.max(0,motion.window-dt);
      if(!board || !previous || kind!==board.kind || !this.ready.get(key))continue;
      const speed=(local-previous.local)*board.side/dt;
      const excursion=(local-motion.base)*board.side;
      // Remember the extension's speed through contact, rather than demanding
      // maximum speed, a straight joint and contact in one camera frame.
      if(speed>(board.kid ? 0.45 : 0.65) && excursion>.24)motion.window=.38;
      // A clear retraction ends the strike, so returning through a board cannot hit.
      if(speed<-.45)motion.window=0;
      const reach=(end.x-root.x)*board.side/reference.scale;
      const straight=!body.seen(ids[1]) || jointAngle(root,joint,end)>(kind==='punch'?105:108);
      const lifted=kind==='punch' || end.y<reference.footY-reference.scale*.18;
      const pad=board.kid?25:22;
      const r={x:board.x-board.w/2-pad,y:board.y-board.h/2-pad,w:board.w+pad*2,h:board.h+pad*2};
      if(canScore && motion.window>0 && reach>.65 && straight && lifted && segmentRect(previous,point,r)){
        this.ready.set(key,false);motion.window=0;hit=kind;
      }
    }
    return hit;
  }
}
