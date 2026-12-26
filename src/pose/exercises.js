// The five exercises: how to film each one, what counts as a rep, and which form mistakes to look for.
//
// measure(points, side) returns null when the body parts it needs are hidden, otherwise:
//   signal   the number that moves during a rep
//   metrics  the live numbers, keyed like `metrics` below
//   issues   form mistakes true in this frame
//   reach    the angle that decides whether it's a full rep, compared with `goal`
//   sides    the same angle for the left and right, where the camera can see it
import { L, distance, jointAngle, leanAngle, middle, seen, slopeAngle, clamp } from "./geometry.js";

const LEFT = { ear: 7, shoulder: 11, elbow: 13, wrist: 15, hip: 23, knee: 25, ankle: 27 };
const RIGHT = { ear: 8, shoulder: 12, elbow: 14, wrist: 16, hip: 24, knee: 26, ankle: 28 };
export const sideOf = (points, side) =>
  Object.fromEntries(Object.entries(side === "left" ? LEFT : RIGHT).map(([name, index]) => [name, points[index]]));

const torso = (points) => ({
  shoulders: middle(points[L.leftShoulder], points[L.rightShoulder]),
  hips: middle(points[L.leftHip], points[L.rightHip]),
});
const mean = (a, b) => (a + b) / 2;

export const EXERCISES = [
  {
    id: "squat",
    name: "Bodyweight squat",
    short: "Legs and glutes",
    view: "side",
    parts: ["shoulder", "hip", "knee", "ankle"],
    camera: {
      angle: "90° to your side", height: "Hip height", distance: "2.5–3 m away", tilt: "Upright, lens level",
      fit: "Head to feet",
    },
    steps: "Feet shoulder-width apart. Sit back until your thighs are level, then stand tall.",
    start: "Stand tall to begin.",
    rest: 165, target: 95,
    metrics: { knee: "Knee bend", depth: "Thigh angle", lean: "Torso lean" },
    goal: { label: "Thigh angle", start: 90, limit: 20, hint: "0° is level with the floor. Aim for 20° or less." },
    phases: ["Lower", "Stand"],
    shallow: "Go a little deeper, until your thighs are about level.",
    issues: { torsoLean: ["Torso leaning forward", "Lift your chest, you're leaning far forward."] },
    measure(points, side) {
      const s = sideOf(points, side);
      const knee = jointAngle(s.hip, s.knee, s.ankle);
      if (knee == null) return null;
      const lean = Math.abs(leanAngle(s.hip, s.shoulder));
      // 90 = standing, 0 = thigh level with the floor. Doesn't depend on how far away the camera is.
      const thigh = Math.asin(clamp((s.knee.y - s.hip.y) / (distance(s.hip, s.knee) || 1), -1, 1)) * 180 / Math.PI;
      return {
        signal: knee, reach: Math.max(0, thigh),
        metrics: { knee: 180 - knee, depth: Math.max(0, thigh), lean },
        issues: { torsoLean: lean > 55 },
      };
    },
  },
  {
    id: "bicepCurl",
    name: "Bicep curl",
    short: "Front of the arms",
    view: "side",
    parts: ["shoulder", "elbow", "wrist", "hip"],
    camera: {
      angle: "90° to your side", height: "Chest height", distance: "1.5–2 m away", tilt: "Upright, lens level",
      fit: "Head to hips, with elbow room",
    },
    steps: "Elbow by your ribs. Curl your hand to your shoulder, then lower it all the way.",
    start: "Let your arm hang straight to begin.",
    rest: 150, target: 60,
    metrics: { elbow: "Elbow angle", upperArm: "Elbow drift", lean: "Body swing" },
    goal: { label: "Elbow angle", start: 165, limit: 70, hint: "Smaller means a higher curl. Aim for 70° or less." },
    phases: ["Curl", "Lower"],
    shallow: "Curl higher, bringing your hand close to your shoulder.",
    issues: {
      elbowDrift: ["Elbow drifting", "Keep your elbow beside your ribs."],
      bodySwing: ["Swinging your body", "Stand still and let your arm do the work."],
    },
    measure(points, side) {
      const s = sideOf(points, side);
      const elbow = jointAngle(s.shoulder, s.elbow, s.wrist);
      const upperArm = jointAngle(s.hip, s.shoulder, s.elbow);
      if (elbow == null || upperArm == null) return null;
      const lean = Math.abs(leanAngle(s.hip, s.shoulder));
      return {
        signal: elbow, reach: elbow, sides: { [side]: elbow },
        metrics: { elbow, upperArm, lean },
        issues: { elbowDrift: upperArm > 35, bodySwing: lean > 18 },
      };
    },
  },
  {
    id: "lateralRaise",
    name: "Side arm raise",
    short: "Shoulders",
    view: "front",
    parts: ["shoulder", "elbow", "wrist", "hip"],
    camera: {
      angle: "0°, straight in front", height: "Chest height", distance: "2–2.5 m away", tilt: "Upright, lens level",
      fit: "Head to hips, arms spread wide",
    },
    steps: "Arms by your sides. Lift both out to shoulder height, then lower slowly.",
    start: "Rest your arms by your sides to begin.",
    rest: 22, target: 82,
    metrics: { lift: "Arm lift", even: "Left/right gap", elbow: "Elbow angle" },
    goal: { label: "Arm lift", start: 10, limit: 72, hint: "90° is shoulder height. Aim for 72° or more with both arms." },
    phases: ["Lift", "Lower"],
    shallow: "Lift a little higher, up to shoulder height.",
    issues: {
      tooHigh: ["Arms too high", "Stop at shoulder height."],
      uneven: ["Arms uneven", "Lift both arms to the same height."],
      bentArms: ["Elbows bending", "Keep your arms long, with only a soft bend."],
    },
    measure(points) {
      const [l, r] = [sideOf(points, "left"), sideOf(points, "right")];
      const left = jointAngle(l.hip, l.shoulder, l.elbow);
      const right = jointAngle(r.hip, r.shoulder, r.elbow);
      const elbow = Math.min(
        jointAngle(l.shoulder, l.elbow, l.wrist) ?? 180, jointAngle(r.shoulder, r.elbow, r.wrist) ?? 180);
      if (left == null || right == null) return null;
      const lift = mean(left, right);
      const even = Math.abs(left - right);
      return {
        signal: lift, reach: Math.min(left, right), sides: { left, right },
        metrics: { lift, even, elbow },
        issues: { tooHigh: lift > 112, uneven: even > 20, bentArms: lift > 40 && elbow < 130 },
      };
    },
  },
  {
    id: "overheadPress",
    name: "Overhead press",
    short: "Shoulders and arms",
    view: "front",
    parts: ["shoulder", "elbow", "wrist", "hip"],
    camera: {
      angle: "0°, straight in front", height: "Chest height", distance: "2–2.5 m away", tilt: "Upright, lens level",
      fit: "Hips up to raised hands",
    },
    steps: "Hands at your shoulders. Press both straight up, then bring them back down.",
    start: "Bring your hands to your shoulders to begin.",
    rest: 0.25, target: 0.85,
    metrics: { elbow: "Elbow angle", even: "Left/right gap", lean: "Side lean" },
    goal: { label: "Elbow angle", start: 60, limit: 145, hint: "180° is a straight arm. Aim for 145° or more at the top." },
    phases: ["Press", "Lower"],
    shallow: "Press all the way up until your arms are straight.",
    issues: {
      uneven: ["Hands uneven", "Press both hands up together."],
      sideLean: ["Leaning sideways", "Stand tall and keep your weight centred."],
    },
    measure(points) {
      const [l, r] = [sideOf(points, "left"), sideOf(points, "right")];
      const { shoulders, hips } = torso(points);
      const size = distance(shoulders, hips);
      const elbows = [jointAngle(l.shoulder, l.elbow, l.wrist), jointAngle(r.shoulder, r.elbow, r.wrist)];
      if (!size || elbows.includes(null)) return null;
      // Hand height above the shoulder, measured in torso lengths so distance to the camera doesn't matter.
      const left = (l.shoulder.y - l.wrist.y) / size;
      const right = (r.shoulder.y - r.wrist.y) / size;
      const lean = Math.abs(leanAngle(hips, shoulders));
      const gap = Math.abs(slopeAngle(l.wrist, r.wrist) - slopeAngle(l.shoulder, r.shoulder));
      return {
        signal: mean(left, right), reach: Math.min(...elbows), sides: { left: elbows[0], right: elbows[1] },
        metrics: { elbow: Math.min(...elbows), even: gap, lean },
        issues: { uneven: mean(left, right) > 0.2 && Math.abs(left - right) > 0.22, sideLean: lean > 12 },
      };
    },
  },
  {
    id: "kneeRaise",
    name: "Standing knee raise",
    short: "Hips, core and balance",
    view: "front",
    parts: ["shoulder", "hip", "knee"],
    camera: {
      angle: "0°, straight in front", height: "Hip height", distance: "2.5–3 m away", tilt: "Upright, lens level",
      fit: "Head to feet",
    },
    steps: "Stand tall and lift one knee to hip height. Lower it, then switch legs.",
    start: "Stand on both feet to begin.",
    rest: 25, target: 78,
    metrics: { lift: "Knee lift", leg: "Leg", lean: "Side lean" },
    goal: { label: "Knee lift", start: 0, limit: 68, hint: "90° is hip height. Aim for 68° or more." },
    phases: ["Lift", "Lower"],
    shallow: "Lift your knee higher, up to hip height.",
    issues: { sideLean: ["Leaning sideways", "Stay tall instead of leaning to one side."] },
    measure(points) {
      const { shoulders, hips } = torso(points);
      const left = points[L.leftKnee].y - points[L.leftHip].y;
      const right = points[L.rightKnee].y - points[L.rightHip].y;
      const standing = Math.max(left, right);
      if (standing <= 0) return null;
      // Seen from the front a lifted thigh points at the camera, so it looks shorter. Comparing it with the
      // standing thigh gives how far it has lifted: 0 = straight down, 90 = level with the hip.
      const lift = Math.acos(clamp(Math.min(left, right) / standing, 0, 1)) * 180 / Math.PI;
      const lean = Math.abs(leanAngle(hips, shoulders));
      return {
        signal: lift, reach: lift, sides: { [left < right ? "left" : "right"]: lift },
        metrics: { lift, leg: lift < 30 ? "—" : left < right ? "Left" : "Right", lean },
        issues: { sideLean: lean > 12 },
      };
    },
  },
];

/** For some goals a smaller angle is better (a deeper squat), for others a bigger one (a higher arm). */
export const better = ({ start, limit }, a, b) => (limit < start ? a < b : a > b);
export const reached = (goal, value) => value === goal.limit || better(goal, value, goal.limit);

export const exerciseById = (id) => EXERCISES.find((exercise) => exercise.id === id);

export function partsVisible(exercise, points, side) {
  const sides = exercise.view === "side" ? [side] : ["left", "right"];
  return sides.every((name) => {
    const s = sideOf(points, name);
    return seen(...exercise.parts.map((part) => s[part]));
  });
}
