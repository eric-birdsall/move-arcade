// Scale- and rotation-independent hand geometry. MediaPipe landmark order.
export const FINGER_NAMES = ['thumb', 'index', 'middle', 'ring', 'pinky'];
const distance = (a, b) => Math.hypot(a.x-b.x, a.y-b.y, (a.z || 0)-(b.z || 0));
function angle(a, b, c) {
  const u = [a.x-b.x,a.y-b.y,(a.z||0)-(b.z||0)];
  const v = [c.x-b.x,c.y-b.y,(c.z||0)-(b.z||0)];
  return u.reduce((n,x,i)=>n+x*v[i],0) / Math.max(1e-8, Math.hypot(...u)*Math.hypot(...v));
}
export function readFingers(hand, previousTouches = {}) {
  const palm = Math.max(1e-4, distance(hand[0], hand[9]));
  const extended = {};
  extended.thumb = angle(hand[1],hand[2],hand[3]) < -0.65 &&
    angle(hand[2],hand[3],hand[4]) < -0.65 && distance(hand[4],hand[17])/palm > 1.05;
  for (const [name,k] of [['index',5],['middle',9],['ring',13],['pinky',17]]) {
    extended[name] = angle(hand[k],hand[k+1],hand[k+2]) < -0.65 &&
      distance(hand[k+3],hand[0]) > distance(hand[k+1],hand[0])*1.12;
  }
  const touches = {};
  for (const [name,tip] of [['index',8],['middle',12],['ring',16],['pinky',20]]) {
    touches[name] = distance(hand[4],hand[tip])/palm < (previousTouches[name] ? 0.38 : 0.25);
  }
  return { extended, count: Object.values(extended).filter(Boolean).length, touches };
}
