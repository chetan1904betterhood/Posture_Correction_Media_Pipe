import test from "node:test";
import assert from "node:assert/strict";
import { Session, formatClock } from "../src/session.js";

test("pausing stops the clock and finishing needs the full time", () => {
  const s = new Session({ mode: "posture", durationMs: 10000 }, 0);
  s.pause(4000);
  s.resume(9000);
  assert.equal(s.elapsed(10000), 5000);
  assert.equal(s.isDone(14999), false);
  assert.equal(s.isDone(15000), true);
});

test("overlapping mistakes are counted once in the total", () => {
  const s = new Session({ mode: "posture", durationMs: 60000 }, 0);
  s.setIssues(["a"], 1000);
  s.setIssues(["a", "b"], 2000);
  s.setIssues(["b"], 3000);
  s.pause(5000);
  const { badMs, issues } = s.report();
  assert.equal(badMs, 4000);
  assert.deepEqual(issues.map((i) => [i.name, i.ms]), [["b", 3000], ["a", 2000]]);
});

test("sets fill up from reps", () => {
  const s = new Session({ mode: "exercise", reps: 2, sets: 2 }, 0);
  for (let i = 0; i < 3; i += 1) s.addRep({ good: i > 0, problems: i ? [] : ["range"] });
  assert.deepEqual([s.setsDone, s.repsInSet, s.goodReps, s.isDone(0)], [1, 1, 2, false]);
  s.addRep({ good: true, problems: [] });
  assert.equal(s.isDone(0), true);
});

test("the clock shows minutes past an hour", () => assert.equal(formatClock(75 * 60000 + 5000), "75:05"));
