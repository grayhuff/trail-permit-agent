import test from "node:test";
import assert from "node:assert/strict";
import { HIKES } from "../dist/catalog.js";
import { applicationUrl, hasRecordedEntry } from "../dist/browser-task.js";
import { runPlan } from "../dist/runner.js";

const hike = HIKES.find((h) => h.id === "angels");
const example = {
  hike: "angels",
  id: "trip-1",
  state: "Planned",
  party: 2,
  budget: 6,
  target: "2027-04-12",
  period: { opens: "2027-01-01", closes: "2027-01-20" },
  ranked: [
    { date: "2027-04-12", option: "Before 9 am at the Grotto" },
    { date: "2027-04-13", option: "Before 9 am at the Grotto" },
  ],
};

test("preserves the exact choices, seasonal listing and per-entry budget", () => {
  const data = runPlan(hike, example, []);
  assert.deepEqual(data.choices, example.ranked);
  assert.equal(
    applicationUrl(hike, example),
    hike.windowData.seasonalLinks.spring,
  );
  assert.equal(data.budget, 6);
  assert.equal(data.verifyOnly, false);
});

test("other saved trips in the same draw turn the task into a status lookup", () => {
  for (const state of ["Entered", "Awarded", "Missed draw"]) {
    const saved = { ...example, id: "another", state, target: "2027-05-01" };
    assert.equal(hasRecordedEntry(example, [saved]), true);
  }
  assert.equal(
    hasRecordedEntry(example, [
      {
        ...example,
        id: "other",
        state: "Entered",
        period: { opens: "2027-04-01", closes: "2027-04-20" },
      },
    ]),
    false,
  );
});

test("handles older saved drafts and unknown annual periods", () => {
  const half = HIKES.find((h) => h.id === "half");
  const draft = {
    ...example,
    hike: "half",
    period: null,
    ranked: undefined,
    dates: ["2027-07-12"],
    options: ["Half Dome cables day use"],
  };
  assert.equal(
    runPlan(half, draft, []).choices[0].option,
    "Half Dome cables day use",
  );
  assert.equal(
    hasRecordedEntry(draft, [{ ...draft, id: "another", state: "Entered" }]),
    true,
  );
});
