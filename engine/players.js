// Turns raw detected bodies into locked-on players.
// Coordinates from here on are MIRRORED frame pixels: x grows to the screen's right,
// the player's left side appears on the screen's left (like a mirror).

import { LM } from './skeleton.js';
import { LandmarkFilter } from './filters.js';

const RELOCK_AFTER_S = 3; // only switch to another body after the player has been gone this long
const FILTER_RESET_S = 0.5;

function mid(a, b) {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}
function dist(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function bodyMetrics(lm) {
  const ls = lm[LM.leftShoulder], rs = lm[LM.rightShoulder];
  const lh = lm[LM.leftHip], rh = lm[LM.rightHip];
  const shouldersOk = ls.v > 0.5 && rs.v > 0.5;
  const hipsOk = lh.v > 0.5 && rh.v > 0.5;
  const shoulderMid = mid(ls, rs);
  const hipMid = hipsOk ? mid(lh, rh) : null;
  const shoulderWidth = dist(ls, rs);
  const torso = hipMid ? dist(shoulderMid, hipMid) : null;
  // Body scale ≈ shoulder width; torso length keeps it steady when the player turns sideways.
  const scale = Math.max(shoulderWidth, torso ? torso * 0.8 : 0);
  return { shouldersOk, hipsOk, shoulderMid, hipMid, shoulderWidth, torso, scale };
}

// Convert MediaPipe normalized landmarks to mirrored frame pixels.
export function toFramePoints(landmarks, vw, vh) {
  return landmarks.map((p) => ({ x: (1 - p.x) * vw, y: p.y * vh, z: Number.isFinite(p.z) ? p.z * vw : undefined, v: p.visibility ?? 1 }));
}

export class Player {
  constructor(id) {
    this.id = id;
    this.filter = new LandmarkFilter();
    this.lm = null; // smoothed mirrored frame-pixel landmarks
    // Lightly smoothed copy for quick small moves (a knee lift when running in place): the main
    // filter rounds off about a fifth of such a lift, more on a small, far-away body.
    this.fastFilter = new LandmarkFilter(33, 4, 0.03);
    this.lmFast = null;
    this.metrics = null;
    this.present = false;
    this.lastSeen = -Infinity;
    this.lockedAt = 0;
  }
}

export class PlayerManager {
  constructor({ maxPlayers = 1 } = {}) {
    this.maxPlayers = maxPlayers; // v1 ships with 1; the API is an array for 2-player later
    this.players = [];
    this.others = 0; // bodies seen that are not players
  }

  get primary() {
    return this.players[0] || null;
  }

  // Forget the current player so the next update locks onto the best body again.
  release() {
    this.players = [];
  }

  update(landmarkSets, t, vw, vh) {
    const cands = landmarkSets
      .map((set) => {
        const lm = toFramePoints(set, vw, vh);
        return { lm, m: bodyMetrics(lm) };
      })
      .filter((c) => c.m.shouldersOk && c.m.scale > 4);

    let player = this.primary;
    let match = null;

    if (player && player.metrics) {
      // Follow the same body: nearest shoulders, similar size.
      const last = player.metrics;
      const maxJump = Math.max(vw * 0.25, last.scale * 2);
      let best = Infinity;
      for (const c of cands) {
        const d = dist(c.m.shoulderMid, last.shoulderMid);
        const ratio = c.m.scale / last.scale;
        if (d < maxJump && ratio > 0.6 && ratio < 1.6 && d < best) {
          best = d;
          match = c;
        }
      }
    }

    const gone = player ? t - player.lastSeen : Infinity;
    if (!match && cands.length && (!player || gone > RELOCK_AFTER_S)) {
      // Lock onto the biggest, most central body.
      let bestScore = -Infinity;
      for (const c of cands) {
        const off = Math.abs(c.m.shoulderMid.x / vw - 0.5);
        const score = c.m.scale * (1 - off * 1.5);
        if (score > bestScore) { bestScore = score; match = c; }
      }
      player = new Player(0);
      player.lockedAt = t;
      this.players = [player];
    }

    if (match) {
      if (t - player.lastSeen > FILTER_RESET_S) { player.filter.reset(); player.fastFilter.reset(); }
      player.lm = player.filter.apply(match.lm, t);
      player.lmFast = player.fastFilter.apply(match.lm, t);
      player.metrics = bodyMetrics(player.lm);
      player.present = true;
      player.lastSeen = t;
    } else if (player) {
      player.present = false;
    }
    this.others = cands.length - (match ? 1 : 0);
  }
}
