import test from "node:test";
import assert from "node:assert/strict";
import { analyse, percentOfGoal } from "../src/analysis.js";
import { exerciseById } from "../src/pose/exercises.js";
import { clearWorkouts, pastWorkouts, saveWorkout } from "../src/history.js";

const rep = (over = {}) => ({
  good: !over.problems?.length, problems: [], reach: 15, sides: {}, times: { first: 1500, second: 1500, total: 3000 }, ...over,
});
const run = (id, log) => analyse({ exercise: exerciseById(id), log, targetSets: 1, setsDone: 1 }, 30000);
const fast = { first: 1500, second: 400, total: 1900 };

test("percent of the goal works in both directions", () => {
  assert.equal(percentOfGoal(exerciseById("squat").goal, 20), 100);
  assert.equal(percentOfGoal(exerciseById("squat").goal, 55), 50);
  assert.equal(percentOfGoal(exerciseById("lateralRaise").goal, 72), 100);
});

test("the most common mistake is the priority", () => {
  const { priority, score } = run("squat", [rep(), rep({ problems: ["range"] }), rep({ problems: ["range"] }), rep({ problems: ["torsoLean"] })]);
  assert.equal(priority.title, "Not the full range");
  assert.equal(priority.why, "Seen in 2 of 4 reps.");
  assert.equal(score, 25);
});

test("with no mistakes: speed first, then more reps", () => {
  assert.equal(run("squat", [rep({ times: fast }), rep({ times: fast })]).priority.title, "Slow down");
  assert.equal(run("squat", [rep(), rep()]).priority.title, "Ready for a bit more");
});

test("tiredness needs worse form, not just slower reps", () => {
  const bad = rep({ problems: ["range"], reach: 45 });
  const slow = rep({ times: { first: 2500, second: 2500, total: 5000 } });
  assert.equal(run("squat", [rep(), rep(), rep(), bad, bad, bad]).tired.found, true);
  assert.equal(run("squat", [rep(), rep(), rep(), slow, slow, slow]).tired.found, false);
  assert.match(run("squat", [rep()]).tired.text, /at least 6/);
});

test("left and right: names the side that falls short, whichever way the goal runs", () => {
  const raise = rep({ reach: 74, sides: { left: 88, right: 74 } });
  assert.equal(run("lateralRaise", [raise, raise]).balance.weaker, "right");
  const curls = [rep({ sides: { left: 65 } }), rep({ sides: { left: 65 } }), rep({ sides: { right: 40 } }), rep({ sides: { right: 40 } })];
  assert.equal(run("bicepCurl", curls).balance.weaker, "left");
  assert.match(run("bicepCurl", curls.slice(0, 2)).balance.text, /Only your left arm/);
});

test("no reps gives no advice", () => assert.equal(run("squat", []).priority, null));

test("history is kept per exercise, survives bad data, and can be cleared", () => {
  const data = {};
  const storage = { getItem: (k) => data[k] ?? null, setItem: (k, v) => { data[k] = v; } };
  saveWorkout(run("squat", [rep()]), 1, storage);
  saveWorkout(run("squat", [rep(), rep()]), 2, storage);
  saveWorkout(run("kneeRaise", [rep()]), 3, storage);
  assert.deepEqual(pastWorkouts("squat", storage).map((w) => w.reps), [2, 1]);
  clearWorkouts("squat", storage);
  assert.deepEqual([pastWorkouts("squat", storage).length, pastWorkouts("kneeRaise", storage).length], [0, 1]);
  data["posture-check.workouts"] = "{broken";
  assert.deepEqual(pastWorkouts("squat", storage), []);
  const full = { getItem: () => null, setItem: () => { throw Error("full"); } };
  assert.equal(saveWorkout(run("squat", [rep()]), 1, full), false);
});
