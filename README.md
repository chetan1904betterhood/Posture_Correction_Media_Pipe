# Posture Check

A phone-friendly posture tracking web app using MediaPipe Pose and the browser camera.

## Run locally on Windows

1. Install Node.js 20 or newer.
2. Open this folder in VS Code.
3. Open the terminal and run:

   ```powershell
   npm install
   npm run dev
   ```

4. Open `http://localhost:5173` in Chrome or Edge.

Camera access is allowed on `localhost`. Camera access from a phone to a computer is best done with HTTPS after deployment.

## Use on a phone

1. Sit side-on to the camera for the **Neck — Side** forward-head check.
2. Face the camera for the **Neck — Front** head-tilt check.
3. Tap **Start camera** and allow camera permission.
4. Select one or both neck checks.
5. For best thresholds, sit in your good posture and tap **Calibrate**.
6. Bad posture must remain above the threshold for 1 second before an alert appears.
7. Use **Switch camera** while the camera is open to choose the front or back camera on a phone.
8. Enter the session duration in hours, minutes, and seconds, then tap **Start timer**. The countdown automatically opens the report when it ends; you can pause it or finish early. The report summarizes time with errors and duration per incorrect posture, including the longest continuous interval.

## Check a squat

1. Select **Exercises** and choose **Bodyweight squat**.
2. Position the camera at hip height, side-on, with your full body in frame.
3. Enter your reps per set and number of sets, then start a workout. Stand tall to begin; the app tracks knee bend, squat depth, torso lean, and completed reps.
4. Sets advance automatically when the rep target is reached, and the report opens after the final set. You can pause or finish early to review progress, time with form issues, and the total and longest duration for each detected issue.
5. Use the on-screen feedback as a form guide. Camera-based estimates are approximate and are not a substitute for professional coaching.

## Deploy on Netlify

1. Push this project to GitHub.
2. Sign in at <https://app.netlify.com>.
3. Choose **Add new project** → **Import an existing project** → GitHub.
4. Select this repository.
5. Set:
   - Build command: `npm run build`
   - Publish directory: `dist`
6. Deploy the site.
7. Open the generated HTTPS address on your phone.
8. Allow camera access when prompted.

Netlify provides HTTPS, which is required for browser camera access on a phone.
