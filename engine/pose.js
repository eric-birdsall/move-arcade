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
    if (!this.landmarker || video.readyState < 2) return null;
    this._watchFrames(video);
    const frameId = this.frameSerial || video.currentTime; // fallback for old browsers
    if (frameId === this.lastVideoTime) return null;
    this.lastVideoTime = frameId;
    const ts = Math.max(nowMs, this.lastTimestamp + 1); // must strictly increase
    this.lastTimestamp = ts;
    const t0 = performance.now();
    const result = this.landmarker.detectForVideo(video, ts);
    return {
      landmarks: result.landmarks || [],
      worldLandmarks: result.worldLandmarks || [],
      ms: performance.now() - t0,
    };
  }
}
