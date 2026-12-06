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
  if(!body || !reference || !body.seen(0))return false;
  const {lm,m,torso}=body;
  const scale=torso && reference.torso ? reference.scale*torso/reference.torso : reference.scale;
  const compressed=Math.abs(lm[11].x-lm[12].x)<reference.width*(scale/reference.scale)*.76;
  const facing=side*(lm[0].x-m.shoulderMid.x)>scale*.07;
  return compressed && facing;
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
  constructor(){this.previous=new Map();this.ready=new Map();}
  reset(){this.previous.clear();this.ready.clear();}
  update(body,reference,board,dt){
    if(!body || !reference){this.reset();return null;}
    let hit=null;
    for(const kind of ['punch','kick'])for(let side=0;side<2;side++){
      const ids=kind==='punch'?[11+side,13+side,15+side]:[23+side,25+side,27+side];
      const key=kind+side;
      if(!ids.every(body.seen)){this.previous.delete(key);this.ready.delete(key);continue;}
      const [root,joint,end]=ids.map(i=>body.lm[i]);
      const local=(end.x-root.x)/reference.scale;
      const close=Math.abs(local)<(kind === 'punch' ? 0.65 : 0.55);
      const recovered=kind==='punch' ? close : close && end.y>root.y+reference.scale*.65;
      if(recovered)this.ready.set(key,true);
      const point={x:500+(end.x-reference.x)/reference.scale*220,y:240+(end.y-reference.y)/reference.scale*90};
      const previous=this.previous.get(key);
      this.previous.set(key,{...point,local});
      if(!board || !previous || dt<=0 || dt>.15 || kind!==board.kind || !this.ready.get(key))continue;
      const extensionSpeed=(local-previous.local)*board.side/dt;
      const reach=(end.x-root.x)*board.side/reference.scale;
      const straight=jointAngle(root,joint,end)>(kind==='punch'?132:126);
      const lifted=kind==='punch' || end.y<reference.footY-reference.scale*.23;
      const r={x:board.x-board.w/2-14,y:board.y-board.h/2-14,w:board.w+28,h:board.h+28};
      if(extensionSpeed>(board.kid ? 0.6 : 0.9) && reach>(kind === 'punch' ? 0.7 : 0.65) && straight && lifted && segmentRect(previous,point,r)){
        this.ready.set(key,false);hit=kind;
      }
    }
    return hit;
  }
}
