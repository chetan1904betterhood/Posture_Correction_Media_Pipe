// Angle maths on MediaPipe landmarks. No DOM in here, so it can be tested with plain Node.
//
// MediaPipe gives x as a fraction of the video's WIDTH and y as a fraction of its HEIGHT. Angles are only right once
// both are in the same unit, so everything below works on points from toFrame() (unit = video height).

export const L = {
  nose: 0, leftEye: 2, rightEye: 5, leftEar: 7, rightEar: 8,
  leftShoulder: 11, rightShoulder: 12, leftElbow: 13, rightElbow: 14, leftWrist: 15, rightWrist: 16,
  leftHip: 23, rightHip: 24, leftKnee: 25, rightKnee: 26, leftAnkle: 27, rightAnkle: 28,
};

const DEG = 180 / Math.PI;
export const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

export function toFrame(landmarks, aspect) {
  return landmarks.map((p) => ({ x: p.x * aspect, y: p.y, visibility: seenScore(p) }));
}

/** MediaPipe also guesses points outside the picture. Those guesses are not measurements, so they score 0. */
function seenScore(p) {
  const margin = 0.02;
  const inside = p.x >= -margin && p.x <= 1 + margin && p.y >= -margin && p.y <= 1 + margin;
  return inside ? p.visibility ?? 1 : 0;
}

export const seen = (...points) => points.every((p) => p && p.visibility >= 0.5);
export const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
export const middle = (a, b) => ({
  x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, visibility: Math.min(a.visibility, b.visibility),
});

/** Inside angle at `vertex`: 180 = straight. */
export function jointAngle(a, vertex, c) {
  const lengths = distance(a, vertex) * distance(c, vertex);
  if (!lengths) return null;
  const dot = (a.x - vertex.x) * (c.x - vertex.x) + (a.y - vertex.y) * (c.y - vertex.y);
  return Math.acos(clamp(dot / lengths, -1, 1)) * DEG;
}

/** Lean of the line going up from `low` to `high`: 0 = upright, positive = towards the right of the picture. */
export const leanAngle = (low, high) => Math.atan2(high.x - low.x, low.y - high.y) * DEG;

/** Slope of a line in the picture, from -90 to 90, whichever way round its ends are. */
export function slopeAngle(a, b) {
  let angle = Math.atan2(b.y - a.y, b.x - a.x) * DEG;
  if (angle > 90) angle -= 180;
  if (angle <= -90) angle += 180;
  return angle;
}

/** How far the shoulders are turned from the camera: 0 = facing it, 90 = side-on. Uses MediaPipe's 3D landmarks. */
export function bodyTurn(world) {
  const a = world?.[L.leftShoulder];
  const b = world?.[L.rightShoulder];
  if (!a || !b) return null;
  return Math.atan2(Math.abs(a.z - b.z), Math.abs(a.x - b.x)) * DEG;
}

/**
 * One Euro filter: steady when you hold still, quick when you move, so numbers don't flicker and reps don't lag.
 * https://gery.casiez.net/1euro/
 */
export class Smoother {
  constructor({ minCutoff = 1.5, beta = 0.05, maxGapMs = 700 } = {}) {
    Object.assign(this, { minCutoff, beta, maxGapMs });
    this.reset();
  }

  reset() {
    this.value = null;
    this.speed = 0;
    this.at = null;
  }

  next(value, now) {
    if (this.value == null || now - this.at > this.maxGapMs) {
      this.value = value;
      this.speed = 0;
      this.at = now;
      return value;
    }
    const dt = Math.max(1, now - this.at) / 1000;
    const weight = (cutoff) => 1 / (1 + 1 / (2 * Math.PI * cutoff * dt));
    this.speed += weight(1) * ((value - this.value) / dt - this.speed);
    this.value += weight(this.minCutoff + this.beta * Math.abs(this.speed)) * (value - this.value);
    this.at = now;
    return this.value;
  }
}

/** A yes/no that must hold for a while before it turns on, and again before it turns off. */
export class Steady {
  constructor(onMs, offMs = onMs) {
    Object.assign(this, { onMs, offMs, on: false, since: null });
  }

  reset() {
    this.on = false;
    this.since = null;
  }

  next(raw, now) {
    if (raw === this.on) {
      this.since = null;
    } else {
      this.since ??= now;
      if (now - this.since >= (raw ? this.onMs : this.offMs)) {
        this.on = raw;
        this.since = null;
      }
    }
    return this.on;
  }
}

/**
 * Checks the person is turned the way a measurement needs, with some slack so it doesn't flip at the border.
 * `allowed` is how many degrees off the ideal is still fine: large limb movements read well from a diagonal, a few
 * degrees of neck angle don't.
 */
export class ViewCheck {
  constructor(view, allowed) {
    this.view = view;
    this.allowed = allowed;
    this.smoother = new Smoother({ minCutoff: 0.8, beta: 0.01 });
    this.ok = false;
  }

  reset() {
    this.smoother.reset();
    this.ok = false;
  }

  next(turn, now) {
    if (turn == null) return this.ok;
    const value = this.smoother.next(turn, now);
    const off = this.view === "side" ? 90 - value : value;
    this.ok = off <= this.allowed + (this.ok ? 10 : 0);
    return this.ok;
  }
}
