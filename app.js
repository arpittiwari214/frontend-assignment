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
const BUCKET_RANK = Object.fromEntries(BUCKETS.map((b, i) => [b.key, i]));

const FILTER_KEYS = ["q", "client", "owner", "type", "priority", "status"];

// How many rows a section shows before "Show all". Keeps the overloaded
// state scannable: the worst rows are always the visible ones.
const ROW_LIMIT = { urgency: 8, group: 5 };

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
const byBucketThenUrgency = (a, b) => BUCKET_RANK[a.bucket] - BUCKET_RANK[b.bucket] || byUrgency(a, b);

/* ---------- state ---------- */

const app = {
  today: "",
  items: [],
  people: {},
  clients: [],
  filters: { q: "", client: "", owner: "", type: "", priority: "", status: "" },
  group: "urgency",
  dataState: "normal",
  expanded: new Set(), // section ids the user opened fully
};

/* ---------- data states ---------- */

// 5x the data: four extra copies of every job with new IDs and due dates
// nudged by a few days, so the copies spread across the buckets.
function makeOverloaded(items) {
  const shifts = [0, 2, -1, 5, 9];
  const out = [];
  shifts.forEach((shift, copy) => {
    for (const it of items) {
      const n = Number(it.id.split("-")[1]) + copy * 50;
      const due = new Date(Date.parse(it.due) + shift * DAY_MS).toISOString().slice(0, 10);
      const title = copy ? `${it.title} · batch ${copy + 1}` : it.title;
      out.push({ ...it, id: `WRD-${n}`, title, due, owners: [...it.owners] });
    }
  });
  return out;
}

// Several open jobs share a title with another open job for the same client.
// Most are repeat work weeks apart, but when the due dates are within 2 days
// it's likely the same job logged twice (e.g. WRD-123 / WRD-124, different
// owners, both late). Only those get flagged, so the flag stays rare.
const TWIN_WINDOW_DAYS = 2;
function markTwins(items) {
  const byKey = new Map();
  for (const i of items) {
    i.twins = [];
    if (i.status === "done") continue;
    const key = `${i.client}|${i.title.toLowerCase()}`;
    if (!byKey.has(key)) byKey.set(key, []);
    byKey.get(key).push(i);
  }
  for (const group of byKey.values()) {
    for (const a of group) {
      a.twins = group
        .filter((b) => b !== a && Math.abs(a.daysLeft - b.daysLeft) <= TWIN_WINDOW_DAYS)
        .map((b) => b.id);
    }
  }
}

function pickDataState(items) {
  const state = new URLSearchParams(location.search).get("data");
  app.dataState = ["empty", "overloaded"].includes(state) ? state : "normal";
  if (app.dataState === "empty") return [];
  if (app.dataState === "overloaded") return makeOverloaded(items);
  return items;
}

function readUrl() {
  const params = new URLSearchParams(location.search);
  for (const key of FILTER_KEYS) app.filters[key] = params.get(key) ?? "";
  const group = params.get("group");
  app.group = ["client", "owner"].includes(group) ? group : "urgency";
}

function writeUrl() {
  const params = new URLSearchParams(location.search);
  for (const key of FILTER_KEYS) {
    if (app.filters[key]) params.set(key, app.filters[key]);
    else params.delete(key);
  }
  if (app.group !== "urgency") params.set("group", app.group);
  else params.delete("group");
  const qs = params.toString();
  history.replaceState(null, "", qs ? `?${qs}` : location.pathname);
}

function applyFilters(items) {
  const { q, client, owner, type, priority, status } = app.filters;
  const needle = q.trim().toLowerCase();
  return items.filter(
    (i) =>
      (!client || i.client === client) &&
      (!owner || i.owners.includes(owner)) &&
      (!type || i.type === type) &&
      (!priority || i.priority === priority) &&
      (!status || i.status === status) &&
      (!needle || i.searchText.includes(needle))
  );
}

const activeFilterCount = () => FILTER_KEYS.filter((k) => app.filters[k]).length;

/* ---------- rendering ---------- */

function renderOwners(item) {
  return item.owners
    .map((initials) => {
      const p = app.people[initials];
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

function renderRow(item) {
  return `
    <li class="row is-${item.bucket} status-${item.status}">
      <div class="row-main">
        <p class="row-title">${escapeHtml(item.title)}</p>
        <p class="row-meta">
          <span class="client">${escapeHtml(item.client)}</span>
          <span>${escapeHtml(item.brand)}</span>
          <span>${escapeHtml(item.type)}</span>
          <span class="id">${escapeHtml(item.id)}</span>
          ${item.twins.length ? `<span class="twin" title="Same title, client and roughly the same due date as ${escapeHtml(item.twins.join(", "))}. Check it isn't logged twice.">⧉ Possible duplicate of ${escapeHtml(item.twins.join(", "))}</span>` : ""}
        </p>
      </div>
      <div class="row-status"><span class="status ${item.status}">${STATUS_LABELS[item.status]}</span></div>
      <div class="row-priority">${renderPriority(item.priority)}</div>
      <div class="row-owners">${renderOwners(item)}</div>
      <div class="row-due">
        <span class="due-rel">${relativeDue(item)}</span>
        <span class="due-abs">${formatDate(item.due)}</span>
      </div>
    </li>`;
}

function firstNames(list) {
  return [...new Set(list.flatMap((i) => i.owners))].map((i) => app.people[i]?.name.split(" ")[0] ?? i).join(", ");
}

// When there's a lot of late work, say where most of it is.
function hotspot(late) {
  if (late.length <= 10) return "";
  const counts = {};
  for (const i of late) counts[i.client] = (counts[i.client] || 0) + 1;
  const [client, n] = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
  return ` · most at ${escapeHtml(client)} (${n})`;
}

function renderSummary(items) {
  const late = items.filter((i) => i.bucket === "late").sort(byUrgency);
  const blocked = items.filter((i) => i.status === "blocked");
  const today = items.filter((i) => i.bucket === "today");
  const worst = late[0];
  const alsoLate = blocked.filter((i) => i.bucket === "late").length;

  const tile = (key, label, count, detail, empty) => `
    <a class="tile tile-${key}${count ? "" : " is-zero"}" href="#bucket-${key}" data-jump="${key}">
      <span class="tile-label">${label}</span>
      <span class="tile-count">${count}</span>
      <span class="tile-detail">${count ? detail : empty}</span>
    </a>`;

  return `
    ${tile("late", "Late", late.length,
      worst ? `Worst: ${escapeHtml(worst.id)}, ${plural(-worst.daysLeft, "day")} over${hotspot(late)}` : "",
      "Nothing overdue")}
    ${tile("blocked", "Blocked", blocked.length,
      `Owners: ${escapeHtml(firstNames(blocked))}${alsoLate ? ` · ${alsoLate} also late` : ""}`,
      "Nothing stuck")}
    ${tile("today", "Due today", today.length,
      `On it: ${escapeHtml(firstNames(today))}`,
      "Nothing due today")}`;
}

function renderSection({ id, cls, label, hint, rows, collapsed, note, limit = Infinity }) {
  if (!rows.length) return "";
  const open = app.expanded.has(id) || rows.length <= limit + 2; // don't hide just 1-2 rows
  const shown = open ? rows : rows.slice(0, limit);
  const more = rows.length - shown.length;
  const body = `
    <ul class="rows">${shown.map(renderRow).join("")}</ul>
    ${more ? `<button type="button" class="show-more" data-expand="${id}">Show all ${rows.length} <span>(${more} more)</span></button>` : ""}
    ${app.expanded.has(id) && rows.length > limit + 2 ? `<button type="button" class="show-more" data-collapse="${id}">Show fewer</button>` : ""}`;
  const head = `
    <span class="bucket-icon" aria-hidden="true"></span>
    <span class="bucket-label">${escapeHtml(label)}</span>
    <span class="bucket-count">${rows.length}</span>
    ${note ? `<span class="bucket-note">${note}</span>` : ""}
    <span class="bucket-hint">${hint}</span>`;

  if (collapsed) {
    return `
      <details class="bucket ${cls}" id="${id}">
        <summary class="bucket-head">${head}</summary>
        ${body}
      </details>`;
  }
  return `
    <section class="bucket ${cls}" id="${id}">
      <h2 class="bucket-head">${head}</h2>
      ${body}
    </section>`;
}

function countsLine(rows) {
  const n = (k) => rows.filter((r) => r.bucket === k).length;
  const parts = [];
  if (n("late")) parts.push(`<b class="c-late">${n("late")} late</b>`);
  if (rows.some((r) => r.status === "blocked")) parts.push(`<b class="c-blocked">${rows.filter((r) => r.status === "blocked").length} blocked</b>`);
  if (n("today")) parts.push(`<b class="c-today">${n("today")} due today</b>`);
  return parts.join(" · ");
}

function renderByUrgency(items) {
  return BUCKETS.map((b) => {
    const rows = items.filter((i) => i.bucket === b.key).sort(byUrgency);
    let note = "";
    if (b.key === "blocked") {
      const lateBlocked = items.filter((i) => i.status === "blocked" && i.bucket === "late").length;
      if (lateBlocked) note = `+ ${lateBlocked} blocked and late, listed under Late`;
    }
    return renderSection({
      id: `bucket-${b.key}`, cls: `bucket-${b.key}`, label: b.label, hint: b.hint,
      rows, collapsed: b.collapsed, note, limit: ROW_LIMIT.urgency,
    });
  }).join("");
}

function severity(rows) {
  const n = (f) => rows.filter(f).length;
  return n((r) => r.bucket === "late") * 10000 + n((r) => r.status === "blocked") * 100 + n((r) => r.bucket === "today");
}

function renderByGroup(items, keyOf, labelOf, order) {
  const open = items.filter((i) => i.status !== "done");
  const done = items.filter((i) => i.status === "done");
  const groups = new Map(order.map((k) => [k, []]));
  for (const item of open) for (const k of keyOf(item)) groups.get(k)?.push(item);

  const html = [...groups]
    .filter(([, rows]) => rows.length)
    // groups with the most late, then blocked, then due-today work float to the top
    .sort(([, a], [, b]) => severity(b) - severity(a))
    .map(([k, rows]) =>
      renderSection({
        id: `group-${k}`,
        cls: "bucket-group",
        label: labelOf(k),
        hint: countsLine(rows),
        rows: rows.sort(byBucketThenUrgency),
        limit: ROW_LIMIT.group,
      })
    )
    .join("");

  const doneSection = renderSection({
    id: "bucket-done", cls: "bucket-done", label: "Done", hint: "Finished. Kept for reference.",
    rows: done.sort(byUrgency), collapsed: true, limit: ROW_LIMIT.urgency,
  });
  return html + doneSection;
}

function render() {
  document.body.classList.toggle("has-no-data", app.items.length === 0);
  if (app.items.length === 0) {
    document.getElementById("result-line").innerHTML = "";
    document.getElementById("summary").innerHTML = "";
    document.getElementById("sections").innerHTML = `
      <div class="empty empty-nodata">
        <span class="empty-mark" aria-hidden="true"></span>
        <p class="empty-title">No work in the tracker yet.</p>
        <p class="empty-body">When jobs are added, anything late, blocked or due today will show up here first.</p>
      </div>`;
    return;
  }
  const items = applyFilters(app.items);
  const total = app.items.length;
  const filtered = activeFilterCount();

  document.getElementById("result-line").innerHTML = filtered
    ? `Showing <b>${items.length}</b> of ${total} jobs · <button type="button" class="link" data-clear>Clear filters</button>`
    : "";

  document.getElementById("summary").innerHTML = renderSummary(items);

  const sections = document.getElementById("sections");
  if (!items.length) {
    sections.innerHTML = `
      <div class="empty">
        <p class="empty-title">No jobs match these filters.</p>
        <p class="empty-body">Try a different client or owner, or <button type="button" class="link" data-clear>clear all filters</button>.</p>
      </div>`;
    return;
  }

  if (app.group === "client") {
    sections.innerHTML = renderByGroup(items, (i) => [i.client], (k) => k, app.clients);
  } else if (app.group === "owner") {
    sections.innerHTML =
      `<p class="group-note">Jobs with two owners appear under both.</p>` +
      renderByGroup(items, (i) => i.owners, (k) => (app.people[k] ? `${app.people[k].name} · ${app.people[k].role}` : k), Object.keys(app.people));
  } else {
    sections.innerHTML = renderByUrgency(items);
  }
}

/* ---------- wiring ---------- */

function fillSelect(form, name, options) {
  const select = form.elements[name];
  select.insertAdjacentHTML("beforeend", options.map(([v, l]) => `<option value="${escapeHtml(v)}">${escapeHtml(l)}</option>`).join(""));
}

function syncForm(form) {
  for (const key of FILTER_KEYS) form.elements[key].value = app.filters[key];
  const extra = FILTER_KEYS.filter((k) => k !== "q" && app.filters[k]).length;
  document.getElementById("filters-toggle").textContent = extra ? `Filters · ${extra}` : "Filters";
  form.elements.group.value = app.group;
  document.querySelectorAll("#client-links .nav-link").forEach((a) =>
    a.classList.toggle("is-active", a.dataset.client === app.filters.client));
}

function wire(form) {
  form.addEventListener("input", () => {
    for (const key of FILTER_KEYS) app.filters[key] = form.elements[key].value;
    app.group = form.elements.group.value;
    writeUrl();
    syncForm(form);
    render();
  });
  form.addEventListener("submit", (e) => e.preventDefault());

  // Phone: extra filters and the nav fold away behind buttons.
  const disclose = (buttonId, target) => {
    const button = document.getElementById(buttonId);
    button.addEventListener("click", () => {
      const open = button.getAttribute("aria-expanded") !== "true";
      button.setAttribute("aria-expanded", String(open));
      target.classList.toggle("is-open", open);
    });
  };
  disclose("filters-toggle", form);
  disclose("menu-toggle", document.querySelector(".sidebar"));

  document.addEventListener("click", (e) => {
    if (e.target.closest("[data-clear]")) {
      for (const key of FILTER_KEYS) app.filters[key] = "";
      writeUrl(); syncForm(form); render();
    }
    const clientLink = e.target.closest("[data-client]");
    if (clientLink) {
      e.preventDefault();
      app.filters.client = app.filters.client === clientLink.dataset.client ? "" : clientLink.dataset.client;
      writeUrl(); syncForm(form); render();
    }
    const expand = e.target.closest("[data-expand]");
    if (expand) { app.expanded.add(expand.dataset.expand); render(); }
    const collapse = e.target.closest("[data-collapse]");
    if (collapse) {
      app.expanded.delete(collapse.dataset.collapse);
      render();
      document.getElementById(collapse.dataset.collapse)?.scrollIntoView({ block: "start" });
    }
    const jump = e.target.closest("[data-jump]");
    if (jump && app.group !== "urgency") {
      // tiles always point at urgency sections, so switch back to that view first
      app.group = "urgency";
      writeUrl(); syncForm(form); render();
    }
  });
}

/* ---------- theme ---------- */

function setupTheme() {
  const button = document.getElementById("theme-toggle");
  const media = matchMedia("(prefers-color-scheme: dark)");
  const current = () => document.documentElement.dataset.theme || (media.matches ? "dark" : "light");
  const paint = () => {
    const dark = current() === "dark";
    button.classList.toggle("is-dark", dark);
    button.querySelector(".theme-text").textContent = dark ? "Light" : "Dark";
    button.setAttribute("aria-label", `Switch to ${dark ? "light" : "dark"} theme`);
  };
  button.addEventListener("click", () => {
    const next = current() === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem("theme", next); } catch (e) { /* storage blocked: theme just won't persist */ }
    paint();
  });
  media.addEventListener("change", paint);
  paint();
}

async function main() {
  setupTheme();
  const [work, directory] = await Promise.all([
    fetch("data/work-items.json").then((r) => r.json()),
    fetch("data/people-and-clients.json").then((r) => r.json()),
  ]);
  app.today = work.today;
  app.people = Object.fromEntries(directory.people.map((p) => [p.initials, p]));
  app.clients = directory.clients.map((c) => c.name);

  app.items = pickDataState(work.items).map((it) => {
    const item = { ...it, daysLeft: daysBetween(work.today, it.due) };
    item.bucket = bucketOf(item);
    item.searchText = [it.id, it.title, it.client, it.brand, it.type, ...it.owners.map((o) => app.people[o]?.name ?? o)]
      .join(" ")
      .toLowerCase();
    return item;
  });

  document.querySelectorAll("#data-switch [data-state]").forEach((a) => {
    if (a.dataset.state === app.dataState) a.setAttribute("aria-current", "true");
  });

  markTwins(app.items);

  const open = app.items.filter((i) => i.status !== "done").length;
  document.getElementById("subtitle").textContent =
    `${formatDate(app.today)} · ${open} open jobs across ${app.clients.length} clients`;
  document.getElementById("client-links").innerHTML = app.clients
    .map((c) => `<a class="nav-link" href="?client=${encodeURIComponent(c)}" data-client="${escapeHtml(c)}">${escapeHtml(c)}</a>`)
    .join("");

  const form = document.getElementById("filters");
  fillSelect(form, "client", app.clients.map((c) => [c, c]));
  fillSelect(form, "owner", directory.people.map((p) => [p.initials, `${p.name} (${p.initials})`]));
  fillSelect(form, "type", [...new Set(work.items.map((i) => i.type))].sort().map((t) => [t, t]));

  readUrl();
  syncForm(form);
  wire(form);
  render();
}

main();
