import { activeRun, closeRunner, runPlan, runWindow, showRunner } from "./runner.js";
import { HIKES } from "./catalog.js";
import { applicationUrl, browserTask } from "./browser-task.js";
import {
  makePlan,
  agencyClock,
  parsePreferences,
  pretty,
  iso,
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
    "Two hikers. Three days in Zion. Mornings preferred.",
  ],
  jmt: [
    "John Muir Trail",
    "jmt",
    "A southbound start through Yosemite’s high country.",
    "Yosemite National Park / California",
    "Two backpackers want a Yosemite Valley start.",
  ],
  half: [
    "Half Dome",
    "half-dome",
    "One summer day on Yosemite’s granite cables.",
    "Yosemite National Park / California",
    "Three friends have a week to reach the cables.",
  ],
  narrows: [
    "The Narrows",
    "narrows",
    "A top-down day through Zion’s river corridor.",
    "Zion National Park / Utah",
    "Two hikers want the full top-down route in a day.",
  ],
  whitney: [
    "Mount Whitney",
    "whitney",
    "An overnight approach above the eastern Sierra.",
    "Inyo National Forest / California",
    "Two backpackers want an overnight entry at Whitney Portal.",
  ],
  enchant: [
    "The Enchantments",
    "enchantments",
    "A night among the granite basins of the Core Zone.",
    "Alpine Lakes Wilderness / Washington",
    "Three hikers want a night inside the Core Zone.",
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
  $("heroImg").alt = credit(h)?.alt || h.name;
  $("briefTitle").textContent = meta[0] + " permit";
  $("summary").textContent = h.route;
  $("facts").innerHTML = [
    ["Window", h.window],
    ["Fees", h.fee],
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
  $("end").value = shift(s, 2);
  $("party").max = h.groupMax;
  $("party").value = Math.min(Number($("party").value) || 2, h.groupMax);
  $("planOutput").replaceChildren();
  $("notes").value = "";
}
$("routes").innerHTML = HIKES.map(
  (h) =>
    '<button class="tile" data-id="' +
    h.id +
    '" aria-label="Explore ' +
    esc(info[h.id][0]) +
    '" aria-pressed="false"><img alt="" src="' +
    asset(h) +
    '"><strong>' +
    esc(info[h.id][0]) +
    "</strong></button>",
).join("");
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
  '<a class="subbtn" href="' +
  esc(applicationUrl(h, p)) +
  '" target="_blank" rel="noopener">Official application</a>';

function rankedLine(h, p) {
  return (
    p.ranked || p.dates.map((d) => ({ date: d, option: p.options[0] }))
  ).map((r) => pretty(r.date) + " · " + r.option);
}
$("tripForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const launch = e.submitter?.id === "runTrip";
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
      '<div class="actions"><button class="btn dark" id="saveIt">Save trip</button><button class="subbtn" id="useAgent">Run permit agent</button><button class="subbtn" id="playMine">Play my trip’s demo</button>' +
      officialLink(active, plan) +
      "</div></div>";
    $("playMine").onclick = () => startFilm(plan);
    $("useAgent").onclick = () => launchRunner(active, plan);
    if (launch) launchRunner(active, plan);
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
  closeRunner();
  $("sheetTitle").textContent = title;
  if (!sheet.open) sheet.showModal();
}
function rememberRun(current) {
  $("runStatus").hidden = !current;
}
function launchRunner(h, draft, fromSaved = false) {
  openSheet("Permit agent");
  showRunner({body:$("sheetBody"), hike:h, plan:runPlan(h,draft,plans), windowInfo:runWindow(h,draft),
    listing:applicationUrl(h,draft), onChange:rememberRun,
    onFallback:()=>showBrowserTask(h,draft,fromSaved), onBack:fromSaved ? savedSheet : null});
}
sheet.addEventListener("close",closeRunner);
$("runStatus").onclick = async () => {
  const current=await activeRun();rememberRun(current);if(!current) return;
  const h=hikeBy(current.plan.hike);if(!h) return;
  openSheet("Permit agent");
  showRunner({body:$("sheetBody"),hike:h,plan:current.plan,resumed:current,
    windowInfo:{state:"closed",message:"Prepare a new trip to start another live run."},
    listing:"https://www.recreation.gov/permits/"+current.plan.permit,onChange:rememberRun});
};
void activeRun().then(rememberRun);
function showBrowserTask(hike, draft, fromSaved = false) {
  const {task, verifyOnly} = browserTask(hike, draft, plans);
  openSheet(verifyOnly ? "Check an existing entry" : "Use your browser agent");
  const body = $("sheetBody");
  body.innerHTML = '<p>Copy this trip into a ChatGPT Work conversation with browser access. The agent opens the official listing and checks your account for an existing entry.</p>' +
    (verifyOnly ? '<p>A saved trip already records an entry for this draw. This task only checks its status.</p>' :
    '<p>The agent will show you the dates and fees at checkout. You decide whether to submit.</p>') +
    '<label for="browserTaskText">Browser task</label><textarea id="browserTaskText" rows="7" readonly></textarea>' +
    '<div class="actions"><button class="btn dark" id="copyTask">Copy trip task</button><a class="subbtn" href="https://chatgpt.com/" target="_blank" rel="noopener noreferrer">Open ChatGPT</a></div><p id="copyStatus" class="note" role="status"></p>';
  const field = $("browserTaskText");
  field.value = task;
  $("copyTask").onclick = async () => {
    try {
      await navigator.clipboard.writeText(task);
      $("copyStatus").textContent = "Copied. Paste the task in your browser-enabled conversation.";
    } catch {
      field.focus();
      field.select();
      $("copyStatus").textContent = "The task is selected. Use your device’s Copy command.";
    }
  };
  if (fromSaved) {
    const back = document.createElement("button");
    back.className = "subbtn";
    back.textContent = "Back to saved trips";
    back.onclick = savedSheet;
    body.append(back);
  }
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
    button("Run permit agent", () => launchRunner(h, p, true));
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

// The replay has its own clock and never mutates a real trip.
const specimens = {
  angels: ["2027-04-12", "2027-04-14", 2, "morning", "2026-12-10"],
  jmt: ["2027-08-01", "2027-08-04", 2, "Happy Isles", "2026-12-10"],
  half: ["2026-07-13", "2026-07-17", 3, "weekdays only", "2026-02-01"],
  narrows: ["2026-08-15", "2026-08-15", 2, "", "2026-08-01"],
  whitney: ["2026-08-17", "2026-08-20", 2, "", "2026-01-01"],
  enchant: ["2026-09-14", "2026-09-16", 3, "", "2026-01-01"],
};
const durations = [3900, 5500, 3700, 5000, 0];
const chapter = [
  "The trailhead",
  "The permit desk",
  "Entry dispatched",
  "Mail call",
  "The next move",
];
let filmH,
  filmPlan,
  chapterIndex = 0,
  timer,
  deadline = 0,
  remaining = 0,
  paused = false,
  won = true,
  audio = null,
  sounding = false;
const lastBranch = new Map();
function chime(notes) {
  if (!sounding || !audio) return;
  notes.forEach(([frequency, offset, length]) => {
    const o = audio.createOscillator(),
      v = audio.createGain(),
      t = audio.currentTime + offset;
    o.type = "sine";
    o.frequency.setValueAtTime(frequency, t);
    v.gain.setValueAtTime(0.0001, t);
    v.gain.exponentialRampToValueAtTime(0.055, t + 0.012);
    v.gain.exponentialRampToValueAtTime(0.0001, t + length);
    o.connect(v).connect(audio.destination);
    o.start(t);
    o.stop(t + length + 0.02);
  });
}
$("sound").onclick = async () => {
  try {
    if (!audio)
      audio = new (window.AudioContext || window.webkitAudioContext)();
    await audio.resume();
    sounding = !sounding;
    $("sound").textContent = sounding ? "Sound on" : "Sound off";
    $("sound").setAttribute("aria-pressed", String(sounding));
    if (sounding)
      chime([
        [392, 0, 0.2],
        [587, 0.14, 0.25],
      ]);
  } catch {
    $("sound").textContent = "Audio unavailable";
  }
};
function particles() {
  const box = $("bits");
  box.replaceChildren();
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  for (let i = 0; i < 50; i++) {
    const p = document.createElement("i");
    p.style.left = ((i * 39) % 101) + "%";
    p.style.background = ["#f1c569", "#fb9868", "#d0e5b2", "#fff7ce"][i % 4];
    p.style.animationDelay = (i % 7) * 0.09 + "s";
    box.append(p);
  }
}
function pauseFilm() {
  if (chapterIndex === 4 || $("openMail")?.disabled) return;
  paused = !paused;
  if (paused) {
    remaining = Math.max(30, deadline - performance.now());
    clearTimeout(timer);
  } else {
    armTimer(remaining);
  }
  $("film").classList.toggle("paused", paused);
  $("pause").textContent = paused ? "Resume" : "Pause";
}
function armTimer(time) {
  clearTimeout(timer);
  remaining = time;
  deadline = performance.now() + time;
  if (time && !paused)
    timer = setTimeout(
      () => (chapterIndex === 3 ? revealEnvelope() : move(chapterIndex + 1)),
      time,
    );
}
function revealEnvelope() {
  if (chapterIndex !== 3 || $("openMail")?.disabled) return;
  clearTimeout(timer);
  const mail = $("openMail");
  if (!mail) {
    move(4);
    return;
  }
  mail.disabled = true;
  mail.classList.add("opening");
  chime([
    [540, 0, 0.1],
    [810, 0.09, 0.19],
  ]);
  timer = setTimeout(
    () => move(4),
    matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 600,
  );
}
function markup(i) {
  const h = filmH,
    p = filmPlan,
    meta = info[h.id],
    name = esc(meta[0]),
    when = pretty(p.target);
  const frame = (label, title, copy, extra = "") =>
    '<div class="over">' +
    esc(label) +
    "</div><h2>" +
    esc(title) +
    "</h2><p>" +
    esc(copy) +
    "</p>" +
    extra;
  if (i === 0)
    return frame(
      meta[3],
      meta[0],
      customReplay
        ? "Your trip is on the board. Follow the agent through a simulated draw."
        : meta[4],
      '<div class="ticketbits"><span>Trail date <b>' +
        esc(when) +
        "</b></span><span>Party <b>" +
        p.party +
        " hikers</b></span></div>",
    );
  if (i === 1) {
    const choices = rankedLine(h, p);
    return frame(
      "The agent checks your entry",
      "Picking the route.",
      customReplay
        ? "The agent ranks your dates and permitted route choices, then checks group size and entry cost."
        : h.id === "jmt"
          ? "The Valley start points to Happy Isles. The Lyell Canyon entry would skip the section your group came for."
          : h.id === "narrows"
            ? "This group wants to hike the whole canyon in one day. The agent selects the top-down day lottery."
            : h.id === "angels"
              ? "Mornings rise to the top. Each date gets the early start your group asked for."
              : h.rules[0],
      '<div class="choicepaper">' +
        choices
          .slice(0, 2)
          .map((s, n) => "<div><b>0" + (n + 1) + "</b> " + esc(s) + "</div>")
          .join("") +
        "</div>",
    );
  }
  if (i === 2)
    return frame(
      "Practice entry / " +
        (p.period ? pretty(p.period.opens) : "Sample window"),
      "Into the draw.",
      "The demo agent submits one simulated entry and files the receipt.",
      '<div class="receipt"><span>FIELD COPY</span><b>' +
        name +
        "</b><small>Party of " +
        p.party +
        " · $" +
        h.entryFee +
        " simulated entry</small><i>FILED</i></div>",
    );
  if (i === 3)
    return frame(
      "Lottery results / " +
        (p.period?.result ? pretty(p.period.result) : "Result day"),
      "Mail from the trailhead.",
      "The draw is in. Open the envelope or let the replay reveal it.",
      '<button class="envelope" aria-label="Open the envelope" id="openMail"><span>Open the envelope</span></button>',
    );
  if (won)
    return frame(
      "Simulated result / awarded",
      "You’re going.",
      h.award,
      '<div class="badge">Permit awarded</div><div class="postactions"><button class="ghost" id="altEnding">Watch the missed draw</button></div>',
    );
  return frame(
    "Simulated result / missed draw",
    "Time for plan B.",
    h.backup,
    '<div class="badge">Backup found</div><div class="postactions"><button class="ghost" id="altEnding">Watch the winning draw</button></div>',
  );
}
function move(index) {
  clearTimeout(timer);
  chapterIndex = Math.min(index, 4);
  const i = chapterIndex;
  const old = $("scene"),
    fresh = old.cloneNode(false);
  old.replaceWith(fresh);
  fresh.innerHTML = markup(i);
  $("segments").innerHTML = chapter
    .map(
      (_, n) =>
        '<b class="' +
        (n < i ? "done" : n === i ? (i === 4 ? "done" : "now") : "") +
        '"></b>',
    )
    .join("");
  $("film").style.setProperty("--duration", durations[i] + "ms");
  $("filmName").textContent = info[filmH.id][0] + " / " + chapter[i];
  $("filmCaption").textContent =
    i === 4
      ? "Illustrative outcome · real awards come from the agency."
      : "Chapter " + (i + 1) + " of 5";
  $("pause").hidden = i === 4;
  $("next").textContent =
    i === 4 ? "Play again" : i === 3 ? "Reveal result" : "Next scene";
  $("bits").replaceChildren();
  if (i === 1)
    chime([
      [392, 0, 0.14],
      [494, 0.1, 0.18],
    ]);
  if (i === 2)
    chime([
      [220, 0, 0.12],
      [330, 0.08, 0.14],
    ]);
  if (i === 3) {
    chime([
      [659, 0, 0.15],
      [784, 0.2, 0.25],
    ]);
    $("openMail").onclick = revealEnvelope;
  }
  if (i === 4) {
    lastBranch.set(filmH.id, won);
    if (won) {
      particles();
      chime([
        [392, 0, 0.25],
        [494, 0.14, 0.27],
        [587, 0.28, 0.32],
        [784, 0.45, 0.55],
      ]);
    } else
      chime([
        [440, 0, 0.23],
        [392, 0.18, 0.26],
        [523, 0.43, 0.38],
      ]);
    $("altEnding").onclick = () => {
      won = !won;
      paused = false;
      $("film").classList.remove("paused");
      $("pause").textContent = "Pause";
      move(3);
    };
  }
  armTimer(durations[i]);
}
let customReplay = false;
function startFilm(custom = null) {
  filmH = hike;
  const [start, end, party, notes, clock] = specimens[hike.id];
  customReplay = Boolean(custom?.hike === hike.id);
  filmPlan = customReplay
    ? custom
    : makePlan(
        hike,
        { start, end, party, notes, budget: 25 },
        parsePreferences(notes),
        clock,
      );
  won = lastBranch.has(hike.id) ? !lastBranch.get(hike.id) : true;
  paused = false;
  $("film").classList.remove("paused");
  $("pause").textContent = "Pause";
  $("filmImg").src = asset(hike);
  $("filmImg").alt = credit(hike)?.alt || hike.name;
  const d = $("theater");
  if (!d.open) d.showModal();
  move(0);
}
$("watch").onclick = startFilm;
$("pause").onclick = pauseFilm;
$("next").onclick = () =>
  chapterIndex === 4
    ? startFilm(customReplay ? filmPlan : null)
    : chapterIndex === 3
      ? revealEnvelope()
      : move(chapterIndex + 1);
$("closeFilm").onclick = () => $("theater").close();
$("theater").addEventListener("close", () => {
  clearTimeout(timer);
  $("bits").replaceChildren();
  if (audio) audio.suspend().catch(() => {});
  sounding = false;
  $("sound").textContent = "Sound off";
  $("sound").setAttribute("aria-pressed", "false");
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden && $("theater").open && !paused && chapterIndex < 4)
    pauseFilm();
});
