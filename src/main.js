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
const modeButtons = [...document.querySelectorAll(".mode-button")];
const postureControls = document.querySelector("#postureControls");
const postureResults = document.querySelector("#postureResults");
const exercisePanel = document.querySelector("#exercisePanel");
const exerciseResults = document.querySelector("#exerciseResults");
const repCount = document.querySelector("#repCount");
const squatFeedback = document.querySelector("#squatFeedback");
const kneeMetric = document.querySelector("#kneeMetric");
const depthMetric = document.querySelector("#depthMetric");
const depthMetricCard = document.querySelector("#depthMetricCard");
const torsoMetric = document.querySelector("#torsoMetric");
const torsoMetricCard = document.querySelector("#torsoMetricCard");
const sessionTimer = document.querySelector("#sessionTimer");
const sessionHint = document.querySelector("#sessionHint");
const sessionStartButton = document.querySelector("#sessionStartButton");
const sessionPauseButton = document.querySelector("#sessionPauseButton");
const sessionFinishButton = document.querySelector("#sessionFinishButton");
const sessionTimerLabel = document.querySelector("#sessionTimerLabel");
const postureSessionSettings = document.querySelector("#postureSessionSettings");
const exerciseSessionSettings = document.querySelector("#exerciseSessionSettings");
const postureHoursInput = document.querySelector("#postureHoursInput");
const postureMinutesInput = document.querySelector("#postureMinutesInput");
const postureSecondsInput = document.querySelector("#postureSecondsInput");
const targetRepsInput = document.querySelector("#targetRepsInput");
const targetSetsInput = document.querySelector("#targetSetsInput");
const setControls = document.querySelector("#setControls");
const setCount = document.querySelector("#setCount");
const repProgress = document.querySelector("#repProgress");
const sessionReport = document.querySelector("#sessionReport");
const reportTitle = document.querySelector("#reportTitle");
const reportSummary = document.querySelector("#reportSummary");
const reportIssues = document.querySelector("#reportIssues");
const newSessionButton = document.querySelector("#newSessionButton");

const DEFAULT_LIMITS = {
  neckSide: 15,
  neckFront: 6,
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
let mode = "posture";
let squatTracking = { descending: false, reachedDepth: false, reps: 0, lastRepMessage: "" };
let session = null;

const ISSUE_LABELS = {
  neckSide: "Neck — Side",
  neckFront: "Neck — Front",
  torsoLean: "Torso lean",
  squatDepth: "Squat depth",
};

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

function formatDuration(milliseconds) {
  const totalSeconds = Math.floor(Math.max(0, milliseconds) / 1000);
  const seconds = String(totalSeconds % 60).padStart(2, "0");
  const minutes = String(Math.floor(totalSeconds / 60) % 60).padStart(2, "0");
  const hours = String(Math.floor(totalSeconds / 3600)).padStart(2, "0");
  return `${hours}:${minutes}:${seconds}`;
}

function formatTrackedDuration(milliseconds) {
  return milliseconds < 60000
    ? `${(Math.max(0, milliseconds) / 1000).toFixed(1)}s`
    : formatDuration(milliseconds);
}

function sessionElapsedAt(now) {
  const elapsed = session.elapsedMs + (session.running ? now - session.startedAt : 0);
  return session.mode === "posture" ? Math.min(elapsed, session.targetDurationMs) : elapsed;
}

function getSessionTargets() {
  if (mode === "posture") {
    const hours = postureHoursInput.valueAsNumber;
    const minutes = postureMinutesInput.valueAsNumber;
    const seconds = postureSecondsInput.valueAsNumber;
    const validParts = Number.isInteger(hours) && hours >= 0 && hours <= 99 &&
      Number.isInteger(minutes) && minutes >= 0 && minutes <= 59 &&
      Number.isInteger(seconds) && seconds >= 0 && seconds <= 59;
    const durationMs = (hours * 3600 + minutes * 60 + seconds) * 1000;
    return validParts && durationMs > 0 ? { durationMs } : null;
  }

  const reps = targetRepsInput.valueAsNumber;
  const sets = targetSetsInput.valueAsNumber;
  return Number.isInteger(reps) && reps >= 1 && reps <= 100 &&
    Number.isInteger(sets) && sets >= 1 && sets <= 20
    ? { reps, sets }
    : null;
}

function closeSessionIssues(elapsedAt) {
  for (const [name, startedAt] of Object.entries(session.activeIssues)) {
    session.issueIntervals[name].push({ start: startedAt, end: elapsedAt });
    delete session.activeIssues[name];
  }
}

function updateSessionIssues(issueNames, now) {
  if (!session?.running) return;

  const elapsedAt = sessionElapsedAt(now);
  const currentIssues = new Set(issueNames);
  for (const [name, startedAt] of Object.entries(session.activeIssues)) {
    if (!currentIssues.has(name)) {
      session.issueIntervals[name].push({ start: startedAt, end: elapsedAt });
      delete session.activeIssues[name];
    }
  }
  for (const name of currentIssues) {
    if (session.activeIssues[name] == null) {
      session.activeIssues[name] = elapsedAt;
      session.issueIntervals[name] ??= [];
    }
  }
}

function updateSessionControls() {
  const running = Boolean(session?.running);
  const hasSession = Boolean(session);
  const targets = getSessionTargets();
  const exerciseMode = mode === "exercise";
  postureSessionSettings.hidden = exerciseMode;
  exerciseSessionSettings.hidden = !exerciseMode;
  sessionTimerLabel.textContent = exerciseMode ? "Elapsed time" : "Time remaining";
  sessionStartButton.textContent = exerciseMode ? "Start workout" : "Start timer";
  sessionStartButton.disabled = !stream || hasSession || calibrating || !targets;
  sessionPauseButton.hidden = !hasSession;
  sessionPauseButton.textContent = running ? "Pause" : "Resume";
  sessionFinishButton.hidden = !hasSession;
  sessionPauseButton.disabled = !stream;
  setControls.hidden = mode !== "exercise" || !hasSession || session.mode !== "exercise";
  const targetReps = session?.targetReps ?? targetRepsInput.valueAsNumber;
  const targetSets = session?.targetSets ?? targetSetsInput.valueAsNumber;
  [postureHoursInput, postureMinutesInput, postureSecondsInput, targetRepsInput, targetSetsInput]
    .forEach((input) => {
      input.disabled = hasSession;
    });
  const completedSets = session?.sets.length ?? 0;
  const repsInSet = session ? session.reps % session.targetReps : 0;
  setCount.textContent = `${completedSets} / ${targetSets}`;
  repProgress.textContent = `${repsInSet} / ${targetReps}`;
  const previewDuration = targets?.durationMs ?? 0;
  const timeValue = hasSession
    ? session.mode === "posture"
      ? Math.max(0, session.targetDurationMs - sessionElapsedAt(performance.now()))
      : sessionElapsedAt(performance.now())
    : sessionReport.hidden && !exerciseMode ? previewDuration : 0;
  sessionTimer.textContent = formatDuration(timeValue);

  const modeLocked = hasSession;
  modeButtons.forEach((button) => {
    button.disabled = modeLocked;
  });
  checkboxes.forEach((checkbox) => {
    checkbox.disabled = modeLocked;
  });
  calibrateButton.disabled = !stream || modeLocked;

  if (!hasSession) {
    sessionHint.textContent = sessionReport.hidden
      ? stream
        ? exerciseMode
          ? "Set a rep and set target; statistics appear automatically when the workout goal is reached."
          : "Choose a duration; posture statistics appear automatically when the countdown ends."
        : "Start the camera, set your target, then begin."
      : "Session complete. Review your analytics below or start another session.";
  } else if (running) {
    sessionHint.textContent = exerciseMode
      ? `Tracking ${session.targetReps} reps per set for ${session.targetSets} sets.`
      : "Posture countdown is running. Statistics will appear when it reaches zero.";
  } else {
    sessionHint.textContent = stream
      ? "Session paused. Resume when ready or finish early to view statistics."
      : "Session paused. Restart the camera to resume or finish early to view statistics.";
  }
}

function startSession() {
  const targets = getSessionTargets();
  if (!stream || session || calibrating || !targets) return;

  session = {
    mode,
    running: true,
    startedAt: performance.now(),
    elapsedMs: 0,
    targetDurationMs: targets.durationMs ?? null,
    targetReps: targets.reps ?? null,
    targetSets: targets.sets ?? null,
    reps: 0,
    activeIssues: {},
    issueIntervals: {},
    sets: [],
    completedGoal: false,
  };
  sessionReport.hidden = true;
  badSince = { neckSide: null, neckFront: null };
  if (mode === "exercise") {
    squatTracking = { descending: false, reachedDepth: false, reps: 0, lastRepMessage: "" };
    repCount.textContent = "0";
    squatFeedback.textContent = "Stand tall to begin your first rep.";
    kneeMetric.textContent = "—";
    depthMetric.textContent = "Waiting";
    torsoMetric.textContent = "—";
    depthMetricCard.classList.remove("good", "needs-work");
    torsoMetricCard.classList.remove("good", "needs-work");
  }
  updateSessionControls();
}

function pauseSession() {
  if (!session?.running) return;
  if (session.mode === "posture" &&
    sessionElapsedAt(performance.now()) >= session.targetDurationMs) {
    finishSession();
    return;
  }

  const now = performance.now();
  const elapsedAt = sessionElapsedAt(now);
  closeSessionIssues(elapsedAt);
  session.elapsedMs = elapsedAt;
  session.running = false;
  updateSessionControls();
}

function resumeSession() {
  if (!session || session.running || !stream) return;
  session.startedAt = performance.now();
  session.running = true;
  updateSessionControls();
  finishSessionIfGoalReached();
}

function recordSessionRep() {
  if (!session?.running || session.mode !== "exercise") return;

  session.reps += 1;
  if (session.reps % session.targetReps === 0) {
    session.sets.push({ reps: session.targetReps });
    if (session.sets.length >= session.targetSets) {
      session.completedGoal = true;
    }
  }
}

function mergeIntervals(intervals) {
  const sorted = intervals
    .filter((interval) => interval.end > interval.start)
    .sort((a, b) => a.start - b.start);
  const merged = [];
  for (const interval of sorted) {
    const previous = merged[merged.length - 1];
    if (previous && interval.start <= previous.end) {
      previous.end = Math.max(previous.end, interval.end);
    } else {
      merged.push({ ...interval });
    }
  }
  return merged;
}

function renderSessionReport(completedSession) {
  const elapsedMs = completedSession.elapsedMs;
  const issueStats = Object.entries(completedSession.issueIntervals).map(([name, intervals]) => {
    const durations = intervals.map((interval) => interval.end - interval.start);
    return {
      name,
      duration: durations.reduce((sum, duration) => sum + duration, 0),
      longest: Math.max(0, ...durations),
    };
  }).filter((issue) => issue.duration > 0);
  const allIntervals = Object.values(completedSession.issueIntervals).flat();
  const errorMs = mergeIntervals(allIntervals)
    .reduce((sum, interval) => sum + interval.end - interval.start, 0);
  const stats = [
    ["Session duration", formatDuration(elapsedMs)],
    ["Time with any issue", formatTrackedDuration(errorMs)],
  ];

  if (completedSession.mode === "exercise") {
    stats.push(
      ["Completed reps", String(completedSession.reps)],
      ["Completed sets", String(completedSession.sets.length)],
      [
        "Reps per set",
        completedSession.sets.map((set) => set.reps).join(", ") || "Not recorded",
      ]
    );
    reportTitle.textContent = "Squat session analytics";
  } else {
    reportTitle.textContent = "Posture session analytics";
  }

  reportSummary.replaceChildren();
  for (const [label, value] of stats) {
    const card = document.createElement("div");
    card.className = "report-stat";
    const title = document.createElement("span");
    title.textContent = label;
    const result = document.createElement("strong");
    result.textContent = value;
    card.append(title, result);
    reportSummary.append(card);
  }

  reportIssues.replaceChildren();
  if (!issueStats.length) {
    const empty = document.createElement("p");
    empty.className = "report-empty";
    empty.textContent = "No incorrect posture or form issues were detected.";
    reportIssues.append(empty);
  } else {
    for (const issue of issueStats) {
      const row = document.createElement("div");
      row.className = "report-issue";
      const label = document.createElement("span");
      label.textContent = `${ISSUE_LABELS[issue.name]} · longest ${formatTrackedDuration(issue.longest)}`;
      const duration = document.createElement("strong");
      duration.textContent = formatTrackedDuration(issue.duration);
      row.append(label, duration);
      reportIssues.append(row);
    }
  }
  sessionReport.hidden = false;
  sessionReport.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

function finishSession() {
  if (!session) return;
  if (session.running) {
    const now = performance.now();
    const elapsedAt = sessionElapsedAt(now);
    closeSessionIssues(elapsedAt);
    session.elapsedMs = elapsedAt;
    session.running = false;
  }

  renderSessionReport(session);
  session = null;
  updateSessionControls();
}

function finishSessionIfGoalReached() {
  if (!session) return;
  const postureTimerDone = session.mode === "posture" && session.running &&
    sessionElapsedAt(performance.now()) >= session.targetDurationMs;
  if (postureTimerDone || session.completedGoal) finishSession();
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

function jointAngle(a, vertex, c) {
  const first = { x: a.x - vertex.x, y: a.y - vertex.y };
  const second = { x: c.x - vertex.x, y: c.y - vertex.y };
  const dot = first.x * second.x + first.y * second.y;
  const lengths = Math.hypot(first.x, first.y) * Math.hypot(second.x, second.y);
  if (!lengths) return null;
  const cosine = Math.max(-1, Math.min(1, dot / lengths));
  return Math.acos(cosine) * 180 / Math.PI;
}

function chooseSquatSide(points) {
  const left = { shoulder: points[11], hip: points[23], knee: points[25], ankle: points[27] };
  const right = { shoulder: points[12], hip: points[24], knee: points[26], ankle: points[28] };
  const visibility = (point) => point.visibility ?? 1;
  const sideScore = (side) => Object.values(side).reduce((sum, point) => sum + visibility(point), 0);
  return sideScore(left) >= sideScore(right) ? left : right;
}

function getSquatMeasurements(points) {
  const side = chooseSquatSide(points);
  if (!Object.values(side).every((point) => visiblePoint(point))) return null;

  const toPixels = ({ x, y }) => ({ x: x * video.videoWidth, y: y * video.videoHeight });
  const shoulder = toPixels(side.shoulder);
  const hip = toPixels(side.hip);
  const knee = toPixels(side.knee);
  const ankle = toPixels(side.ankle);
  const kneeAngle = jointAngle(hip, knee, ankle);
  if (kneeAngle == null) return null;

  return {
    kneeAngle,
    torsoLean: angleFromVertical(shoulder, hip),
    deepEnough: side.hip.y >= side.knee.y - 0.035,
  };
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

function setMode(nextMode) {
  mode = nextMode;
  for (const button of modeButtons) {
    const active = button.dataset.mode === mode;
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
  }

  const exerciseMode = mode === "exercise";
  postureControls.hidden = exerciseMode;
  postureResults.hidden = exerciseMode;
  exercisePanel.hidden = !exerciseMode;
  exerciseResults.hidden = !exerciseMode;
  postureWarning.hidden = true;
  badSince = { neckSide: null, neckFront: null };
  updateSessionControls();
}

function updateSquatResults(measurements) {
  if (!measurements) {
    squatTracking.descending = false;
    squatTracking.reachedDepth = false;
    squatFeedback.textContent = "Pose not clear. Stand side-on with your full body in frame.";
    kneeMetric.textContent = "—";
    depthMetric.textContent = "Not visible";
    torsoMetric.textContent = "—";
    depthMetricCard.classList.remove("good", "needs-work");
    torsoMetricCard.classList.remove("good", "needs-work");
    return;
  }

  const { kneeAngle, torsoLean, deepEnough } = measurements;
  kneeMetric.textContent = `${Math.round(180 - kneeAngle)}°`;
  torsoMetric.textContent = `${Math.round(torsoLean)}°`;
  depthMetricCard.classList.toggle("good", deepEnough && kneeAngle < 120);
  depthMetricCard.classList.toggle("needs-work", !deepEnough && kneeAngle < 120);
  torsoMetricCard.classList.toggle("needs-work", torsoLean > 55 && kneeAngle < 155);
  torsoMetricCard.classList.toggle("good", !(torsoLean > 55 && kneeAngle < 155));

  let feedback;
  if (kneeAngle < 150 && !squatTracking.descending) {
    squatTracking.descending = true;
    squatTracking.reachedDepth = false;
    squatTracking.lastRepMessage = "";
  }
  if (squatTracking.descending && deepEnough && kneeAngle < 120) {
    squatTracking.reachedDepth = true;
  }

  if (squatTracking.descending && kneeAngle > 155) {
    squatTracking.reps += 1;
    recordSessionRep();
    if (squatTracking.reachedDepth) {
      squatTracking.lastRepMessage = "Good rep — you reached a solid depth.";
    } else {
      squatTracking.lastRepMessage = "Rep complete. Try to reach thigh-parallel depth next time.";
    }
    squatTracking.descending = false;
    squatTracking.reachedDepth = false;
  }

  if (squatTracking.descending && torsoLean > 55) {
    feedback = "Your torso is leaning forward a lot — try lifting your chest.";
  } else if (squatTracking.descending && kneeAngle < 120 && !deepEnough) {
    feedback = "Go a little deeper, aiming to bring your hip down to knee height.";
  } else if (squatTracking.descending && kneeAngle < 120 && deepEnough) {
    feedback = "Good depth — press through your feet to stand.";
  } else if (squatTracking.descending) {
    feedback = "Lower with control and keep your feet planted.";
  } else if (squatTracking.lastRepMessage) {
    feedback = squatTracking.lastRepMessage;
  } else {
    feedback = "Stand tall to begin your squat.";
  }

  repCount.textContent = String(squatTracking.reps);
  depthMetric.textContent = squatTracking.descending
    ? (kneeAngle < 120 ? (deepEnough ? "Good" : "Shallow") : "In progress")
    : "Standing";
  squatFeedback.textContent = feedback;
  updateSessionControls();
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
    updateSessionControls();

    await detectFrame();
  } catch (error) {
    console.error(error);
    cameraButton.disabled = false;
    cameraButton.textContent = "Start camera";
    statusBadge.textContent = "Camera off";
    updateSessionControls();
    showToast(error.message || "Could not start the camera.");
  }
}

function stopCamera() {
  pauseSession();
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
  if (!session) {
    squatTracking = { descending: false, reachedDepth: false, reps: 0, lastRepMessage: "" };
    repCount.textContent = "0";
    squatFeedback.textContent = "Start the camera and stand side-on to begin.";
    kneeMetric.textContent = "—";
    depthMetric.textContent = "Waiting";
    torsoMetric.textContent = "—";
    depthMetricCard.classList.remove("good", "needs-work");
    torsoMetricCard.classList.remove("good", "needs-work");
  }
  updateSessionControls();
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

      if (mode === "exercise") {
        const measurements = getSquatMeasurements(points);
        updateSquatResults(measurements);
        const issues = [];
        if (measurements && squatTracking.descending) {
          if (measurements.torsoLean > 55) issues.push("torsoLean");
          if (measurements.kneeAngle < 120 && !measurements.deepEnough) {
            issues.push("squatDepth");
          }
        }
        updateSessionIssues(issues, performance.now());
      } else {
        const partResults = {};
        const now = performance.now();
        const issues = [];
        for (const name of selectedChecks()) {
          const result = CHECKS[name](points);
          if (!result) {
            badSince[name] = null;
            partResults[name] = null;
            continue;
          }

          if (result.bad) {
            badSince[name] ??= now;
            issues.push(name);
          } else {
            badSince[name] = null;
          }

          const alert = Boolean(badSince[name] && now - badSince[name] > BAD_SECONDS * 1000);
          partResults[name] = { ...result, alert };
        }
        updateSessionIssues(issues, now);
        updateResultCards(partResults);
      }
      finishSessionIfGoalReached();
    } else {
      updateSessionIssues([], performance.now());
      badSince = { neckSide: null, neckFront: null };
      postureWarning.hidden = true;
      if (mode === "exercise") {
        updateSquatResults(null);
      } else {
        results.innerHTML = '<p class="empty-result">No pose detected. Move into camera view.</p>';
      }
    }
  }

  animationFrame = requestAnimationFrame(detectFrame);
}

function calibrate() {
  if (!stream || calibrating) return;

  calibrating = true;
  calibrateButton.textContent = "Calibrating...";
  calibrateButton.disabled = true;
  updateSessionControls();
  const measurements = { neckSide: [], neckFront: [] };

  const collect = () => {
    if (!stream) {
      calibrating = false;
      calibrateButton.textContent = "Calibrate";
      calibrateButton.disabled = false;
      updateSessionControls();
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
    updateSessionControls();
    showToast("Calibration complete. Sit in a good posture when calibrating.");
  }, 3000);
}

cameraButton.addEventListener("click", startCamera);
calibrateButton.addEventListener("click", calibrate);
sessionStartButton.addEventListener("click", startSession);
sessionPauseButton.addEventListener("click", () => {
  if (session?.running) {
    pauseSession();
  } else {
    resumeSession();
  }
});
sessionFinishButton.addEventListener("click", finishSession);
newSessionButton.addEventListener("click", () => {
  sessionReport.hidden = true;
  updateSessionControls();
});
[postureHoursInput, postureMinutesInput, postureSecondsInput, targetRepsInput, targetSetsInput]
  .forEach((input) => {
    input.addEventListener("input", updateSessionControls);
  });
modeButtons.forEach((button) => {
  button.addEventListener("click", () => setMode(button.dataset.mode));
});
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

window.setInterval(() => {
  if (session?.running) {
    finishSessionIfGoalReached();
    if (session?.running) {
      const currentTime = sessionElapsedAt(performance.now());
      sessionTimer.textContent = formatDuration(
        session.mode === "posture"
          ? Math.max(0, session.targetDurationMs - currentTime)
          : currentTime
      );
    }
  }
}, 250);
updateSessionControls();
