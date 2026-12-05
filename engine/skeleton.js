// MediaPipe Pose landmark indices. "Left/right" are the PLAYER's own left/right.

export const LM = {
  nose: 0,
  leftEye: 2, rightEye: 5,
  leftEar: 7, rightEar: 8,
  leftShoulder: 11, rightShoulder: 12,
  leftElbow: 13, rightElbow: 14,
  leftWrist: 15, rightWrist: 16,
  leftPinky: 17, rightPinky: 18,
  leftIndex: 19, rightIndex: 20,
  leftThumb: 21, rightThumb: 22,
  leftHip: 23, rightHip: 24,
  leftKnee: 25, rightKnee: 26,
  leftAnkle: 27, rightAnkle: 28,
  leftHeel: 29, rightHeel: 30,
  leftFoot: 31, rightFoot: 32,
};

export const CONNECTIONS = [
  [11, 12], [11, 23], [12, 24], [23, 24], // torso
  [11, 13], [13, 15], [12, 14], [14, 16], // arms
  [15, 17], [15, 19], [17, 19], [15, 21], // left hand
  [16, 18], [16, 20], [18, 20], [16, 22], // right hand
  [23, 25], [25, 27], [27, 29], [29, 31], [27, 31], // left leg
  [24, 26], [26, 28], [28, 30], [30, 32], [28, 32], // right leg
  [0, 2], [0, 5], [2, 7], [5, 8], // face
];

// Body parts a game can require, for "can you see me?" checks.
export const PARTS = {
  Head: [LM.nose],
  'Left hand': [LM.leftWrist],
  'Right hand': [LM.rightWrist],
  Shoulders: [LM.leftShoulder, LM.rightShoulder],
  Hips: [LM.leftHip, LM.rightHip],
  Knees: [LM.leftKnee, LM.rightKnee],
  Feet: [LM.leftAnkle, LM.rightAnkle],
};

export function inView(p, minVisibility = 0.6) {
  return !!p && (p.visibility ?? 1) >= minVisibility && p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1;
}

// Palm centre: average of wrist, index and pinky knuckles (steadier than the wrist alone).
export function palm(landmarks, side) {
  const ids = side === 'left'
    ? [LM.leftWrist, LM.leftIndex, LM.leftPinky]
    : [LM.rightWrist, LM.rightIndex, LM.rightPinky];
  let x = 0, y = 0, v = 0;
  for (const i of ids) {
    x += landmarks[i].x;
    y += landmarks[i].y;
    v += landmarks[i].visibility ?? 1;
  }
  return { x: x / 3, y: y / 3, visibility: v / 3 };
}
