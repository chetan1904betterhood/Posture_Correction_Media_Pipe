import { L, Smoother, Steady, ViewCheck, leanAngle, seen, slopeAngle } from "./geometry.js";
import { sideOf } from "./exercises.js";

export const NECK_CHECKS = {
  neckSide: { name: "Neck: side view", view: "side", limit: 15, turnHint: "Turn side-on to the camera" },
  neckFront: { name: "Neck: front view", view: "front", limit: 6, turnHint: "Face the camera" },
};

const ALERT_MS = 1000;
const CALIBRATION_MARGIN = { neckSide: 8, neckFront: 4 };

/**
 * How far the head sits in front of the shoulders. Negative = behind them.
 *
 * Leaning back in a chair, it's measured from the line of the back. Leaning forward, it's measured from straight up:
 * in a full slump the head lines up with the back, so measuring from the back would call it perfect.
 */
function forwardHead(points, tracker) {
  const [left, right] = [sideOf(points, "left"), sideOf(points, "right")];
  const side = left.shoulder.visibility + left.ear.visibility >= right.shoulder.visibility + right.ear.visibility
    ? left : right;
  if (!seen(side.ear, side.shoulder)) return null;
  const facing = Math.sign(points[L.nose].x - side.ear.x) || 1;
  const head = leanAngle(side.shoulder, side.ear);
  // At a desk the hips are often hidden, and then straight up is used too. The gap between the two numbers stops it
  // from jumping back and forth when the hips are only just visible.
  tracker.seesHips = side.hip.visibility > (tracker.seesHips ? 0.35 : 0.65);
  const back = tracker.seesHips ? leanAngle(side.hip, side.shoulder) * facing : 0;
  return head * facing - Math.min(0, back);
}

/** Head tilt compared with the shoulders, so a slightly tilted phone doesn't read as a tilted neck. */
function headTilt(points) {
  const [leftEar, rightEar, leftEye, rightEye] = [L.leftEar, L.rightEar, L.leftEye, L.rightEye].map((i) => points[i]);
  const [leftShoulder, rightShoulder] = [points[L.leftShoulder], points[L.rightShoulder]];
  if (!seen(leftEar, rightEar, leftEye, rightEye, leftShoulder, rightShoulder)) return null;
  const head = (slopeAngle(rightEar, leftEar) + slopeAngle(rightEye, leftEye)) / 2;
  return head - slopeAngle(rightShoulder, leftShoulder);
}

const MEASURE = { neckSide: forwardHead, neckFront: headTilt };

export class NeckTracker {
  constructor(name) {
    this.name = name;
    this.config = NECK_CHECKS[name];
    this.view = new ViewCheck(this.config.view, 38);
    this.smoother = new Smoother({ minCutoff: 1, beta: 0.02 });
    this.alert = new Steady(ALERT_MS, 400);
    this.seesHips = false;
    this.calibration = null;
  }

  reset() {
    this.view.reset();
    this.smoother.reset();
    this.alert.reset();
  }

  /** Your own good posture becomes zero; the alert is measured from there. Uses the median, so one bad frame can't skew it. */
  calibrate(samples) {
    if (samples.length < 5) return false;
    const sorted = [...samples].sort((a, b) => a - b);
    this.calibration = {
      neutral: sorted[Math.floor(sorted.length / 2)], limit: CALIBRATION_MARGIN[this.name],
    };
    this.alert.reset();
    return true;
  }

  next(points, turn, now) {
    if (!points) {
      this.reset();
      return { state: "hidden" };
    }
    if (!this.view.next(turn, now)) {
      this.smoother.reset();
      this.alert.reset();
      return { state: "view" };
    }
    const raw = MEASURE[this.name](points, this);
    if (raw == null) {
      this.smoother.reset();
      this.alert.reset();
      return { state: "hidden" };
    }
    const value = this.smoother.next(raw, now);
    const { neutral, limit } = this.calibration ?? { neutral: 0, limit: this.config.limit };
    const offset = value - neutral;
    const angle = this.name === "neckSide" ? Math.max(0, offset) : Math.abs(offset);
    const bad = angle > limit;
    return { state: "tracking", raw: value, angle, limit, bad, alert: this.alert.next(bad, now) };
  }
}

