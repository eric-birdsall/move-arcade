// Body tracking with MediaPipe Pose Landmarker (runs on-device, in the browser).
// Milestone 1 loads the runtime + models from CDN; later they move into vendor/.

const VERSION = '0.10.14';
const LIB = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VERSION}`;
const MODEL_BASE = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker';

export const MODELS = {
  lite: `${MODEL_BASE}/pose_landmarker_lite/float16/1/pose_landmarker_lite.task`,
  full: `${MODEL_BASE}/pose_landmarker_full/float16/1/pose_landmarker_full.task`,
  heavy: `${MODEL_BASE}/pose_landmarker_heavy/float16/1/pose_landmarker_heavy.task`,
};

let vision = null;
let fileset = null;

async function loadLibrary() {
  if (!vision) {
    vision = await import(`${LIB}/vision_bundle.mjs`);
    fileset = await vision.FilesetResolver.forVisionTasks(`${LIB}/wasm`);
  }
}

export class PoseTracker {
  constructor() {
    this.landmarker = null;
    this.model = null;
    this.delegate = null;
    this.numPoses = 1;
    this.lastVideoTime = -1;
    this.lastTimestamp = 0;
    this._loadToken = 0;
    this._maskReq = false; // a game asked for the person mask (cut-out of the player)
    this._reconfiguring = false;
    this.mask = null; // {canvas, w, h, t}: white where a person is, transparent elsewhere
  }

  // Turn the person mask on or off. It costs extra each frame, so only games that draw a
  // cut-out of the player ask for it.
  async setMask(on) {
    on = !!on;
    if (on === this._maskReq) return;
    this._maskReq = on;
    if (!on) { this.mask = null; this._maskAvg = null; }
    if (!this.landmarker) return; // load() picks it up
    this._reconfiguring = true;
    try {
      await this.landmarker.setOptions({ outputSegmentationMasks: on });
    } catch (err) {
      console.warn('Could not switch the person mask', err);
    } finally {
      this._reconfiguring = false;
    }
  }

  get ready() {
    return !!this.landmarker;
  }

  async load(model = 'lite', numPoses = 1) {
    const token = ++this._loadToken;
    await loadLibrary();
    const create = (delegate) =>
      vision.PoseLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: MODELS[model], delegate },
        runningMode: 'VIDEO',
        numPoses,
        minPoseDetectionConfidence: 0.5,
        minPosePresenceConfidence: 0.5,
        minTrackingConfidence: 0.5,
        outputSegmentationMasks: this._maskReq,
      });

    let landmarker;
    let delegate = 'GPU';
    try {
      landmarker = await create('GPU');
    } catch (err) {
      console.warn('GPU delegate failed, falling back to CPU', err);
      delegate = 'CPU';
      landmarker = await create('CPU');
    }

    if (token !== this._loadToken) {
      landmarker.close(); // a newer load() superseded this one
      return;
    }
    const old = this.landmarker;
    this.landmarker = landmarker;
    this.model = model;
    this.delegate = delegate;
    this.numPoses = numPoses;
    this.lastVideoTime = -1;
    old?.close();
  }

  // Count real camera frames. A live stream's currentTime advances with the clock even
  // when no new frame has arrived, so it can't be used to skip duplicate frames.
  _watchFrames(video) {
    if (this._watched === video) return;
    this._watched = video;
    this.frameSerial = 0;
    if (!('requestVideoFrameCallback' in HTMLVideoElement.prototype)) return;
    const onFrame = () => {
      if (this._watched !== video) return;
      this.frameSerial++;
      video.requestVideoFrameCallback(onFrame);
    };
    video.requestVideoFrameCallback(onFrame);
  }

  // Returns null when there is no new camera frame to process.
  detect(video, nowMs) {
    if (!this.landmarker || this._reconfiguring || video.readyState < 2) return null;
    this._watchFrames(video);
    const frameId = this.frameSerial || video.currentTime; // fallback for old browsers
    if (frameId === this.lastVideoTime) return null;
    this.lastVideoTime = frameId;
    const ts = Math.max(nowMs, this.lastTimestamp + 1); // must strictly increase
    this.lastTimestamp = ts;
    const t0 = performance.now();
    const result = this.landmarker.detectForVideo(video, ts);
    const masks = result.segmentationMasks || [];
    if (this._maskReq) this._takeMask(masks, nowMs);
    masks.forEach((m) => m.close?.());
    return {
      landmarks: result.landmarks || [],
      worldLandmarks: result.worldLandmarks || [],
      ms: performance.now() - t0,
    };
  }

  // Shrink the masks (one per body) into one small canvas: white, with alpha = person.
  // Each small pixel is the average of the full-size pixels it covers (no jagged steps), and
  // it is blended with the last frame's mask so the edge doesn't flicker. Drawn scaled up it
  // gets soft edges. A brief tracking drop keeps the last mask.
  _takeMask(masks, nowMs) {
    if (!masks.length) {
      if (this.mask && nowMs - this.mask.t > 300) { this.mask = null; this._maskAvg = null; }
      return;
    }
    const sw = masks[0].width, sh = masks[0].height;
    // At most half the camera size, so every small pixel gets some of the sampled pixels.
    const tw = Math.min(320, Math.floor(sw / 2));
    const th = Math.max(1, Math.min(Math.floor(sh / 2), Math.round((tw * sh) / sw)));
    if (!this._maskCanvas || this._maskCanvas.height !== th || this._maskCanvas.width !== tw || this._colBin.length !== sw) {
      this._maskCanvas = document.createElement('canvas');
      this._maskCanvas.width = tw; this._maskCanvas.height = th;
      this._maskImg = new ImageData(tw, th);
      this._maskImg.data.fill(255);
      this._maskSum = new Float32Array(tw * th);
      this._maskAvg = null;
      // Which small pixel each full-size column and row falls in, and how many land in each.
      this._colBin = new Int32Array(sw); this._rowBin = new Int32Array(sh);
      for (let x = 0; x < sw; x++) this._colBin[x] = Math.min(tw - 1, Math.floor((x * tw) / sw));
      for (let y = 0; y < sh; y++) this._rowBin[y] = Math.min(th - 1, Math.floor((y * th) / sh));
      this._binCount = new Float32Array(tw * th);
      for (let y = 0; y < sh; y += 2) for (let x = 0; x < sw; x += 2) this._binCount[this._rowBin[y] * tw + this._colBin[x]]++;
    }
    const sum = this._maskSum; sum.fill(0);
    const srcs = masks.map((m) => m.getAsFloat32Array());
    const colBin = this._colBin, rowBin = this._rowBin;
    for (let y = 0; y < sh; y += 2) { // every other pixel: plenty for a mask this small
      const rowBase = rowBin[y] * tw;
      for (let x = 0, i = y * sw; x < sw; x += 2, i += 2) {
        let a = srcs[0][i];
        for (let k = 1; k < srcs.length; k++) if (srcs[k][i] > a) a = srcs[k][i];
        sum[rowBase + colBin[x]] += a;
      }
    }
    const count = this._binCount, n = tw * th;
    let avg = this._maskAvg;
    const fresh = !avg;
    if (fresh) avg = this._maskAvg = new Float32Array(n);
    const out = this._maskImg.data;
    for (let j = 0; j < n; j++) {
      const v = sum[j] / count[j];
      avg[j] = fresh ? v : avg[j] * 0.4 + v * 0.6;
      out[j * 4 + 3] = avg[j] * 255;
    }
    this._maskCanvas.getContext('2d').putImageData(this._maskImg, 0, 0);
    this.mask = { canvas: this._maskCanvas, w: tw, h: th, t: nowMs };
  }
}
