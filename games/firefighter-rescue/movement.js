// Pose exercises use body-relative distances, so stepping closer does not change the effort.
export function readBody(input) {
  const p=input.player;
  const lm=p?.present ? p.lm : null;
  const m=p?.metrics;
  if(!lm || !m?.shouldersOk || !(m.scale>0)) return null;
  const seen=i=>lm[i] && lm[i].v>=.6;
  const scale=m.scale;
  const legs=[23,24,25,26].every(seen) && lm[25].y<input.view.vh && lm[26].y<input.view.vh;
  const raised=[0,1].map(s=>seen(15+s) && seen(11+s) && lm[15+s].y<lm[11+s].y-scale*.35);
  const lowered=[0,1].map(s=>seen(15+s) && seen(11+s) && lm[15+s].y>lm[11+s].y-scale*.05);
  const knees=[0,1].map(s=>legs && lm[25+s].y<lm[23+s].y+scale*.65 && lm[26-s].y-lm[25+s].y>scale*.18);
  const kneesDown=[0,1].map(s=>legs && lm[25+s].y>lm[23+s].y+scale*.8);
  const cx=m.shoulderMid.x;
  const hands=[15,16].filter(seen);
  const aim=hands.length ? hands.reduce((sum,i)=>sum+(lm[i].x-cx)/scale,0)/hands.length : null;
  const overhead=raised.every(Boolean) && hands.every(i=>lm[i].y<(seen(0)?lm[0].y:m.shoulderMid.y-scale*.5)-scale*.12);
  return {legs,raised,lowered,knees,kneesDown,aim,overhead};
}

export class AlternatingMoves {
  constructor(){this.last=-1;this.armed=[true,true];}
  update(body,climbing=false){
    if(!body)return false;
    const active=body.legs ? body.knees.map((k,s)=>k && (!climbing || body.raised[s])) : body.raised;
    const down=body.legs ? body.kneesDown : body.lowered;
    down.forEach((v,s)=>{if(v)this.armed[s]=true;});
    for(let s=0;s<2;s++){
      if(active[s] && this.armed[s] && s!==this.last){this.armed[s]=false;this.last=s;return true;}
    }
    return false;
  }
}
