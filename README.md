# Posture Check

Checks your neck posture and counts exercise reps with your camera, using MediaPipe Pose. The video never leaves your device.

## Run it

Needs Node.js 22 or newer.

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # rep counting, form checks, neck angles and session timing
npm run build    # output in dist/
```

Browsers only allow the camera on `localhost` or HTTPS, so use a deployed address to test on a phone.

## Exercises

Keep the phone upright with the lens level, not tilted up or down. 0° means the camera is straight in front of you, and 90° means it's directly to your side.

| Exercise | Camera angle | Camera height | Distance | In the picture | Form checks |
|---|---|---|---|---|---|
| Bodyweight squat | 90°, side | Hip | 2.5–3 m | Head to feet | Depth, torso lean |
| Bicep curl | 90°, side | Chest | 1.5–2 m | Head to hips | Range, elbow drift, body swing |
| Side arm raise | 0°, front | Chest | 2–2.5 m | Head to hips, arms wide | Range, too high, uneven, bent elbows |
| Overhead press | 0°, front | Chest | 2–2.5 m | Hips to raised hands | Range, uneven, side lean |
| Standing knee raise | 0°, front | Hip | 2.5–3 m | Head to feet | Knee height, side lean |

## Neck checks

- **From the side (90°):** head too far forward. Alerts above 15°.
- **From the front (0°):** head tilted to one side. Alerts above 6°, measured against your shoulders.

Put the camera at eye level. An alert needs a full second of poor posture. **Calibrate** measures from your own good posture instead of the defaults.

## Workout analysis

A pop-up opens after each workout, and **See last analysis** opens it again. It shows:

- the one thing to work on next, and other corrections
- how far each rep went, its speed and what to fix
- left and right compared, where the camera can see both
- whether form dropped as you tired (needs 6 reps)
- progress against earlier workouts, stored only in this browser

The advice comes from fixed rules in `src/analysis.js`.

## How detection works

- Uses the full MediaPipe pose model, and switches to the lite one if the device is too slow.
- Corrects angles for the shape of the video, and ignores points MediaPipe guesses outside the picture.
- Only measures when you're turned the right way for that check.
- Smooths the numbers. A rep needs a clear start, movement and return, so shaking or a few hidden frames don't change the count.

Thresholds are in `src/pose/exercises.js` and `src/pose/neckTracker.js`. To add an exercise, add an entry to `EXERCISES` and a figure in `src/ui/figure.js`.

Camera estimates are approximate. They're a guide, not medical advice or professional coaching.

## Deploy

Any static host works. Build command: `npm run build`. Output folder: `dist`.
