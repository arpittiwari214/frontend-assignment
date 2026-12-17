// Renders the "All work" page from data/work-items.json.
// Step 2: derive lateness and split the flat list into urgency buckets.

const STATUS_LABELS = {
  todo: "To do",
  in_progress: "In progress",
  client_review: "Client review",
  blocked: "Blocked",
  done: "Done",
};
const PRIORITY_RANK = { urgent: 0, high: 1, normal: 2, low: 3 };
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAY_MS = 86400000;

const BUCKETS = [
  { key: "late", label: "Late" },
  { key: "blocked", label: "Blocked" },
  { key: "today", label: "Due today" },
  { key: "week", label: "Next 7 days" },
  { key: "later", label: "Later" },
  { key: "done", label: "Done" },
];

function formatDue(iso) {
  const [, month, day] = iso.split("-").map(Number);
  return `${MONTHS[month - 1]} ${day}`;
}
function daysBetween(fromIso, toIso) {
  return Math.round((Date.parse(toIso) - Date.parse(fromIso)) / DAY_MS);
}
function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

function bucketOf(item) {
  if (item.status === "done") return "done";
  if (item.daysLeft < 0) return "late";
  if (item.status === "blocked") return "blocked";
  if (item.daysLeft === 0) return "today";
  if (item.daysLeft <= 7) return "week";
  return "later";
}

function renderRow(item) {
  const done = item.status === "done";
  return `
    <tr class="${done ? "is-done" : ""}">
      <td class="id">${escapeHtml(item.id)}</td>
      <td class="title">${escapeHtml(item.title)}</td>
      <td class="client">${escapeHtml(item.client)}</td>
      <td class="brand-cell">${escapeHtml(item.brand)}</td>
      <td class="type">${escapeHtml(item.type)}</td>
      <td><span class="status ${item.status === "todo" ? "todo" : done ? "done" : ""}">${STATUS_LABELS[item.status]}</span></td>
      <td><span class="priority ${item.priority}">${escapeHtml(item.priority)}</span></td>
      <td class="owners">${item.owners.map(escapeHtml).join(" · ")}</td>
      <td class="due ${item.bucket === "late" ? "is-overdue" : ""}">${formatDue(item.due)}</td>
    </tr>`;
}

async function main() {
  const res = await fetch("data/work-items.json");
  const { today, items } = await res.json();

  const enriched = items.map((it) => {
    const daysLeft = daysBetween(today, it.due);
    const item = { ...it, daysLeft };
    item.bucket = bucketOf(item);
    return item;
  });

  const clients = [...new Set(items.map((i) => i.client))];
  document.getElementById("subtitle").textContent = `${items.length} items across ${clients.length} clients`;
  document.getElementById("client-links").innerHTML = clients
    .map((c) => `<a class="nav-link" href="#">${escapeHtml(c)}</a>`)
    .join("");

  document.getElementById("sections").innerHTML = BUCKETS.map(({ key, label }) => {
    const rows = enriched
      .filter((i) => i.bucket === key)
      .sort((a, b) => a.daysLeft - b.daysLeft || PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority]);
    if (!rows.length) return "";
    return `
      <section class="bucket">
        <h2>${label} <span class="count">${rows.length}</span></h2>
        <table class="work-table"><tbody>${rows.map(renderRow).join("")}</tbody></table>
      </section>`;
  }).join("");
}

main();
