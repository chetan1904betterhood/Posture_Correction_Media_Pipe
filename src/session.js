/** One timed posture session or one workout: elapsed time, reps, sets and how long each mistake lasted. */
export class Session {
  constructor({ mode, durationMs = null, reps = null, sets = null, exercise = null }, now) {
    Object.assign(this, { mode, durationMs, exercise, targetReps: reps, targetSets: sets });
    this.running = true;
    this.startedAt = now;
    this.savedMs = 0;
    this.reps = 0;
    this.goodReps = 0;
    this.repIssues = {};
    this.active = {};
    this.intervals = {};
  }

  elapsed(now) {
    const ms = this.savedMs + (this.running ? now - this.startedAt : 0);
    return this.durationMs == null ? ms : Math.min(ms, this.durationMs);
  }

  get setsDone() { return Math.floor(this.reps / this.targetReps); }
  get repsInSet() { return this.reps % this.targetReps; }

  isDone(now) {
    return this.mode === "posture" ? this.elapsed(now) >= this.durationMs : this.setsDone >= this.targetSets;
  }

  pause(now) {
    if (!this.running) return;
    this.setIssues([], now);
    this.savedMs = this.elapsed(now);
    this.running = false;
  }

  resume(now) {
    if (this.running) return;
    this.startedAt = now;
    this.running = true;
  }

  addRep({ good, problems }) {
    if (!this.running) return;
    this.reps += 1;
    if (good) this.goodReps += 1;
    for (const name of problems) this.repIssues[name] = (this.repIssues[name] ?? 0) + 1;
  }

  /** The mistakes happening right now. Call it on every frame. */
  setIssues(names, now) {
    if (!this.running) return;
    const at = this.elapsed(now);
    for (const [name, start] of Object.entries(this.active)) {
      if (names.includes(name)) continue;
      (this.intervals[name] ??= []).push({ start, end: at });
      delete this.active[name];
    }
    for (const name of names) this.active[name] ??= at;
  }

  report() {
    const issues = Object.entries(this.intervals)
      .map(([name, list]) => {
        const lengths = list.map(({ start, end }) => end - start);
        return { name, ms: lengths.reduce((a, b) => a + b, 0), longest: Math.max(...lengths) };
      })
      .filter(({ ms }) => ms > 0)
      .sort((a, b) => b.ms - a.ms);
    const badMs = mergedLength(Object.values(this.intervals).flat());
    return { elapsedMs: this.savedMs, badMs, issues };
  }
}

/** Total time covered, counting overlapping mistakes once. */
function mergedLength(intervals) {
  let total = 0;
  let reached = 0;
  for (const { start, end } of [...intervals].sort((a, b) => a.start - b.start)) {
    total += Math.max(0, end - Math.max(start, reached));
    reached = Math.max(reached, end);
  }
  return total;
}

export function formatClock(ms) {
  const total = Math.floor(Math.max(0, ms) / 1000);
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

export const formatLength = (ms) => (ms < 60000 ? `${(Math.max(0, ms) / 1000).toFixed(1)} s` : `${formatClock(ms)} min`);
