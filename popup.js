const jobForm = document.querySelector("#job-form");
const formStatus = document.querySelector("#form-status");
const board = document.querySelector("#board");
const searchInput = document.querySelector("#search");
const editDialog = document.querySelector("#edit-dialog");
let draggedJobId = null;

const stages = ["Saved", "Applied", "Interview", "Result"];

// Read structured job data and visible text from the current tab when possible.
function extractJobDetails() {
  function findPosting(value) {
    if (!value || typeof value !== "object") return null;
    if (Array.isArray(value)) {
      for (const item of value) {
        const found = findPosting(item);
        if (found) return found;
      }
      return null;
    }
    const types = Array.isArray(value["@type"]) ? value["@type"] : [value["@type"]];
    if (types.includes("JobPosting")) return value;
    for (const child of Object.values(value)) {
      const found = findPosting(child);
      if (found) return found;
    }
    return null;
  }

  let posting = null;
  for (const script of document.querySelectorAll('script[type="application/ld+json"]')) {
    try {
      posting = findPosting(JSON.parse(script.textContent));
      if (posting) break;
    } catch {}
  }

  const meta = (selector) => document.querySelector(selector)?.content?.trim() || "";
  const heading = document.querySelector("h1")?.innerText?.trim() || "";
  const role = posting?.title || meta('meta[property="og:title"]') || heading || document.title || "";
  const hiringOrg = posting?.hiringOrganization;
  const companyFromSchema = typeof hiringOrg === "string" ? hiringOrg : hiringOrg?.name;
  const company = companyFromSchema || meta('meta[property="og:site_name"]') || location.hostname.replace(/^www\./, "");

  let deadline = "";
  const structuredDate = posting?.validThrough;
  if (structuredDate && /^\d{4}-\d{2}-\d{2}/.test(structuredDate)) {
    deadline = structuredDate.slice(0, 10);
  } else {
    const pageText = (document.body?.innerText || "").slice(0, 150000);
    const match = pageText.match(/(?:application deadline|apply by|apply before|applications close|closing date|deadline)\s*(?:is|:|-)?\s*([A-Za-z]{3,9}\s+\d{1,2},?\s+\d{4}|\d{1,2}\s+[A-Za-z]{3,9}\s+\d{4}|\d{1,2}[/.\-]\d{1,2}[/.\-]\d{2,4})/i);
    if (match) {
      const parsed = new Date(match[1]);
      if (!Number.isNaN(parsed.getTime())) {
        deadline = `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(2, "0")}-${String(parsed.getDate()).padStart(2, "0")}`;
      }
    }
  }

  return { role, company, url: location.href, deadline };
}

async function scanCurrentPage() {
  const message = document.querySelector("#capture-message");
  const scanButton = document.querySelector("#scan-button");
  scanButton.disabled = true;
  for (const fieldId of ["role", "company", "url", "deadline"]) {
    document.querySelector(`#${fieldId}`).value = "";
  }
  message.textContent = "Looking for the role, company, and deadline…";
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) throw new Error("No active page was found.");
    const results = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: extractJobDetails });
    const details = results[0]?.result;
    if (!details) throw new Error("This page could not be read.");
    document.querySelector("#role").value = details.role;
    document.querySelector("#company").value = details.company;
    document.querySelector("#url").value = details.url;
    document.querySelector("#deadline").value = details.deadline;
    const scannedHost = new URL(details.url).hostname;
    message.textContent = `Scanned ${scannedHost}. Check the details, then save.`;
  } catch {
    message.textContent = "Could not read this page. Fill the fields manually, then save.";
  } finally {
    scanButton.disabled = false;
  }
}

async function getJobs() {
  const stored = await chrome.storage.local.get({ jobs: [] });
  return Array.isArray(stored.jobs) ? stored.jobs : [];
}

function safeText(value) {
  return String(value || "");
}

function createElement(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function makeStageSelect(job) {
  const select = document.createElement("select");
  select.setAttribute("aria-label", `Move ${job.role} to another stage`);
  for (const stage of stages) {
    const option = document.createElement("option");
    option.value = stage;
    option.textContent = stage;
    option.selected = job.status === stage;
    select.append(option);
  }
  select.addEventListener("change", () => updateJob(job.id, { status: select.value }));
  return select;
}

function formatDeadline(dateValue) {
  if (!dateValue) return "No deadline set";
  const date = new Date(`${dateValue}T12:00:00`);
  if (Number.isNaN(date.getTime())) return `Deadline: ${dateValue}`;
  return `Deadline: ${date.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}`;
}

function matchesSearch(job, query) {
  if (!query) return true;
  const searchable = [job.role, job.company, job.url, job.deadline, job.notes, job.status].join(" ").toLowerCase();
  return searchable.includes(query.toLowerCase());
}

async function renderBoard() {
  const jobs = await getJobs();
  const query = searchInput.value.trim();
  document.querySelector("#total-count").textContent = `${jobs.length} ${jobs.length === 1 ? "job" : "jobs"}`;

  for (const column of board.querySelectorAll(".column")) {
    const stage = column.dataset.status;
    const cards = column.querySelector(".cards");
    const stageJobs = jobs.filter((job) => job.status === stage && matchesSearch(job, query));
    column.querySelector(".column-count").textContent = String(stageJobs.length);
    cards.replaceChildren();

    if (stageJobs.length === 0) {
      cards.append(createElement("p", "empty-column", query ? "No matches" : "Drop a job here"));
      continue;
    }

    for (const job of stageJobs) {
      const card = createElement("article", "job-card");
      card.draggable = true;
      card.dataset.jobId = job.id;
      card.addEventListener("dragstart", () => { draggedJobId = job.id; });

      card.append(createElement("h3", "job-title", safeText(job.role) || "Untitled role"));
      card.append(createElement("p", "job-company", safeText(job.company) || "Company not set"));
      const deadline = createElement("p", "job-deadline", formatDeadline(job.deadline));
      if (job.deadline && new Date(`${job.deadline}T23:59:59`).getTime() < Date.now()) deadline.classList.add("soon");
      card.append(deadline);

      if (job.url) {
        const link = createElement("a", "job-link", "Open job listing ↗");
        link.href = job.url;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        card.append(link);
      }
      if (job.notes) card.append(createElement("p", "job-link", `Note: ${job.notes}`));

      const footer = createElement("div", "card-footer");
      footer.append(makeStageSelect(job));
      const editButton = createElement("button", "edit-button", "Edit");
      editButton.type = "button";
      editButton.addEventListener("click", () => openEditDialog(job));
      footer.append(editButton);
      card.append(footer);
      cards.append(card);
    }
  }
}

async function updateJob(jobId, changes) {
  const jobs = await getJobs();
  const index = jobs.findIndex((job) => job.id === jobId);
  if (index < 0) return;
  const deadlineChanged = Object.hasOwn(changes, "deadline") && changes.deadline !== jobs[index].deadline;
  jobs[index] = { ...jobs[index], ...changes, ...(deadlineChanged ? { reminderSent: false } : {}) };
  await chrome.storage.local.set({ jobs });
  renderBoard();
}

function openEditDialog(job) {
  document.querySelector("#edit-id").value = job.id;
  document.querySelector("#edit-role").value = safeText(job.role);
  document.querySelector("#edit-company").value = safeText(job.company);
  document.querySelector("#edit-url").value = safeText(job.url);
  document.querySelector("#edit-deadline").value = safeText(job.deadline);
  document.querySelector("#edit-status").value = job.status;
  document.querySelector("#edit-notes").value = safeText(job.notes);
  editDialog.showModal();
}

jobForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const job = {
    id: crypto.randomUUID(),
    role: document.querySelector("#role").value.trim(),
    company: document.querySelector("#company").value.trim(),
    url: document.querySelector("#url").value.trim(),
    deadline: document.querySelector("#deadline").value,
    notes: document.querySelector("#notes").value.trim(),
    status: "Saved",
    createdAt: new Date().toISOString(),
    reminderSent: false,
  };
  const jobs = await getJobs();
  jobs.unshift(job);
  await chrome.storage.local.set({ jobs });
  jobForm.reset();
  formStatus.textContent = "Job added to Saved.";
  setTimeout(() => { formStatus.textContent = ""; }, 2200);
  renderBoard();
});

document.querySelector("#edit-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const id = document.querySelector("#edit-id").value;
  await updateJob(id, {
    role: document.querySelector("#edit-role").value.trim(),
    company: document.querySelector("#edit-company").value.trim(),
    url: document.querySelector("#edit-url").value.trim(),
    deadline: document.querySelector("#edit-deadline").value,
    status: document.querySelector("#edit-status").value,
    notes: document.querySelector("#edit-notes").value.trim(),
  });
  editDialog.close();
});

document.querySelector("#close-dialog").addEventListener("click", () => editDialog.close());
document.querySelector("#delete-job").addEventListener("click", async () => {
  const id = document.querySelector("#edit-id").value;
  const jobs = await getJobs();
  await chrome.storage.local.set({ jobs: jobs.filter((job) => job.id !== id) });
  editDialog.close();
  renderBoard();
});

for (const column of board.querySelectorAll(".column")) {
  column.addEventListener("dragover", (event) => {
    event.preventDefault();
    column.classList.add("drag-over");
  });
  column.addEventListener("dragleave", () => column.classList.remove("drag-over"));
  column.addEventListener("drop", async (event) => {
    event.preventDefault();
    column.classList.remove("drag-over");
    if (draggedJobId) await updateJob(draggedJobId, { status: column.dataset.status });
    draggedJobId = null;
  });
}

searchInput.addEventListener("input", renderBoard);
document.querySelector("#scan-button").addEventListener("click", scanCurrentPage);

document.querySelector("#export-csv").addEventListener("click", async () => {
  const jobs = await getJobs();
  const columns = ["role", "company", "url", "deadline", "status", "notes", "createdAt"];
  const escapeCell = (value) => `"${safeText(value).replace(/"/g, '""')}"`;
  const lines = [columns.join(","), ...jobs.map((job) => columns.map((column) => escapeCell(job[column])).join(","))];
  const blobUrl = URL.createObjectURL(new Blob(["\uFEFF", lines.join("\r\n")], { type: "text/csv;charset=utf-8" }));
  await chrome.downloads.download({ url: blobUrl, filename: "job-clipper-applications.csv", saveAs: true });
  setTimeout(() => URL.revokeObjectURL(blobUrl), 30_000);
});

document.querySelector("#test-reminder").addEventListener("click", () => {
  chrome.runtime.sendMessage({ type: "test-reminder" }, (response) => {
    formStatus.textContent = response?.ok ? "Test reminder sent—check your notifications." : "Could not send a reminder.";
    setTimeout(() => { formStatus.textContent = ""; }, 3000);
  });
});

renderBoard();
scanCurrentPage();
