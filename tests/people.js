// Made-up bodies for the tests, in real proportions, as MediaPipe would report them (x and y as fractions of the frame).
import { L } from "../src/pose/geometry.js";

const rad = (deg) => (deg * Math.PI) / 180;
export const ASPECT = 16 / 9;

/** A point `length` away from `from`; angle 0 = straight down, 90 = to the right, 180 = straight up. */
const go = (from, length, angle) => ({ x: from.x + length * Math.sin(rad(angle)), y: from.y + length * Math.cos(rad(angle)) });

const noise = (seed) => {
  let s = seed;
  return () => { s = (s * 16807) % 2147483647; return s / 2147483647 - 0.5; };
};
const random = noise(42);

export function landmarks(joints, { aspect = ASPECT, jitter = 0, hidden = [] } = {}) {
  const list = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0 }));
  for (const [name, p] of Object.entries(joints)) {
    list[L[name]] = {
      x: p.x / aspect + random() * jitter, y: p.y + random() * jitter, visibility: hidden.includes(name) ? 0.1 : 0.95,
    };
  }
  return list;
}

/** Side view, facing right. */
export function sideBody({ knee = 175, lean = 2, elbow = 170, upperArm = 0, neck = 0 } = {}) {
  const ankle = { x: 0.9, y: 0.92 };
  const shin = (180 - knee) * 0.3;
  const kneeP = go(ankle, 0.22, 180 - shin);
  const hip = go(kneeP, 0.22, 180 + (180 - knee) - shin);
  const shoulder = go(hip, 0.27, 180 - lean);
  const elbowP = go(shoulder, 0.16, upperArm - lean);
  const wrist = go(elbowP, 0.14, upperArm - lean + (180 - elbow));
  const ear = go(shoulder, 0.12, 180 - lean - neck);
  const nose = { x: ear.x + 0.05, y: ear.y + 0.01 };
  const one = { Shoulder: shoulder, Elbow: elbowP, Wrist: wrist, Hip: hip, Knee: kneeP, Ankle: ankle, Ear: ear, Eye: nose };
  return Object.fromEntries([["nose", nose], ...["left", "right"].flatMap((s) => Object.entries(one).map(([k, p]) => [s + k, p]))]);
}

/** Front view. The person's left is on the right of the picture. */
export function frontBody({ left = 8, right = 8, elbowBend = 5, press = null, kneeLeft = 0, kneeRight = 0, tilt = 0, roll = 0 } = {}) {
  const c = { x: 0.9, y: 0.32 };
  const out = { nose: { x: c.x, y: c.y - 0.13 } };
  for (const [name, sign, lift, knee] of [["left", 1, left, kneeLeft], ["right", -1, right, kneeRight]]) {
    const shoulder = { x: c.x + sign * 0.09, y: c.y };
    const hip = { x: c.x + sign * 0.05, y: c.y + 0.26 };
    const arm = press == null ? lift : 40 + press * 125;
    const bend = press == null ? elbowBend : 130 - press * 122;
    const elbow = go(shoulder, 0.15, sign * arm);
    const wrist = go(elbow, 0.14, sign * (arm + bend));
    const kneeP = { x: hip.x, y: hip.y + 0.21 * Math.cos(rad(knee)) };
    const up = rad(tilt);
    const head = (dx, dy) => ({ x: c.x + dx * Math.cos(up) - dy * Math.sin(up), y: c.y - 0.13 + dx * Math.sin(up) + dy * Math.cos(up) });
    Object.assign(out, {
      [`${name}Shoulder`]: shoulder, [`${name}Hip`]: hip, [`${name}Elbow`]: elbow, [`${name}Wrist`]: wrist,
      [`${name}Knee`]: kneeP, [`${name}Ankle`]: { x: kneeP.x, y: kneeP.y + 0.2 },
      [`${name}Ear`]: head(sign * 0.045, 0), [`${name}Eye`]: head(sign * 0.02, -0.01),
    });
  }
  const r = rad(roll);
  return Object.fromEntries(Object.entries(out).map(([k, p]) => {
    const [dx, dy] = [p.x - 0.9, p.y - 0.5];
    return [k, { x: 0.9 + dx * Math.cos(r) - dy * Math.sin(r), y: 0.5 + dx * Math.sin(r) + dy * Math.cos(r) }];
  }));
}
