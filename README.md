# JOB-CLIPPER
Job Clipper is a Chrome extension for saving job listings and tracking applications in a small local board
LIVE DEMO:
https://07aditi15awasthi-stack.github.io/JOB-CLIPPER/

## Load it in Chrome

1. Open `chrome://extensions`.
2. Turn on **Developer mode**.
3. Choose **Load unpacked** and select this `Job Clipper` folder (the one containing `manifest.json`).
4. Open a job listing, click the extension, check the prefilled details, and choose **Add to board**.

## Features

- Reads common job details and structured `JobPosting` data from the current page. Fields remain editable, and you can enter details yourself.
- Tracks jobs in Saved, Applied, Interview, and Result stages. Drag cards or use their status menu.
- Saves the board in Chrome local storage so it remains after a browser restart.
- Schedules a notification for one day before a deadline. If a job is saved less than a day before its deadline, it reminds you in about one minute. Use **Test reminder** to check notifications immediately. Chrome must be running for the reminder to appear.
- Searches the board and exports the applications as a UTF-8 CSV file.

The extension only reads the page after you open its popup, and it stores application details in the local browser profile
