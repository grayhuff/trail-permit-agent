import { cleanPlan } from "./policy.js";
const storage = chrome.storage.session;
const save = (run) => storage.set({ run });
const publicStatus = (run) =>
  run
    ? {
        phase: run.phase,
        message: run.message,
        quote: run.phase === "review" ? run.quote : null,
        plan: run.plan,
        id: run.id,
      }
    : null;
const persisted = async () => (await storage.get("run")).run;
const drawKey = (plan) => plan.hike + ":" + plan.draw;
const saveAttempt = async (run, attempted) => {
  const { entries = {} } = await storage.get("entries");
  if (attempted) entries[drawKey(run.plan)] = true;
  else delete entries[drawKey(run.plan)];
  await storage.set({ entries, run });
};
const finalStates = ["receipt", "stopped", "blocked", "closed"];
let queue = Promise.resolve();
function ordered(fn) {
  const next = queue.then(fn);
  queue = next.catch(() => {});
  return next;
}
function change(run, phase, message) {
  Object.assign(run, { phase, message, quote: null });
  return save(run);
}
async function handle(msg, sender) {
  if (!sender.tab || (sender.frameId != null && sender.frameId !== 0))
    throw Error("Open Trail Permit Companion in its own tab.");
  let run = await persisted();
  if (msg.side === "planner" && sender.url === chrome.runtime.getURL("agent.html")) {
    const owns =
      run?.owner === sender.tab.id &&
      run?.origin === new URL(sender.url).origin;
    if (msg.action === "start") {
      const plan = cleanPlan(msg.data);
      const { entries = {} } = await storage.get("entries");
      if (entries[drawKey(plan)] && (!run || finalStates.includes(run.phase)))
        plan.verifyOnly = true;
      if (run && !finalStates.includes(run.phase)) {
        if (!owns) throw Error("A run is already open in another companion tab.");
        if (JSON.stringify(run.plan) !== JSON.stringify(plan))
          throw Error(
            "Finish the active trip or stop its run before starting another.",
          );
        return publicStatus(run);
      }
      const tab = await chrome.tabs.create({
        url: "about:blank",
        active: false,
      });
      run = {
        id: crypto.randomUUID(),
        owner: sender.tab.id,
        origin: new URL(sender.url).origin,
        tab: tab.id,
        plan,
        historyChecked: false,
        attempted: false,
        phase: "opened",
        message: plan.verifyOnly
          ? "Check your existing entry in your Recreation.gov account."
          : "Check your account for an existing entry in the official tab.",
      };
      await save(run);
      try {
        await chrome.tabs.update(tab.id, {
          url: "https://www.recreation.gov/permits/" + plan.permit,
          active: true,
        });
      } catch {
        await change(run, "closed", "The official tab could not open.");
      }
      return publicStatus(run);
    }
    if (msg.action === "status") return owns ? publicStatus(run) : null;
    if (!owns || run.id !== msg.data?.id)
      throw Error("This run is no longer active.");
    if (msg.action === "focus") {
      await chrome.tabs.update(run.tab, { active: true });
      return publicStatus(run);
    }
    if (msg.action === "stop") {
      if (run.attempted && run.phase !== "receipt")
        throw Error(
          "Submission may already have happened. Check the official application history.",
        );
      await change(run, "stopped", "Run ended.");
      await chrome.tabs.sendMessage(run.tab, { action: "end" }).catch(() => {});
      return publicStatus(run);
    }
    if (msg.action === "approve") {
      if (
        run.phase !== "review" ||
        !run.historyChecked ||
        run.plan.verifyOnly ||
        run.attempted ||
        run.quote?.token !== msg.data.token
      )
        throw Error("The checkout changed. Review it again.");
      const token = run.quote.token;
      run.attempted = true;
      Object.assign(run, {
        phase: "pending",
        message: "Checking the official receipt. Do not submit again.",
        quote: null,
      });
      await saveAttempt(run, true);
      try {
        const result = await chrome.tabs.sendMessage(run.tab, {
          action: "submit",
          id: run.id,
          token,
        });
        if (result?.clicked === false) {
          run.attempted = false;
          Object.assign(run, {
            phase: "form",
            message:
              "Checkout changed before submission. Review it again in the official tab.",
          });
          await saveAttempt(run, false);
        }
      } catch {
        /* The page may navigate before it answers. Keep the attempt locked. */
      }
      return publicStatus(run);
    }
  }
  if (
    msg.side !== "official" ||
    new URL(sender.url).origin !== "https://www.recreation.gov" ||
    sender.tab.id !== run?.tab ||
    finalStates.includes(run.phase)
  )
    return null;
  if (msg.action === "attach")
    return {
      ...publicStatus(run),
      historyChecked: run.historyChecked,
      attempted: run.attempted,
    };
  if (msg.id !== run.id) return null;
  if (msg.action === "history" && !run.plan.verifyOnly && !run.attempted) {
    run.historyChecked = true;
    await change(
      run,
      "form",
      "The companion is helping with matching fields in the official tab.",
    );
  } else if (msg.action === "blocked") {
    await change(
      run,
      "blocked",
      "The operator requested manual access. Continue directly on Recreation.gov.",
    );
  } else if (
    msg.action === "receipt" &&
    run.attempted &&
    !run.plan.verifyOnly
  ) {
    await change(
      run,
      "receipt",
      "The official page shows an application confirmation and a reference number. Keep the receipt in your account.",
    );
  } else if (
    msg.action === "review" &&
    run.historyChecked &&
    !run.plan.verifyOnly &&
    !run.attempted
  ) {
    const q = msg.quote;
    if (
      !Number.isSafeInteger(q?.dueCents) ||
      q.dueCents < 0 ||
      q.dueCents > Math.round(run.plan.budget * 100) ||
      typeof q.award !== "string" ||
      q.award.length > 180 ||
      !q.award ||
      typeof q.token !== "string"
    )
      throw Error("Checkout could not be verified.");
    Object.assign(run, {
      phase: "review",
      message: "The official checkout is ready for your approval.",
      quote: q,
    });
    await save(run);
  } else if (
    msg.action === "manualSubmit" &&
    !run.plan.verifyOnly &&
    !run.attempted
  ) {
    run.attempted = true;
    Object.assign(run, {
      phase: "pending",
      message:
        "Waiting for an official receipt. Check your account before repeating a submission.",
      quote: null,
    });
    await saveAttempt(run, true);
  } else if (
    msg.action === "form" &&
    run.phase === "review" &&
    !run.attempted
  ) {
    await change(
      run,
      "form",
      "The official checkout changed. Review the form in the official tab.",
    );
  }
  return publicStatus(run);
}
chrome.action.onClicked.addListener(() => chrome.runtime.openOptionsPage());
chrome.runtime.onMessage.addListener((message, sender, reply) => {
  ordered(() => handle(message, sender)).then(
    (data) => reply({ data }),
    (e) => reply({ error: e.message }),
  );
  return true;
});
chrome.tabs.onRemoved.addListener((tabId) => {
  void ordered(async () => {
    const run = await persisted();
    if (!run) return;
    if (run.owner === tabId || run.tab === tabId) {
      if (!finalStates.includes(run.phase)) {
        await change(
          run,
          "closed",
          run.attempted
            ? "Tab closed after a submission attempt. Verify your official history before starting another run."
            : "The tab was closed. The run has ended.",
        );
        if (run.tab !== tabId)
          await chrome.tabs
            .sendMessage(run.tab, { action: "end" })
            .catch(() => {});
      }
    }
  });
});
