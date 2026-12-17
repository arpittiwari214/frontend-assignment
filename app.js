// Renders the "All work" page from data/work-items.json.
// The screen is ordered around three questions:
//   1. What is late, and by how much?
//   2. What is blocked, and who owns it?
//   3. What is due today, and who is on it?

const STATUS_LABELS = {
  todo: "To do",
  in_progress: "In progress",
  client_review: "Client review",
  blocked: "Blocked",
  done: "Done",
};
const PRIORITY_RANK = { urgent: 0, high: 1, normal: 2, low: 3 };
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const DAY_MS = 86400000;

const BUCKETS = [
  { key: "late", label: "Late", hint: "Past their due date. Most overdue first." },
  { key: "blocked", label: "Blocked", hint: "Can't move until someone unblocks them." },
  { key: "today", label: "Due today", hint: "Has to go out before the end of the day." },
  { key: "week", label: "Next 7 days", hint: "Coming up this week." },
  { key: "later", label: "Later", hint: "More than a week away." },
  { key: "done", label: "Done", hint: "Finished. Kept for reference.", collapsed: true },
];

/* ---------- helpers ---------- */

const escapeHtml = (text) =>
  String(text).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const daysBetween = (fromIso, toIso) => Math.round((Date.parse(toIso) - Date.parse(fromIso)) / DAY_MS);

function formatDate(iso) {
  const d = new Date(iso + "T00:00:00Z");
  return `${WEEKDAYS[d.getUTCDay()]} ${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;
}

function relativeDue(item) {
  const n = item.daysLeft;
  if (item.status === "done") return "Done";
  if (n < 0) return `${-n} ${n === -1 ? "day" : "days"} late`;
  if (n === 0) return "Today";
  if (n === 1) return "Tomorrow";
  return `In ${n} days`;
}

const plural = (n, one, many = one + "s") => `${n} ${n === 1 ? one : many}`;

function bucketOf(item) {
  if (item.status === "done") return "done";
  if (item.daysLeft < 0) return "late";
  if (item.status === "blocked") return "blocked";
  if (item.daysLeft === 0) return "today";
  if (item.daysLeft <= 7) return "week";
  return "later";
}

const byUrgency = (a, b) =>
  a.daysLeft - b.daysLeft || PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] || a.id.localeCompare(b.id);

/* ---------- rendering ---------- */

function renderOwners(item, people) {
  return item.owners
    .map((initials) => {
      const p = people[initials];
      const label = p ? `${p.name}, ${p.role}` : initials;
      return `<span class="avatar" title="${escapeHtml(label)}" aria-label="${escapeHtml(label)}">${escapeHtml(initials)}</span>`;
    })
    .join("");
}

function renderPriority(priority) {
  // "normal" is the default for half the jobs, so it gets no badge. Only the
  // exceptions (urgent, high, low) are shown.
  if (priority === "normal") return `<span class="sr-only">Normal priority</span>`;
  return `<span class="priority ${priority}">${priority === "urgent" ? "Urgent" : priority === "high" ? "High" : "Low"}</span>`;
}

function renderRow(item, people) {
  return `
    <li class="row is-${item.bucket} status-${item.status}">
      <div class="row-main">
        <p class="row-title">${escapeHtml(item.title)}</p>
        <p class="row-meta">
          <span class="client">${escapeHtml(item.client)}</span>
          <span>${escapeHtml(item.brand)}</span>
          <span>${escapeHtml(item.type)}</span>
          <span class="id">${escapeHtml(item.id)}</span>
        </p>
      </div>
      <div class="row-status"><span class="status ${item.status}">${STATUS_LABELS[item.status]}</span></div>
      <div class="row-priority">${renderPriority(item.priority)}</div>
      <div class="row-owners">${renderOwners(item, people)}</div>
      <div class="row-due">
        <span class="due-rel">${relativeDue(item)}</span>
        <span class="due-abs">${formatDate(item.due)}</span>
      </div>
    </li>`;
}

function renderSummary(groups, people) {
  const late = groups.late;
  const blocked = groups.allBlocked;
  const today = groups.today;
  const worst = late[0];
  const initials = (list) => [...new Set(list.flatMap((i) => i.owners))];
  const names = (list) =>
    initials(list)
      .map((i) => people[i]?.name.split(" ")[0] ?? i)
      .join(", ");

  const tile = (key, label, count, detail, empty) => `
    <a class="tile tile-${key}${count ? "" : " is-zero"}" href="#bucket-${key}">
      <span class="tile-label">${label}</span>
      <span class="tile-count">${count}</span>
      <span class="tile-detail">${count ? detail : empty}</span>
    </a>`;

  const alsoLate = blocked.filter((i) => i.bucket === "late").length;

  return `
    ${tile("late", "Late", late.length,
      worst ? `Worst: ${escapeHtml(worst.id)}, ${plural(-worst.daysLeft, "day")} over` : "",
      "Nothing overdue")}
    ${tile("blocked", "Blocked", blocked.length,
      `Owners: ${escapeHtml(names(blocked))}${alsoLate ? ` · ${alsoLate} also late` : ""}`,
      "Nothing stuck")}
    ${tile("today", "Due today", today.length,
      `On it: ${escapeHtml(names(today))}`,
      "Nothing due today")}`;
}

function renderSection(bucket, rows, people) {
  if (!rows.length) return "";
  const body = `<ul class="rows">${rows.map((r) => renderRow(r, people)).join("")}</ul>`;
  const head = `
    <span class="bucket-icon" aria-hidden="true"></span>
    <span class="bucket-label">${bucket.label}</span>
    <span class="bucket-count">${rows.length}</span>
    <span class="bucket-hint">${bucket.hint}</span>`;

  if (bucket.collapsed) {
    return `
      <details class="bucket bucket-${bucket.key}" id="bucket-${bucket.key}">
        <summary class="bucket-head">${head}</summary>
        ${body}
      </details>`;
  }
  return `
    <section class="bucket bucket-${bucket.key}" id="bucket-${bucket.key}">
      <h2 class="bucket-head">${head}</h2>
      ${body}
    </section>`;
}

/* ---------- main ---------- */

async function main() {
  const [work, directory] = await Promise.all([
    fetch("data/work-items.json").then((r) => r.json()),
    fetch("data/people-and-clients.json").then((r) => r.json()),
  ]);
  const { today, items } = work;
  const people = Object.fromEntries(directory.people.map((p) => [p.initials, p]));

  const enriched = items.map((it) => {
    const item = { ...it, daysLeft: daysBetween(today, it.due) };
    item.bucket = bucketOf(item);
    return item;
  });

  const groups = Object.fromEntries(BUCKETS.map((b) => [b.key, enriched.filter((i) => i.bucket === b.key).sort(byUrgency)]));
  groups.allBlocked = enriched.filter((i) => i.status === "blocked").sort(byUrgency);

  const clients = directory.clients.map((c) => c.name);
  const open = enriched.filter((i) => i.status !== "done").length;
  document.getElementById("subtitle").textContent =
    `${formatDate(today)} · ${open} open jobs across ${clients.length} clients`;
  document.getElementById("client-links").innerHTML = clients
    .map((c) => `<a class="nav-link" href="#">${escapeHtml(c)}</a>`)
    .join("");

  document.getElementById("summary").innerHTML = renderSummary(groups, people);
  document.getElementById("sections").innerHTML = BUCKETS.map((b) => renderSection(b, groups[b.key], people)).join("");
}

main();
