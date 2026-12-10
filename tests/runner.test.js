import test from "node:test";
import assert from "node:assert/strict";
import { HIKES } from "../dist/catalog.js";
import { runWindow, runPlan } from "../dist/runner.js";
import { cleanPlan } from "../companion/policy.js";
const angels = HIKES[0];
const draft = {
  hike: "angels",
  id: "trip",
  target: "2027-03-12",
  period: { opens: "2027-01-01", closes: "2027-01-20" },
  party: 2,
  budget: 6,
  ranked: [{ date: "2027-03-12", option: "Before 9 am at the Grotto" }],
};
const plan = runPlan(angels, draft, []);
test("uses agency-local opening and closing times and handles unconfirmed years", () => {
  assert.equal(
    runWindow(angels, draft, { date: "2027-01-01", time: "07:59" }).state,
    "early",
  );
  assert.equal(
    runWindow(angels, draft, { date: "2027-01-01", time: "08:00" }).state,
    "open",
  );
  assert.equal(
    runWindow(angels, draft, { date: "2027-01-21", time: "00:00" }).state,
    "closed",
  );
  assert.equal(runWindow(angels, { ...draft, period: null }).state, "unknown");
});
test("companion accepts each planner program and rejects foreign permits", () => {
  for (const hike of HIKES) {
    const result = runPlan(hike, { ...draft, hike: hike.id }, []);
    assert.deepEqual(cleanPlan(result), result);
  }
  assert.equal(
    runPlan(angels, { ...draft, state: "Entered" }, []).verifyOnly,
    true,
  );
  assert.throws(() => cleanPlan({ ...plan, permit: "anything" }));
  assert.throws(() =>
    cleanPlan({ ...plan, choices: [{ date: "2027-02-30", option: "test" }] }),
  );
});
async function worker() {
  const db = {},
    sent = [];
  let toolbar,
    opened = 0,
    onMessage,
    handleRemoval,
    sendResult = { clicked: true };
  globalThis.chrome = {
    storage: {
      session: {
        get: async (key) => ({ [key]: structuredClone(db[key]) }),
        set: async (values) => Object.assign(db, structuredClone(values)),
      },
    },
    tabs: {
      create: async () => ({ id: 20 }),
      update: async () => {},
      sendMessage: async (id, message) => {
        sent.push(message);
        if (sendResult instanceof Error) throw sendResult;
        return sendResult;
      },
      onRemoved: { addListener: (f) => (handleRemoval = f) },
    },
    action: { onClicked: { addListener: (f) => (toolbar = f) } },
    runtime: {
      getURL: (path) => "chrome-extension://test/" + path,
      openOptionsPage: async () => opened++,
      onMessage: { addListener: (f) => (onMessage = f) },
    },
  };
  await import("../companion/worker.js?test=" + crypto.randomUUID());
  const emit = (
    side,
    action,
    extra = {},
    tabId = side === "planner" ? 10 : 20,
    url,
  ) =>
    new Promise((resolve) =>
      onMessage(
        { side, action, ...extra },
        {
          frameId: 0,
          tab: { id: tabId },
          url:
            url ??
            (side === "planner"
              ? "chrome-extension://test/agent.html"
              : "https://www.recreation.gov/permits/4675310"),
        },
        resolve,
      ),
    );
  return {
    db,
    sent,
    toolbar: async () => {
      await toolbar();
      return opened;
    },
    emit,
    close: (id) => handleRemoval(id),
    simulate: (v) => (sendResult = v),
  };
}
async function ready(w) {
  const { data: r } = await w.emit("planner", "start", { data: plan });
  await w.emit("official", "history", { id: r.id });
  const quote = {
    dueCents: 600,
    award: "Automatically charged $3 per hiker if awarded.",
    token: "quote-1",
  };
  await w.emit("official", "review", { id: r.id, quote });
  return { id: r.id, quote };
}
test("requires the paired tab, exact review and one approval, then records the official receipt", async () => {
  const w = await worker(),
    { id, quote } = await ready(w);
  assert.equal((await w.emit("planner", "status", {}, 11)).data, null);
  assert.match(
    (await w.emit("planner", "approve", { data: { id, token: "stale" } }))
      .error,
    /changed/,
  );
  const approvals = await Promise.all(
    [1, 2].map(() =>
      w.emit("planner", "approve", { data: { id, token: quote.token } }),
    ),
  );
  assert.equal(w.sent.filter((m) => m.action === "submit").length, 1);
  assert.equal(approvals.filter((x) => x.error).length, 1);
  assert.equal(
    (await w.emit("official", "receipt", { id })).data.phase,
    "receipt",
  );
  const next = (await w.emit("planner", "start", { data: plan })).data;
  assert.equal(next.plan.verifyOnly, true);
});
test("a failed pre-click recheck requires fresh approval and a lost reply locks further attempts", async () => {
  const w = await worker(),
    { id, quote } = await ready(w);
  w.simulate({ clicked: false });
  assert.equal(
    (await w.emit("planner", "approve", { data: { id, token: quote.token } }))
      .data.phase,
    "form",
  );
  assert.match(
    (
      await w.emit("official", "review", {
        id,
        quote: { ...quote, dueCents: 601 },
      })
    ).error,
    /verified/,
  );
  quote.token = "new-review";
  await w.emit("official", "review", { id, quote });
  w.simulate(Error("Navigation"));
  assert.equal(
    (await w.emit("planner", "approve", { data: { id, token: quote.token } }))
      .data.phase,
    "pending",
  );
  assert.ok(
    (await w.emit("planner", "approve", { data: { id, token: quote.token } }))
      .error,
  );
  w.close(20);
  await w.emit("planner", "status");
  assert.equal(
    (await w.emit("planner", "start", { data: plan })).data.plan.verifyOnly,
    true,
  );
});
test("blocks early receipts, denied pages and read-only trips", async () => {
  const w = await worker();
  let { data: r } = await w.emit("planner", "start", {
    data: { ...plan, verifyOnly: true },
  });
  await w.emit("official", "history", { id: r.id });
  await w.emit("official", "receipt", { id: r.id });
  assert.equal(w.db.run.phase, "opened");
  await w.emit("official", "blocked", { id: r.id });
  assert.equal(w.db.run.phase, "blocked");
  assert.equal((await w.emit("official", "attach")).data, null);
});

test("toolbar opens the standalone agent and only its own page can start an entry", async () => {
  const w = await worker();
  assert.equal(await w.toolbar(), 1);
  const denied = await w.emit(
    "planner",
    "start",
    { data: plan },
    10,
    "https://grayhuff.github.io/trail-permit-agent/dist/",
  );
  assert.equal(denied.data, null);
  assert.equal(w.db.run, undefined);
  assert.equal(
    (await w.emit("planner", "start", { data: plan })).data.phase,
    "opened",
  );
});
