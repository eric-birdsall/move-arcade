// Webcam access. All processing stays on this device; nothing is sent anywhere (Jungle Run keeps
// a few race photos in memory to show, and saves them only when a grown-up asks).

export async function listCameras() {
  const devices = await navigator.mediaDevices.enumerateDevices();
  return devices.filter((d) => d.kind === 'videoinput');
}

// Most webcam sensors are 4:3, and their 16:9 modes cut off the top and bottom. A native 4:3 mode
// (no browser cropping) shows more of the player top to bottom, so the whole body fits closer to
// the camera. Cameras without one get the usual 16:9 picture.
// wide: skip the 4:3 try and ask for 16:9 only (?cam=wide, to compare the two on a camera).
export async function startCamera(video, { deviceId, width = 1280, height = 720, fps = 30, wide = false } = {}) {
  stopCamera(video);
  const base = {
    deviceId: deviceId ? { exact: deviceId } : undefined,
    facingMode: deviceId ? undefined : 'user',
    frameRate: { ideal: fps },
    zoom: true, // lets us read and set zoom where the camera supports it (see widestZoom)
  };
  let stream;
  try {
    if (wide) throw Object.assign(new Error('16:9 asked for'), { name: 'OverconstrainedError' });
    stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        ...base,
        aspectRatio: { min: 1.25, max: 1.4 }, // about 4:3 (a MacBook's is 1760×1328)
        height: { min: 600, ideal: 960 }, // not 640×480: too small for the hand crops
        resizeMode: { exact: 'none' }, // a real sensor mode, not a 4:3 crop of a 16:9 one
      },
    });
  } catch (err) {
    if (err?.name !== 'OverconstrainedError' && err?.name !== 'TypeError') throw err;
    stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { ...base, width: { ideal: width }, height: { ideal: height } },
    });
  }
  await widestZoom(stream.getVideoTracks()[0]);
  video.muted = true;
  video.playsInline = true;
  video.srcObject = stream;
  if (video.readyState < 1) {
    await new Promise((resolve) => video.addEventListener('loadedmetadata', resolve, { once: true }));
  }
  await video.play();
  return stream;
}

// Zoom all the way out, on cameras that let the page set zoom (many Logitech ones do).
async function widestZoom(track) {
  const z = track?.getCapabilities?.().zoom;
  if (!z || typeof z.min !== 'number' || track.getSettings().zoom === z.min) return;
  try {
    await track.applyConstraints({ advanced: [{ zoom: z.min }] });
  } catch (err) {
    console.warn('Could not zoom the camera out', err);
  }
}

// For the debug panel: the camera mode in use, and its zoom when it has one.
export function describeCameraMode(video) {
  const track = video.srcObject?.getVideoTracks?.()[0];
  if (!track) return '–';
  const s = track.getSettings(), z = track.getCapabilities?.().zoom;
  const zoom = typeof s.zoom === 'number' ? `  zoom ${s.zoom}${z ? ` (${z.min}–${z.max})` : ''}` : '';
  return `${s.width}×${s.height}${zoom}`;
}

export function stopCamera(video) {
  const stream = video.srcObject;
  if (stream) {
    stream.getTracks().forEach((t) => t.stop());
    video.srcObject = null;
  }
}

export function describeCameraError(err) {
  switch (err && err.name) {
    case 'NotAllowedError':
      return 'Camera permission was blocked. Allow the camera in the browser address bar, then try again.';
    case 'NotFoundError':
    case 'OverconstrainedError':
      return 'No camera found. Plug one in or pick another camera.';
    case 'NotReadableError':
      return 'The camera is busy in another app (Zoom, FaceTime…). Close it and try again.';
    default:
      return `Could not start the camera: ${err && err.message ? err.message : err}`;
  }
}
