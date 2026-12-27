const ALARM_PREFIX = "job-deadline-";
const ONE_DAY_MS = 24 * 60 * 60 * 1000;

function deadlineAtLocalEndOfDay(dateText) {
  const parts = /^([0-9]{4})-([0-9]{2})-([0-9]{2})$/.exec(dateText || "");
  if (!parts) return null;
  return new Date(Number(parts[1]), Number(parts[2]) - 1, Number(parts[3]), 23, 59, 0, 0).getTime();
}

async function syncDeadlineAlarms(jobs) {
  const alarms = await chrome.alarms.getAll();
  await Promise.all(alarms
    .filter((alarm) => alarm.name.startsWith(ALARM_PREFIX))
    .map((alarm) => chrome.alarms.clear(alarm.name)));

  const now = Date.now();
  for (const job of jobs) {
    if (!job.deadline || job.status === "Result" || job.reminderSent) continue;
    const deadlineAt = deadlineAtLocalEndOfDay(job.deadline);
    if (!deadlineAt || deadlineAt <= now) continue;

    // Remind one day before; if the job was added later than that, remind in one minute.
    const reminderAt = Math.max(now + 60_000, deadlineAt - ONE_DAY_MS);
    chrome.alarms.create(`${ALARM_PREFIX}${job.id}`, { when: reminderAt });
  }
}

async function loadAndSyncAlarms() {
  const stored = await chrome.storage.local.get({ jobs: [] });
  await syncDeadlineAlarms(stored.jobs);
}

chrome.runtime.onInstalled.addListener(loadAndSyncAlarms);
chrome.runtime.onStartup.addListener(loadAndSyncAlarms);

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === "local" && changes.jobs) {
    syncDeadlineAlarms(changes.jobs.newValue || []);
  }
});

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (!alarm.name.startsWith(ALARM_PREFIX)) return;
  const jobId = alarm.name.slice(ALARM_PREFIX.length);
  const stored = await chrome.storage.local.get({ jobs: [] });
  const jobs = stored.jobs;
  const job = jobs.find((item) => item.id === jobId);
  if (!job || job.status === "Result" || job.reminderSent) return;

  chrome.notifications.create(`deadline-${job.id}`, {
    type: "basic",
    iconUrl: chrome.runtime.getURL("icon.png"),
    title: "Job application deadline",
    message: `${job.role} at ${job.company || "this company"} is due soon.`,
    priority: 1,
  });
  job.reminderSent = true;
  await chrome.storage.local.set({ jobs });
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type !== "test-reminder") return;
  chrome.notifications.create(`test-reminder-${Date.now()}`, {
    type: "basic",
    iconUrl: chrome.runtime.getURL("icon.png"),
    title: "Job Clipper test reminder",
    message: "Notifications are working. Your deadline reminders can appear here.",
    priority: 1,
  }, () => sendResponse({ ok: !chrome.runtime.lastError }));
  return true;
});
