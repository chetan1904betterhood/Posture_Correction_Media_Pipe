import { FilesetResolver, PoseLandmarker } from "@mediapipe/tasks-vision";
import "./styles.css";

const video = document.querySelector("#camera");
const canvas = document.querySelector("#overlay");
const context = canvas.getContext("2d");
const cameraButton = document.querySelector("#cameraButton");
const calibrateButton = document.querySelector("#calibrateButton");
const cameraPlaceholder = document.querySelector("#cameraPlaceholder");
const postureWarning = document.querySelector("#postureWarning");
const statusBadge = document.querySelector("#statusBadge");
const switchCameraButton = document.querySelector("#switchCameraButton");
const results = document.querySelector("#results");
const toast = document.querySelector("#toast");
const checkboxes = [...document.querySelectorAll('input[name="check"]')];

const DEFAULT_LIMITS = {
  neckSide: 20,
  neckFront: 10,
};

const BAD_SECONDS = 1;
let poseLandmarker = null;
let stream = null;
let animationFrame = null;
let lastVideoTime = -1;
let badSince = { neckSide: null, neckFront: null };
let limits = { ...DEFAULT_LIMITS };
let calibrating = false;
let facingMode = "user";

function updateCameraMirror() {
  const mirror = facingMode === "user";
  video.style.transform = mirror ? "scaleX(-1)" : "none";
  canvas.style.transform = mirror ? "scaleX(-1)" : "none";
}

function showToast(message, duration = 4000) {
  toast.textContent = message;
  toast.classList.add("show");
  window.clearTimeout(showToast.timer);
  showToast.timer = window.setTimeout(() => toast.classList.remove("show"), duration);
}

function selectedChecks() {
  return checkboxes.filter((checkbox) => checkbox.checked).map((checkbox) => checkbox.value);
}

function angleBetweenPoints(a, b) {
  return Math.atan2(b.y - a.y, b.x - a.x);
}

function angleFromVertical(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  return Math.abs(Math.atan2(dx, dy) * 180 / Math.PI);
}

function angleFromHorizontal(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  return Math.abs(Math.atan2(dy, dx) * 180 / Math.PI);
}

function visiblePoint(point, threshold = 0.5) {
  return point.visibility == null || point.visibility >= threshold;
}

function chooseSide(points) {
  return points[11].visibility >= points[12].visibility
    ? { ear: points[7], shoulder: points[11], hip: points[23] }
    : { ear: points[8], shoulder: points[12], hip: points[24] };
}

function checkNeckSide(points) {
  const side = chooseSide(points);
  if (!visiblePoint(side.ear) || !visiblePoint(side.shoulder) || !visiblePoint(side.hip)) return null;

  const headAngle = angleFromVertical(side.shoulder, side.ear);
  const torsoAngle = angleFromVertical(side.hip, side.shoulder);
  const angle = Math.abs(headAngle - torsoAngle);
  return { angle, bad: angle > limits.neckSide, label: `Neck Side ${angle.toFixed(0)}°` };
}

function checkNeckFront(points) {
  const leftEar = points[7];
  const rightEar = points[8];
  if (!visiblePoint(leftEar) || !visiblePoint(rightEar)) return null;

  let angle = angleFromHorizontal(leftEar, rightEar);
  angle = Math.min(angle, 180 - angle);
  return { angle, bad: angle > limits.neckFront, label: `Neck Front ${angle.toFixed(0)}°` };
}

const CHECKS = {
  neckSide: checkNeckSide,
  neckFront: checkNeckFront,
};

function updateResultCards(partResults) {
  postureWarning.hidden = !Object.values(partResults).some((data) => data?.alert);

  if (!Object.keys(partResults).length) {
    results.innerHTML = '<p class="empty-result">Select at least one check.</p>';
    return;
  }

  results.innerHTML = Object.entries(partResults).map(([name, data]) => {
    if (!data) {
      return `
        <article class="result-card neutral">
          <div><strong>${name}</strong><span>Not visible</span></div>
        </article>`;
    }

    const state = data.alert ? "alert" : data.bad ? "waiting" : "good";
    const detail = data.alert ? "Fix posture" : data.bad ? "Hold posture check" : "Looking good";
    return `
      <article class="result-card ${state}">
        <div><strong>${name}</strong><span>${detail}</span></div>
        <b>${data.angle.toFixed(0)}°</b>
      </article>`;
  }).join("");
}

async function createPoseLandmarker() {
  statusBadge.textContent = "Loading model";
  const vision = await FilesetResolver.forVisionTasks(
    "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.2.3/wasm"
  );

  const modelAssetPath =
    "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task";

  try {
    poseLandmarker = await PoseLandmarker.createFromOptions(vision, {
      baseOptions: { modelAssetPath, delegate: "GPU" },
      runningMode: "VIDEO",
      numPoses: 1,
    });
  } catch (error) {
    console.warn("GPU pose model unavailable; falling back to CPU.", error);
    poseLandmarker = await PoseLandmarker.createFromOptions(vision, {
      baseOptions: { modelAssetPath, delegate: "CPU" },
      runningMode: "VIDEO",
      numPoses: 1,
    });
  }
}

async function startCamera() {
  if (stream) {
    stopCamera();
    return;
  }

  if (!navigator.mediaDevices?.getUserMedia) {
    showToast("Camera access is unavailable in this browser. Use HTTPS or localhost.");
    return;
  }

  try {
    cameraButton.disabled = true;
    statusBadge.textContent = "Starting";
    cameraButton.textContent = "Starting...";

    if (!poseLandmarker) await createPoseLandmarker();

    stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        facingMode: { ideal: facingMode },
        width: { ideal: 1280 },
        height: { ideal: 720 },
      },
    });

    video.srcObject = stream;
    await video.play();
    updateCameraMirror();
    cameraPlaceholder.classList.add("hidden");
    cameraButton.disabled = false;
    cameraButton.textContent = "Stop camera";
    calibrateButton.disabled = false;
    switchCameraButton.hidden = false;
    statusBadge.textContent = "Camera live";
    statusBadge.classList.add("live");

    await detectFrame();
  } catch (error) {
    console.error(error);
    cameraButton.disabled = false;
    cameraButton.textContent = "Start camera";
    statusBadge.textContent = "Camera off";
    showToast(error.message || "Could not start the camera.");
  }
}

function stopCamera() {
  if (animationFrame) cancelAnimationFrame(animationFrame);
  animationFrame = null;
  if (stream) stream.getTracks().forEach((track) => track.stop());
  stream = null;
  video.srcObject = null;
  cameraPlaceholder.classList.remove("hidden");
  cameraButton.textContent = "Start camera";
  calibrateButton.disabled = true;
  switchCameraButton.hidden = true;
  statusBadge.textContent = "Camera off";
  statusBadge.classList.remove("live");
  postureWarning.hidden = true;
  context.clearRect(0, 0, canvas.width, canvas.height);
  updateCameraMirror();
  results.innerHTML = '<p class="empty-result">Start the camera to see posture angles.</p>';
  badSince = { neckSide: null, neckFront: null };
}

function resizeCanvas() {
  const rect = video.getBoundingClientRect();
  canvas.width = rect.width * window.devicePixelRatio;
  canvas.height = rect.height * window.devicePixelRatio;
  canvas.style.width = `${rect.width}px`;
  canvas.style.height = `${rect.height}px`;
  context.setTransform(window.devicePixelRatio, 0, 0, window.devicePixelRatio, 0, 0);
}

function drawSkeleton(points) {
  resizeCanvas();
  context.clearRect(0, 0, canvas.width, canvas.height);
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  const connections = [
    [11, 12], [11, 13], [13, 15], [12, 14], [14, 16],
    [11, 23], [12, 24], [23, 24], [23, 25], [25, 27],
    [24, 26], [26, 28],
  ];

  context.lineWidth = 3;
  context.strokeStyle = "rgba(52, 211, 153, 0.9)";
  for (const [from, to] of connections) {
    const a = points[from];
    const b = points[to];
    if (!visiblePoint(a) || !visiblePoint(b)) continue;
    context.beginPath();
    context.moveTo(a.x * width, a.y * height);
    context.lineTo(b.x * width, b.y * height);
    context.stroke();
  }

  context.fillStyle = "#34d399";
  for (const point of points) {
    if (!visiblePoint(point)) continue;
    context.beginPath();
    context.arc(point.x * width, point.y * height, 4, 0, Math.PI * 2);
    context.fill();
  }
}

function detectFrame() {
  if (!stream || video.readyState < 2) {
    animationFrame = requestAnimationFrame(detectFrame);
    return;
  }

  if (video.currentTime !== lastVideoTime) {
    lastVideoTime = video.currentTime;
    const resultsByPose = poseLandmarker.detectForVideo(video, performance.now());
    if (resultsByPose.landmarks?.length) {
      const points = resultsByPose.landmarks[0];
      drawSkeleton(points);

      const partResults = {};
      const now = performance.now();
      for (const name of selectedChecks()) {
        const result = CHECKS[name](points);
        if (!result) {
          badSince[name] = null;
          partResults[name] = null;
          continue;
        }

        if (result.bad) {
          badSince[name] ??= now;
        } else {
          badSince[name] = null;
        }

        const alert = Boolean(badSince[name] && now - badSince[name] > BAD_SECONDS * 1000);
        partResults[name] = { ...result, alert };
      }
      updateResultCards(partResults);
    } else {
      badSince = { neckSide: null, neckFront: null };
      postureWarning.hidden = true;
      results.innerHTML = '<p class="empty-result">No pose detected. Move into camera view.</p>';
    }
  }

  animationFrame = requestAnimationFrame(detectFrame);
}

function calibrate() {
  if (!stream || calibrating) return;

  calibrating = true;
  calibrateButton.textContent = "Calibrating...";
  calibrateButton.disabled = true;
  const measurements = { neckSide: [], neckFront: [] };

  const collect = () => {
    if (!stream) {
      calibrating = false;
      calibrateButton.textContent = "Calibrate";
      calibrateButton.disabled = false;
      return;
    }

    const pose = poseLandmarker.detectForVideo(video, performance.now());
    if (pose.landmarks?.length) {
      const points = pose.landmarks[0];
      for (const name of selectedChecks()) {
        const result = CHECKS[name](points);
        if (result) measurements[name].push(result.angle);
      }
    }
  };

  const interval = window.setInterval(collect, 200);
  window.setTimeout(() => {
    window.clearInterval(interval);
    for (const name of selectedChecks()) {
      if (measurements[name].length) {
        const average = measurements[name].reduce((sum, value) => sum + value, 0) /
          measurements[name].length;
        limits[name] = Math.round((average + 3) * 10) / 10;
      }
    }
    calibrating = false;
    calibrateButton.textContent = "Calibrate";
    calibrateButton.disabled = false;
    showToast("Calibration complete. Sit in a good posture when calibrating.");
  }, 3000);
}

cameraButton.addEventListener("click", startCamera);
calibrateButton.addEventListener("click", calibrate);
switchCameraButton.addEventListener("click", async () => {
  if (!stream) return;
  facingMode = facingMode === "user" ? "environment" : "user";
  switchCameraButton.disabled = true;

  stream.getTracks().forEach((track) => track.stop());
  stream = null;

  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        facingMode: { ideal: facingMode },
        width: { ideal: 1280 },
        height: { ideal: 720 },
      },
    });

    video.srcObject = stream;
    await video.play();
    updateCameraMirror();
    lastVideoTime = -1;
    showToast(facingMode === "environment" ? "Back camera selected" : "Front camera selected");
  } catch (error) {
    console.error(error);
    facingMode = facingMode === "environment" ? "user" : "environment";
    showToast("Could not switch camera.");
  } finally {
    switchCameraButton.disabled = false;
  }
});

checkboxes.forEach((checkbox) => {
  checkbox.addEventListener("change", () => {
    badSince[checkbox.value] = null;
  });
});

window.addEventListener("resize", () => {
  if (stream) resizeCanvas();
});
