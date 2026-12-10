import { HIKES } from "./catalog.js";
import { applicationUrl } from "./browser-task.js";
import {
  makePlan,
  agencyClock,
  parsePreferences,
  pretty,
  shift,
  actionFor,
  calendarEvents,
  ics,
} from "./engine.js";
const $ = (id) => document.getElementById(id);
const esc = (value) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const info = {
  angels: [
    "Angels Landing",
    "angels-landing",
    "A chain-lined ridge above the Virgin River.",
    "Zion National Park / Utah",
  ],
  jmt: [
    "John Muir Trail",
    "jmt",
    "A southbound start through Yosemite’s high country.",
    "Yosemite National Park / California",
  ],
  half: [
    "Half Dome",
    "half-dome",
    "One summer day on Yosemite’s granite cables.",
    "Yosemite National Park / California",
  ],
  narrows: [
    "The Narrows",
    "narrows",
    "A top-down day through Zion’s river corridor.",
    "Zion National Park / Utah",
  ],
  whitney: [
    "Mount Whitney",
    "whitney",
    "An overnight approach above the eastern Sierra.",
    "Inyo National Forest / California",
  ],
  enchant: [
    "The Enchantments",
    "enchantments",
    "A night among the granite basins of the Core Zone.",
    "Alpine Lakes Wilderness / Washington",
  ],
};
const credits = await fetch("./credits.json")
  .then((r) => r.json())
  .catch(() => []);
const asset = (h) => "images/" + info[h.id][1] + ".webp";
const credit = (h) => credits.find((c) => c.id === info[h.id][1]);
const hikeBy = (id) => HIKES.find((h) => h.id === id);
let hike = HIKES[0],
  plan = null,
  plans = [],
  formVersion = 0;
try {
  const saved = JSON.parse(localStorage.getItem("permit-agent-v1") || "[]");
  if (Array.isArray(saved))
    plans = saved.filter(
      (p) => p && hikeBy(p.hike) && typeof p.id === "string",
    );
} catch {}
function writePlans() {
  $("savedCount").textContent = plans.length;
  try {
    localStorage.setItem("permit-agent-v1", JSON.stringify(plans));
    return true;
  } catch {
    return false;
  }
}
$("savedCount").textContent = plans.length;
function refreshManualLink() {
  const date = $("start").value;
  $("manualLink").href = applicationUrl(hike, date ? {target: date} : null);
}
$("start").addEventListener("input", refreshManualLink);
function selectHike(h) {
  if (!h) return;
  hike = h;
  plan = null;
  formVersion++;
  const meta = info[h.id];
  $("routeTitle").textContent = meta[0];
  $("heroLoc").textContent = meta[3];
  $("tagline").textContent = meta[2];
  $("heroImg").src = asset(h);
  const photo = credit(h);
  $("heroImg").alt = photo?.alt || h.name;
  const photoLink = $("photoCredit");
  photoLink.hidden = !photo;
  if (photo) {
    photoLink.href = photo.source;
    photoLink.textContent = "Photo · " + photo.author;
  }
  $("entryFee").textContent = h.entryFee === null ? "See listing" : "$" + h.entryFee;
  $("groupLimit").textContent = h.groupMax + " hikers";
  $("trailSelect").value = h.id;
  $("briefTitle").textContent = meta[0] + " permit";
  $("summary").textContent = h.route;
  $("facts").innerHTML = [
    ["Application window", h.window],
    ["Permit fees", h.fee],
    ["Season", h.season],
  ]
    .map(([k, v]) => "<div><dt>" + k + "</dt><dd>" + esc(v) + "</dd></div>")
    .join("");
  $("rules").innerHTML = [h.confirmedSeason, h.windowDetail, ...h.rules]
    .map((v) => "<li>" + esc(v) + "</li>")
    .join("");
  $("sources").innerHTML =
    '<a href="' +
    esc(h.official) +
    '" target="_blank" rel="noopener">Agency permit guide</a><a href="' +
    esc(h.apply) +
    '" target="_blank" rel="noopener">Official application</a>';
  $("routes")
    .querySelectorAll("button")
    .forEach((b) =>
      b.setAttribute("aria-pressed", String(b.dataset.id === h.id)),
    );
  const today = agencyClock(h).date;
  $("start").min = today;
  $("end").min = today;
  const summer = today.slice(0, 4) + "-07-14";
  const upcoming = h.periods?.find((p) => p.opens >= today && p.end > today);
  const s =
    h.id === "angels" && upcoming
      ? shift(upcoming.start, 10)
      : summer > today
        ? summer
        : Number(today.slice(0, 4)) + 1 + "-07-14";
  $("start").value = s;
  refreshManualLink();
  $("end").value = shift(s, 2);
  $("party").max = h.groupMax;
  $("party").value = Math.min(Number($("party").value) || 2, h.groupMax);
  $("planOutput").replaceChildren();
  $("notes").value = "";
}
for (const h of HIKES) {
  $("trailSelect").add(new Option(info[h.id][0], h.id));
}
$("trailSelect").addEventListener("change", (event) => {
  selectHike(hikeBy(event.target.value));
});

$("routes").innerHTML = HIKES.map((h) => `
  <button type="button" class="tile" data-id="${esc(h.id)}" aria-pressed="false">
    <span class="thumb"><img alt="" src="${asset(h)}"><span class="selected-check" aria-hidden="true">✓</span></span>
    <span class="tile-copy"><strong>${esc(info[h.id][0])}</strong><small>${esc(h.state)}</small></span>
  </button>`).join("");
$("routes").addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (b) selectHike(hikeBy(b.dataset.id));
});
selectHike(hike);
$("tripForm").addEventListener("input", () => {
  formVersion++;
  plan = null;
  $("planOutput").replaceChildren();
});
function tagsText(tags) {
  return [
    tags.weekdays && "Weekdays only",
    tags.weekends && "Weekends only",
    tags.morning && "Morning preferred",
    tags.afternoon && "Afternoon preferred",
    tags.valley && "Happy Isles start",
    tags.lyell && "Lyell Canyon start",
  ].filter(Boolean);
}
function scheduleText(p, h) {
  if (!p.period)
    return "Application dates for this trip need confirmation. Check the agency guide before setting a deadline.";
  if (p.expired)
    return "The listed draw for these hiking dates has closed. " + h.backup;
  const w = p.period;
  return (
    (w.opens === w.closes
      ? "Apply " + pretty(w.opens)
      : "Apply " + pretty(w.opens) + " through " + pretty(w.closes)) +
    ". " +
    (w.rolling
      ? "Daily draw, 3 pm Mountain cutoff."
      : "See the agency guide for the park-local cutoff.")
  );
}
const officialLink = (h, p) =>
  '<a class="btn dark" href="' + esc(applicationUrl(h, p)) +
  '" target="_blank" rel="noopener">Apply manually on Recreation.gov</a>';

function rankedLine(h, p) {
  return (
    p.ranked || p.dates.map((d) => ({ date: d, option: p.options[0] }))
  ).map((r) => pretty(r.date) + " · " + r.option);
}
$("tripForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const version = ++formVersion,
    active = hike;
  const input = {
    start: $("start").value,
    end: $("end").value,
    party: Number($("party").value),
    budget: Number($("budget").value),
    notes: $("notes").value.trim(),
  };
  const box = $("planOutput");
  let tags = parsePreferences(input.notes),
    mode = "On-device intent parser";
  if (
    input.notes &&
    location.port === "8765" &&
    ["localhost", "127.0.0.1"].includes(location.hostname)
  ) {
    box.textContent = "Interpreting trip preferences…";
    try {
      const resp = await fetch("./api/preferences", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ notes: input.notes }),
        signal: AbortSignal.timeout(18000),
      });
      if (resp.ok) {
        const out = await resp.json();
        if (out.tags) {
          tags = out.tags;
          mode = "Local language model";
        }
      }
    } catch {
      /* A missing optional model leaves the built-in rules available. */
    }
  }
  if (version !== formVersion) return;
  try {
    plan = makePlan(active, input, tags);
    const understood = tagsText(plan.tags);
    box.innerHTML =
      '<div class="result"><h3>Your application draft</h3><p>' +
      esc(scheduleText(plan, active)) +
      "</p><p><strong>Group of " +
      plan.party +
      "</strong> · " +
      (active.entryFee === null
        ? "Check entry fee"
        : "$" + active.entryFee + " entry fee") +
      "</p><details open><summary>Ranked draft choices</summary><ol>" +
      rankedLine(active, plan)
        .map((s) => "<li>" + esc(s) + "</li>")
        .join("") +
      "</ol></details>" +
      (input.notes
        ? '<p class="note">' +
          esc(mode) +
          ": " +
          esc(understood.join(", ") || "No supported preferences detected") +
          ". Review your original notes before entering.</p>"
        : "") +
      '<div class="actions">' + officialLink(active, plan) +
      '<button class="subbtn" id="saveIt">Save trip</button></div></div>';
    $("saveIt").onclick = () => {
      const old = plans.find((p) => p.id === plan.id);
      if (old) plan = { ...plan, state: old.state };
      const index = plans.findIndex((p) => p.id === plan.id);
      if (index < 0) plans.push({ ...plan });
      else plans[index] = { ...plan };
      const durable = writePlans();
      $("saveIt").textContent = durable
        ? "Trip saved"
        : "Saved for this session";
      $("saveIt").disabled = true;
    };
  } catch (err) {
    box.innerHTML =
      '<p role="alert" class="result warn">' + esc(err.message) + "</p>";
    plan = null;
  }
});
const sheet = $("sheet");
function openSheet(title) {
  $("sheetTitle").textContent = title;
  if (!sheet.open) sheet.showModal();
}
$("creditsBtn").onclick = () => {
  openSheet("Field photography");
  $("sheetBody").innerHTML = credits
    .map(
      (c) =>
        '<p class="credit"><b>' +
        esc(c.title) +
        "</b><br>" +
        esc(c.author) +
        ' · <a href="' +
        esc(c.source) +
        '" target="_blank" rel="noopener">Original</a> · <a href="' +
        esc(c.licenseUrl) +
        '" target="_blank" rel="noopener">' +
        esc(c.license) +
        "</a><br><small>" +
        esc(c.changes) +
        "</small></p>",
    )
    .join("");
};
function savedSheet() {
  openSheet("Saved trips");
  const box = $("sheetBody");
  box.innerHTML =
    '<p class="note">Saved in this browser. Record the official result here. Import calendar reminders to receive alerts when the app is closed.</p>';
  if (!plans.length) {
    box.innerHTML +=
      '<p class="savedcard">Your permit desk is empty. Choose a trail and prepare a plan to save your first trip.</p>';
    return;
  }
  plans.forEach((p, index) => {
    const h = hikeBy(p.hike);
    p.expired = Boolean(p.period && p.period.closes < agencyClock(h).date);
    const events = calendarEvents(h, p);
    const el = document.createElement("article");
    el.className = "savedcard";
    el.innerHTML =
      "<small>" +
      esc(p.state.toUpperCase()) +
      "</small><h3>" +
      esc(info[h.id][0]) +
      "</h3><p>" +
      pretty(p.start) +
      " – " +
      pretty(p.end) +
      " · " +
      p.party +
      " hikers</p><p>" +
      esc(actionFor(h, p)) +
      "</p><details><summary>Application draft and dates</summary><p>" +
      esc(scheduleText(p, h)) +
      "</p><ul>" +
      rankedLine(h, p)
        .map((x) => "<li>" + esc(x) + "</li>")
        .join("") +
      "</ul>" +
      (p.notes ? "<p>Trip notes: " + esc(p.notes) + "</p>" : "") +
      "</details>";
    const controls = document.createElement("div");
    controls.className = "actions";
    controls.innerHTML = officialLink(h, p);
    el.append(controls);
    const button = (label, fn) => {
      const b = document.createElement("button");
      b.className = "subbtn";
      b.textContent = label;
      b.onclick = fn;
      controls.append(b);
    };
    if (p.state === "Planned") button("Mark entered", () => update("Entered"));
    if (p.state === "Entered") {
      button("Record award", () => update("Awarded"));
      button("Record missed draw", () => update("Missed draw"));
    }
    if (p.state !== "Planned")
      button("Undo status", () =>
        update(p.state === "Entered" ? "Planned" : "Entered"),
      );
    if (events.length)
      button("Export reminder calendar", () => {
        const url = URL.createObjectURL(
          new Blob([ics(h, p, events)], {
            type: "text/calendar;charset=utf-8",
          }),
        );
        const a = document.createElement("a");
        a.href = url;
        a.download = h.id + "-permit.ics";
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      });
    button("Remove trip", () => {
      plans.splice(index, 1);
      writePlans();
      savedSheet();
    });
    box.append(el);
    function update(state) {
      if (
        state === "Entered" &&
        p.period &&
        plans.some(
          (other) =>
            other.id !== p.id &&
            other.hike === p.hike &&
            other.period?.opens === p.period.opens &&
            other.period?.closes === p.period.closes &&
            other.state !== "Planned",
        )
      ) {
        const warn = document.createElement("p");
        warn.className = "warn";
        warn.textContent =
          "Another saved trip already records an entry for this draw. Check that record first.";
        el.append(warn);
        return;
      }
      p.state = state;
      writePlans();
      savedSheet();
    }
  });
}
$("savedBtn").onclick = savedSheet;
$("closeSheet").onclick = () => sheet.close();
sheet.addEventListener("click", (e) => {
  if (e.target === sheet) {
    const r = sheet.getBoundingClientRect();
    if (
      e.clientX < r.left ||
      e.clientX > r.right ||
      e.clientY < r.top ||
      e.clientY > r.bottom
    )
      sheet.close();
  }
});
