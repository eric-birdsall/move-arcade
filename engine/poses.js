// Pose matching by limb direction. Works on mirrored frame-pixel landmarks, so a pose looks
// the way the player sees themselves on screen. Angles: 0° = screen right, 90° = up.

import { LM } from './skeleton.js';

export const LIMBS = {
  leftUpperArm: [LM.leftShoulder, LM.leftElbow],
  leftForearm: [LM.leftElbow, LM.leftWrist],
  rightUpperArm: [LM.rightShoulder, LM.rightElbow],
  rightForearm: [LM.rightElbow, LM.rightWrist],
  leftThigh: [LM.leftHip, LM.leftKnee],
  leftShin: [LM.leftKnee, LM.leftAnkle],
  rightThigh: [LM.rightHip, LM.rightKnee],
  rightShin: [LM.rightKnee, LM.rightAnkle],
};

// Player's left arm appears on the screen's left side (mirror view).
export const POSES = {
  tPose: { label: 'T pose', limbs: { leftUpperArm: 180, leftForearm: 180, rightUpperArm: 0, rightForearm: 0 } },
  handsUp: { label: 'Hands up', limbs: { leftUpperArm: 90, leftForearm: 90, rightUpperArm: 90, rightForearm: 90 } },
  yPose: { label: 'Y pose', limbs: { leftUpperArm: 135, leftForearm: 135, rightUpperArm: 45, rightForearm: 45 } },
  leftHandUp: { label: 'Left hand up', limbs: { leftUpperArm: 90, leftForearm: 90, rightUpperArm: 270, rightForearm: 270 } },
  rightHandUp: { label: 'Right hand up', limbs: { rightUpperArm: 90, rightForearm: 90, leftUpperArm: 270, leftForearm: 270 } },
  armsDown: { label: 'Arms down', limbs: { leftUpperArm: 270, leftForearm: 270, rightUpperArm: 270, rightForearm: 270 } },
  star: {
    label: 'Star',
    limbs: { leftUpperArm: 150, leftForearm: 150, rightUpperArm: 30, rightForearm: 30, leftThigh: 250, rightThigh: 290 },
  },
};

export function limbAngle(lm, [a, b], minVisibility = 0.5) {
  const p = lm[a], q = lm[b];
  if (!p || !q || p.v < minVisibility || q.v < minVisibility) return null;
  const deg = (Math.atan2(-(q.y - p.y), q.x - p.x) * 180) / Math.PI;
  return (deg + 360) % 360;
}

function angleDiff(a, b) {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
}

// Returns { score 0..1, matched, missing[] }. matched = every limb within `tolerance` degrees.
export function matchPose(lm, pose, tolerance = pose.tolerance ?? 30) {
  let total = 0, n = 0, matched = true;
  const missing = [];
  for (const [name, target] of Object.entries(pose.limbs)) {
    const ang = limbAngle(lm, LIMBS[name]);
    if (ang === null) { missing.push(name); matched = false; continue; }
    const diff = angleDiff(ang, target);
    if (diff > tolerance) matched = false;
    total += Math.max(0, 1 - diff / (2 * tolerance));
    n++;
  }
  const score = n ? (total / n) * (n / (n + missing.length)) : 0;
  return { score, matched, missing };
}
