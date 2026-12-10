import { agencyClock, pretty } from "./engine.js";
import { applicationUrl, browserTask } from "./browser-task.js";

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
    verifyOnly: browserTask(hike, draft, saved).verifyOnly,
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
function bridge(action, data, ms = 1800) {
  return new Promise((resolve, reject) => {
    const id = crypto.randomUUID();
    const done = () => {
      clearTimeout(timer);
      window.removeEventListener("message", receive);
    };
    const receive = (e) => {
      if (
        e.origin !== location.origin ||
        e.source !== window ||
        e.data?.channel !== "trail-permit:v1:response" ||
        e.data.id !== id
      )
        return;
      done();
      e.data.answer?.error
        ? reject(Error(e.data.answer.error))
        : resolve(e.data.answer?.data);
    };
    const timer = setTimeout(() => {
      done();
      reject(Error("The browser companion did not respond."));
    }, ms);
    window.addEventListener("message", receive);
    window.postMessage(
      { channel: "trail-permit:v1:request", action, id, data },
      location.origin,
    );
  });
}
export const activeRun = async () => {
  try {
    return await bridge("status");
  } catch {
    return null;
  }
};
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
  b.onclick = fn;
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
  onFallback,
  onBack,
  onChange,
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
  function setup(where) {
    const area = el("div");
    area.append(
      el(
        "p",
        "Live runs use the free Trail Permit Companion in desktop Chrome. It works in your signed-in Recreation.gov tab.",
      ),
    );
    const list = el("ol");
    [
      "Download and unzip the companion.",
      "Open chrome://extensions, turn on Developer mode, and choose Load unpacked.",
      "Select the unzipped folder, then reload this planner.",
    ].forEach((x) => list.append(el("li", x)));
    area.append(list);
    const download = el("a", "Download Chrome companion (.zip)", "subbtn");
    download.href = "./trail-permit-companion.zip";
    download.download = "trail-permit-companion.zip";
    area.append(download);
    where.append(detail("Set up the Chrome companion", area));
  }
  function practice() {
    header();
    const card = panel(
      root,
      "Practice run",
      "Review your mock application",
      "The agent filled a practice entry from your ranked trip choices. All charges on this screen are simulated.",
    );
    card.append(
      rows(plan),
      el(
        "p",
        "Party of " +
          plan.party +
          " · " +
          (hike.entryFee == null
            ? "Practice fee $0.00"
            : money(hike.entryFee) + " practice entry fee"),
      ),
      el("p", "Fee reference for this route: " + hike.fee),
    );
    ops(card).append(
      button(
        "Approve mock entry",
        () => {
          header();
          const receipt = panel(
            root,
            "Practice receipt",
            "Mock application complete",
            "Your practice entry was recorded for this run. Your real trip status is unchanged.",
          );
          receipt.append(
            el(
              "p",
              "Practice confirmation · DEMO-" +
                crypto.randomUUID().slice(0, 8).toUpperCase(),
              "run-code",
            ),
          );
          ops(receipt).append(button("Back to run options", landing));
        },
        true,
      ),
      button("Cancel practice", landing),
    );
  }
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
        if (!connected) {
          const d = card.querySelector(".setup-wrap details");
          if (d) {
            d.open = true;
            d.scrollIntoView({ block: "nearest" });
          }
          return;
        }
        if (busy) return;
        busy = true;
        live.disabled = true;
        note.textContent = "Connecting to the official tab…";
        try {
          const r = await bridge("start", plan, 8000);
          if (!disposed) {
            active = r;
            onChange?.(r);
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
    let connected = false;
    if (eligible) {
      live.disabled = true;
      live.dataset.permitAction = "start";
      actions.append(live);
    }
    actions.append(
      button("Try a practice run", practice, !eligible),
      link("Official listing", listing),
    );
    const note = el("p", "", "note");
    note.setAttribute("role", "status");
    card.append(note);
    const extra = el("div", null, "setup-wrap");
    card.append(extra);
    if (onFallback || onBack) {
      const links = ops(root);
      if (onFallback) links.append(button("Open chat handoff", onFallback));
      if (onBack) links.append(button("Back to saved trips", onBack));
    }
    try {
      connected = !!(await bridge("ping"));
    } catch {}
    if (disposed || !card.isConnected) return;
    if (!connected) {
      setup(extra);
      if (eligible) {
        live.textContent = "Set up live run";
        live.disabled = false;
      }
    } else if (eligible) {
      live.disabled = false;
      note.textContent = "Chrome companion connected.";
    }
  }
  const terminal = (r) =>
    ["blocked", "receipt", "closed", "stopped"].includes(r.phase);
  async function poll() {
    if (disposed || !active || terminal(active)) return;
    try {
      const r = await bridge("status");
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
        onChange?.(r);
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
        const next = await bridge(action, { id: r.id, ...data }, 8000);
        if (!disposed) {
          active = next;
          onChange?.(next);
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
      approve.dataset.permitAction = "approve";
      actions.append(approve);
    }
    if (!["closed", "stopped"].includes(r.phase))
      actions.append(button("View official tab", () => act("focus")));
    if (!terminal(r) && r.phase !== "pending")
      actions.append(button("Stop run", () => act("stop")));
    if (terminal(r)) actions.append(button("Back to run options", landing));
    if (!terminal(r)) timer = setTimeout(poll, 1200);
  }
  if (resumed) showLive();
  else void landing();
}
