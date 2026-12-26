// All movement goes through Motion (https://motion.dev), and all of it respects "reduce motion".
import { animate, stagger } from "motion";

export const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
const spring = { type: "spring", stiffness: 420, damping: 32 };

export function move(target, keyframes, options = spring) {
  return animate(target, keyframes, calm.matches ? { duration: 0 } : options);
}

/** Shows a hidden element with a small rise. */
export function reveal(element, { y = 14 } = {}) {
  if (!element.hidden) return;
  element.hidden = false;
  move(element, { opacity: [0, 1], y: [y, 0] });
}

export function revealAll(elements) {
  if (!elements.length) return;
  move(elements, { opacity: [0, 1], y: [12, 0] }, { ...spring, delay: stagger(0.05) });
}

export const pop = (element, scale = 1.25) =>
  move(element, { scale: [scale, 1] }, { type: "spring", stiffness: 500, damping: 14 });

/** Text swap that slides in, only when the words change. */
export function say(element, text) {
  if (element.dataset.text === text) return;
  element.dataset.text = text;
  element.textContent = text;
  move(element, { opacity: [0, 1], y: [8, 0] });
}

/** Counts a number up, for the report. */
export function countUp(element, to, format = String) {
  if (calm.matches) element.textContent = format(to);
  else animate(0, to, { duration: 0.8, ease: "easeOut", onUpdate: (v) => { element.textContent = format(Math.round(v)); } });
}
