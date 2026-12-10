import { agencyClock, pretty } from "./engine.js";
import { applicationUrl, hasRecordedEntry } from "./browser-task.js";

export function runPlan(hike, draft, saved) {
  const choices =
    draft.ranked ||
    draft.dates.map((date) => ({ date, option: draft.options[0] }));
  const draw = draft.period
    ? draft.period.opens + "/" + draft.period.closes
    : ["half", "whitney", "enchant"].includes(hike.id)
      ? draft.target.slice(0, 4)
      : draft.target;
  return {
    hike: hike.id,
    draw,
    permit: new URL(applicationUrl(hike, draft)).pathname.split("/").pop(),
    party: draft.party,
    budget: draft.budget,
    choices,
    verifyOnly: hasRecordedEntry(draft, saved),
  };
}
export function runWindow(hike, draft, clock = agencyClock(hike)) {
  const p = draft.period;
  if (!p)
    return {
      state: "unknown",
      message:
        "The agency has not confirmed this window in the field guide. Check the official listing.",
    };
  if (
    clock.date < p.opens ||
    (clock.date === p.opens &&
      hike.windowData.opensAt &&
      clock.time < hike.windowData.opensAt)
  )
    return {
      state: "early",
      message:
        "Applications open " +
        pretty(p.opens) +
        (hike.windowData.opensAt
          ? " at " + hike.windowData.opensAt + " park time."
          : "."),
    };
  if (
    clock.date > p.closes ||
    (clock.date === p.closes &&
      hike.windowData.closesAt &&
      clock.time > hike.windowData.closesAt)
  )
    return { state: "closed", message: "This application window has closed." };
  return {
    state: "open",
    message:
      "The published application window is open. Confirm availability on the official listing.",
  };
}
async function request(action, data) {
  const reply = await chrome.runtime.sendMessage({
    side: "planner",
    action,
    data,
  });
  if (!reply || reply.error)
    throw Error(reply?.error || "Reconnect the companion tab.");
  return reply.data;
}
export const activeRun = () => request("status");
const el = (tag, text, cls) => {
  const n = document.createElement(tag);
  if (text != null) n.textContent = text;
  if (cls) n.className = cls;
  return n;
};
const money = (n) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(
    n,
  );
function button(label, fn, primary = false) {
  const b = el("button", label, primary ? "btn dark" : "subbtn");
  b.type = "button";
  b.onclick = (event) => {
    if (event.isTrusted) fn();
  };
  return b;
}
function link(label, url) {
  const a = el("a", label, "subbtn");
  a.href = url;
  a.target = "_blank";
  a.rel = "noopener noreferrer";
  return a;
}
function rows(p) {
  const list = el("ol", null, "run-ranks");
  for (const c of p.choices)
    list.append(el("li", pretty(c.date) + " · " + c.option));
  return list;
}
function detail(title, body) {
  const d = el("details");
  d.append(el("summary", title), body);
  return d;
}
function panel(parent, kicker, title, description) {
  const card = el("section", null, "run-card");
  card.append(
    el("span", kicker, "over ink"),
    el("h3", title),
    el("p", description),
  );
  parent.append(card);
  return card;
}
let cleanup = () => {};
export function closeRunner() {
  cleanup();
  cleanup = () => {};
}
export function showRunner({
  body,
  hike,
  plan,
  windowInfo,
  listing,
  resumed,
  onBack,
}) {
  closeRunner();
  body.replaceChildren();
  const root = el("div", null, "run-desk");
  body.append(root);
  let disposed = false,
    timer,
    active = resumed,
    busy = false;
  cleanup = () => {
    disposed = true;
    clearTimeout(timer);
  };
  function header() {
    root.replaceChildren(
      el(
        "div",
        hike.name +
          " · " +
          plan.party +
          " " +
          (plan.party === 1 ? "hiker" : "hikers"),
        "run-route",
      ),
    );
  }
  function appendChoices(where) {
    where.append(
      detail("Ranked choices (" + plan.choices.length + ")", rows(plan)),
    );
  }
  const ops = (n) => {
    const box = el("div", null, "actions");
    n.append(box);
    return box;
  };
  async function landing() {
    clearTimeout(timer);
    header();
    const card = panel(
      root,
      "Run results",
      plan.verifyOnly ? "Previous entry found" : "Trip checked",
      plan.verifyOnly
        ? "A saved trip already records an entry for this draw. A live run will help you check its status."
        : windowInfo.message,
    );
    card.append(
      el(
        "p",
        plan.choices.length +
          " ranked " +
          (plan.choices.length === 1 ? "choice" : "choices") +
          " · " +
          money(plan.budget) +
          " entry budget",
      ),
      el("p", hike.fee),
    );
    appendChoices(card);
    const actions = ops(card);
    const eligible =
      plan.verifyOnly || ["open", "unknown"].includes(windowInfo.state);
    const live = button(
      plan.verifyOnly ? "Check official entry" : "Start live run",
      async () => {
        if (busy) return;
        busy = true;
        live.disabled = true;
        note.textContent = "Connecting to the official tab…";
        try {
          const r = await request("start", plan);
          if (!disposed) {
            active = r;
            showLive();
          }
        } catch (e) {
          if (!disposed) {
            note.textContent =
              e.message + " Check run status before trying again.";
            live.disabled = false;
          }
        } finally {
          busy = false;
        }
      },
      true,
    );
    if (eligible) {
      actions.append(live);
    }
    actions.append(
      link("Official listing", listing),
      button("Edit trip", onBack),
    );
    const note = el("p", "", "note");
    note.setAttribute("role", "status");
    card.append(note);
  }
  const terminal = (r) =>
    ["blocked", "receipt", "closed", "stopped"].includes(r.phase);
  async function poll() {
    if (disposed || !active || terminal(active)) return;
    try {
      const r = await request("status");
      if (disposed) return;
      if (!r) {
        active = {
          ...active,
          phase: "closed",
          message:
            "The browser run ended. Check your official history for any application.",
        };
        showLive();
        return;
      }
      if (JSON.stringify(r) !== JSON.stringify(active)) {
        active = r;
        showLive();
        return;
      }
    } catch {
      if (disposed) return;
      const n = root.querySelector("[data-connection]");
      if (n) n.textContent = "Connection interrupted. Checking again…";
    }
    if (!disposed) timer = setTimeout(poll, 1500);
  }
  function showLive() {
    clearTimeout(timer);
    header();
    const r = active;
    const titles = {
      opened: "Official tab opened",
      form: "Preparing your entry",
      review: "Approve official checkout",
      pending: "Waiting for a receipt",
      receipt: "Application confirmed",
      closed: "Run closed",
      stopped: "Run stopped",
      blocked: "Continue on the official site",
    };
    const card = panel(
      root,
      "Live run",
      titles[r.phase] || "Browser run",
      r.message,
    );
    appendChoices(card);
    if (r.quote)
      card.append(
        el("p", "Due now: " + money(r.quote.dueCents / 100)),
        el("p", r.quote.award),
      );
    const actions = ops(card),
      note = el("p", "", "note");
    note.dataset.connection = "";
    note.setAttribute("role", "status");
    card.append(note);
    const act = async (action, data = {}) => {
      if (busy) return;
      busy = true;
      actions.querySelectorAll("button").forEach((b) => (b.disabled = true));
      try {
        const next = await request(action, { id: r.id, ...data });
        if (!disposed) {
          active = next;
          showLive();
        }
      } catch (e) {
        if (!disposed) {
          note.textContent = e.message;
          actions
            .querySelectorAll("button")
            .forEach((b) => (b.disabled = false));
        }
      } finally {
        busy = false;
      }
    };
    if (r.phase === "review" && r.quote) {
      const approve = button(
        "Approve " + money(r.quote.dueCents / 100) + " and submit once",
        () => act("approve", { token: r.quote.token }),
        true,
      );
      actions.append(approve);
    }
    if (!["closed", "stopped"].includes(r.phase))
      actions.append(button("View official tab", () => act("focus")));
    if (!terminal(r) && r.phase !== "pending")
      actions.append(button("Stop run", () => act("stop")));
    if (terminal(r)) actions.append(button("Plan another trip", onBack));
    if (!terminal(r)) timer = setTimeout(poll, 1200);
  }
  if (resumed) showLive();
  else void landing();
}
