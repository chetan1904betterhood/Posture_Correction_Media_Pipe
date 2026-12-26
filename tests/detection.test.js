import test from "node:test";
import assert from "node:assert/strict";
import { jointAngle, toFrame, bodyTurn } from "../src/pose/geometry.js";
import { EXERCISES, exerciseById } from "../src/pose/exercises.js";
import { RepTracker } from "../src/pose/repTracker.js";
import { NeckTracker } from "../src/pose/neckTracker.js";
import { analyse } from "../src/analysis.js";
import { ASPECT, frontBody, landmarks, sideBody } from "./people.js";

const FRAME = 1000 / 25;
const TURN = { side: 80, front: 5 };
const POSES = {
  squat: (t) => sideBody({ knee: 175 - 110 * t, lean: 2 + 33 * t }),
  bicepCurl: (t) => sideBody({ elbow: 168 - 125 * t, upperArm: 8 * t }),
  lateralRaise: (t) => frontBody({ left: 8 + 80 * t, right: 8 + 80 * t }),
  overheadPress: (t) => frontBody({ press: t }),
  kneeRaise: (t, rep) => frontBody(rep % 2 ? { kneeLeft: 88 * t } : { kneeRight: 88 * t }),
};

/** Plays reps through a tracker: a second of standing still, then reps of `ms` each. */
function play(id, { reps = 5, depth = 1, ms = 2000, pose = POSES[id], jitter = 0.004, turn, hidden = () => [], aspect = ASPECT } = {}) {
  const exercise = exerciseById(id);
  const tracker = new RepTracker(exercise);
  const rests = [];
  let last;
  const total = 1000 + reps * ms + 1000;
  for (let now = 0; now < total; now += FRAME) {
    const inside = (now - 1000) / ms;
    const rep = Math.floor(inside);
    const t = inside < 0 || inside >= reps ? 0 : depth * (1 - Math.cos((inside % 1) * 2 * Math.PI)) / 2;
    const points = toFrame(landmarks(pose(t, rep), { jitter, hidden: hidden(now), aspect }), aspect);
    last = tracker.next(points, turn ?? TURN[exercise.view], now);
    if (last.rep) rests.push(last.rep);
  }
  return { tracker, last, reps: rests };
}

test("angles don't depend on the shape of the video", () => {
  for (const aspect of [16 / 9, 4 / 3, 9 / 16]) {
    const p = toFrame(landmarks({ leftHip: { x: 0.3, y: 0.3 }, leftKnee: { x: 0.3, y: 0.5 }, leftAnkle: { x: 0.5, y: 0.5 } }, { aspect }), aspect);
    assert.ok(Math.abs(jointAngle(p[23], p[25], p[27]) - 90) < 0.01);
  }
});

test("points outside the picture count as not seen", () => {
  assert.equal(toFrame([{ x: 0.5, y: 1.2, visibility: 0.99 }], 1)[0].visibility, 0);
});

test("body turn reads front and side", () => {
  const world = (a, b) => { const w = []; w[11] = a; w[12] = b; return w; };
  assert.ok(bodyTurn(world({ x: 0.18, z: 0 }, { x: -0.18, z: 0.02 })) < 10);
  assert.ok(bodyTurn(world({ x: 0.02, z: 0.17 }, { x: -0.01, z: -0.17 })) > 80);
});

for (const { id } of EXERCISES) {
  test(`${id}: counts every full rep once, as good`, () => {
    const { tracker } = play(id);
    assert.deepEqual([tracker.reps, tracker.goodReps], [5, 5], JSON.stringify(tracker.repIssues));
  });
  test(`${id}: works in a portrait phone video`, () => {
    assert.equal(play(id, { aspect: 1.75 }).tracker.goodReps, 5);
  });
  test(`${id}: standing still counts nothing, even with shaky points`, () => {
    assert.equal(play(id, { depth: 0, jitter: 0.012 }).tracker.reps, 0);
  });
  test(`${id}: small movements don't count`, () => {
    assert.equal(play(id, { depth: 0.25 }).tracker.reps, 0);
  });
  test(`${id}: ignores the wrong camera view and says so`, () => {
    const { view } = exerciseById(id);
    const { tracker, last } = play(id, { turn: view === "side" ? 5 : 80 });
    assert.equal(tracker.reps, 0);
    assert.equal(last.state, "view");
  });
  test(`${id}: a few hidden frames don't lose or double a rep`, () => {
    const joint = exerciseById(id).parts.at(-1);
    const names = [`left${joint[0].toUpperCase()}${joint.slice(1)}`, `right${joint[0].toUpperCase()}${joint.slice(1)}`];
    assert.equal(play(id, { hidden: (now) => (now % 2000 < 200 ? names : []) }).tracker.reps, 5);
  });
}

test("a shallow squat counts but is marked for depth", () => {
  const { tracker } = play("squat", { depth: 0.72 });
  assert.equal(tracker.reps, 5);
  assert.equal(tracker.repIssues.range, 5);
});

test("form mistakes are named", () => {
  const mistakes = {
    torsoLean: ["squat", (t) => sideBody({ knee: 175 - 110 * t, lean: 70 * t })],
    elbowDrift: ["bicepCurl", (t) => sideBody({ elbow: 168 - 125 * t, upperArm: 60 * t })],
    uneven: ["lateralRaise", (t) => frontBody({ left: 8 + 95 * t, right: 8 + 60 * t })],
    bentArms: ["lateralRaise", (t) => frontBody({ left: 8 + 80 * t, right: 8 + 80 * t, elbowBend: 80 })],
  };
  for (const [issue, [id, pose]] of Object.entries(mistakes)) {
    assert.ok(play(id, { pose }).tracker.repIssues[issue] >= 4, issue);
  }
});

function neck(name, body, turn = TURN[name === "neckSide" ? "side" : "front"], tracker = new NeckTracker(name), options = {}) {
  let last;
  for (let now = 0; now < 2500; now += FRAME) last = tracker.next(toFrame(landmarks(body, { jitter: 0.001, ...options }), ASPECT), turn, now);
  return { last, tracker };
}

test("neck side: forward head alerts, upright and leaning back don't", () => {
  assert.equal(neck("neckSide", sideBody({ neck: 28 })).last.alert, true);
  assert.equal(neck("neckSide", sideBody({ neck: 5 })).last.alert, false);
  assert.equal(neck("neckSide", sideBody({ neck: -25 })).last.alert, false);
});

test("neck side: a full slump alerts even though head and back line up", () => {
  assert.equal(neck("neckSide", sideBody({ lean: 50, neck: 0 })).last.alert, true);
});

test("neck side: relaxing back in a chair doesn't alert", () => {
  assert.equal(neck("neckSide", sideBody({ lean: -20, neck: 8 })).last.alert, false);
});

test("neck side: still works with the hips hidden behind a desk", () => {
  const hidden = ["leftHip", "rightHip"];
  assert.equal(neck("neckSide", sideBody({ neck: 28 }), 80, undefined, { hidden }).last.alert, true);
});

test("neck front: head tilt alerts, a tilted phone doesn't", () => {
  assert.equal(neck("neckFront", frontBody({ tilt: 14 })).last.alert, true);
  assert.equal(neck("neckFront", frontBody({ roll: 10 })).last.alert, false);
});

test("neck: each check only runs in its own view", () => {
  assert.equal(neck("neckFront", frontBody({ tilt: 14 }), 80).last.state, "view");
  assert.equal(neck("neckSide", sideBody({ neck: 28 }), 5).last.state, "view");
});

test("neck: calibration makes your own posture the zero point", () => {
  const { last, tracker } = neck("neckSide", sideBody({ neck: 20 }));
  assert.equal(last.alert, true);
  tracker.calibrate(Array(10).fill(last.raw));
  assert.equal(neck("neckSide", sideBody({ neck: 20 }), 80, tracker).last.alert, false);
});

for (const { id, goal } of EXERCISES) {
  test(`${id}: each rep records its furthest angle and its speed`, () => {
    const { reps } = play(id, { ms: 3000 });
    assert.equal(reps.length, 5);
    for (const rep of reps) {
      assert.ok(goal.limit < goal.start ? rep.reach <= goal.limit : rep.reach >= goal.limit, `reach ${rep.reach}`);
      const { first, second, total } = rep.times;
      assert.ok(Math.abs(first + second - total) < 1);
      assert.ok(total > 1500 && total < 3000, `total ${total}`);
      assert.ok(first > 500 && second > 500, `first ${first} second ${second}`);
    }
  });
}

test("knee raises record which leg did the work", () => {
  const { reps } = play("kneeRaise", { reps: 4 });
  assert.deepEqual(reps.map((rep) => Object.keys(rep.sides).join()), ["right", "left", "right", "left"]);
});

test("arm raises record both arms", () => {
  const { reps } = play("lateralRaise", { pose: (t) => frontBody({ left: 8 + 95 * t, right: 8 + 80 * t }) });
  assert.ok(reps.every((rep) => rep.sides.left - rep.sides.right > 8));
});

test("normal pace isn't called rushed, a hurried pace is", () => {
  for (const exercise of EXERCISES) {
    const at = (ms) => analyse({ exercise, log: play(exercise.id, { ms }).reps }, 0).speed.rushed;
    assert.equal(at(2500), 0, `${exercise.id} normal`);
    assert.equal(at(1100), 5, `${exercise.id} hurried`);
  }
});
