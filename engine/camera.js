// Webcam access. All processing stays on this device; nothing is sent anywhere (Jungle Run keeps
// a few race photos in memory to show, and saves them only when a grown-up asks).

export async function listCameras() {
  const devices = await navigator.mediaDevices.enumerateDevices();
  return devices.filter((d) => d.kind === 'videoinput');
}

export async function startCamera(video, { deviceId, width = 1280, height = 720, fps = 30 } = {}) {
  stopCamera(video);
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: false,
    video: {
      deviceId: deviceId ? { exact: deviceId } : undefined,
      facingMode: deviceId ? undefined : 'user',
      width: { ideal: width },
      height: { ideal: height },
      frameRate: { ideal: fps },
    },
  });
  video.muted = true;
  video.playsInline = true;
  video.srcObject = stream;
  if (video.readyState < 1) {
    await new Promise((resolve) => video.addEventListener('loadedmetadata', resolve, { once: true }));
  }
  await video.play();
  return stream;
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
