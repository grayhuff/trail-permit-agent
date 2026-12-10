import test from "node:test";
import assert from "node:assert/strict";
import { HIKES } from "../dist/catalog.js";
import {
  day,
  shift,
  makePlan,
  parsePreferences,
  agencyClock,
  calendarEvents,
  ics,
} from "../dist/engine.js";
import { inferIntents } from "../dist/intent.js";

const clock = "2026-12-10";
const hike = (id) => HIKES.find((h) => h.id === id);
const build = (id, overrides = {}, today = clock, time) =>
  makePlan(
    hike(id),
    {
      start: "2027-04-12",
      end: "2027-04-16",
      party: 2,
      budget: 20,
      notes: "",
      ...overrides,
    },
    undefined,
    today,
    time,
  );
test("Every featured route has official entry links, a group limit, and both outcomes", () => {
  assert.equal(new Set(HIKES.map((h) => h.id)).size, 6);
  for (const h of HIKES) {
    assert.ok(h.official.startsWith("https://www."));
    assert.ok(h.apply.startsWith("https://www.recreation.gov/"));
    assert.ok(h.award && h.backup && h.groupMax && h.choiceMax);
  }
});
test("The Zion closure and start times are enforced", () => {
  assert.throws(
    () => build("angels", { start: "2027-04-19", end: "2027-04-22" }),
    /No date/,
  );
  const p = build("angels", { notes: "We prefer mornings" });
  assert.equal(p.period.opens, "2027-01-01");
  assert.equal(p.ranked.length, 5);
  assert.ok(p.ranked.every((r) => r.option.includes("Before 9")));
});
test("Drafts are constrained to a single lottery and choice limit", () => {
  const p = build("angels");
  assert.equal(p.ranked.length, 7);
  assert.equal(new Set(p.ranked.map((r) => r.date + r.option)).size, 7);
  const weekly = build("jmt", { start: "2027-08-06", end: "2027-08-10" });
  assert.equal(weekly.dates.at(-1), "2027-08-07");
});
test("JMT follows the published calendar and Valley entry", () => {
  const p = build("jmt", {
    start: "2027-08-01",
    end: "2027-08-06",
    notes: "I want the Yosemite Valley start",
  });
  assert.equal(p.period.opens, "2027-02-07");
  assert.equal(p.period.claim, "2027-02-18");
  assert.ok(p.ranked.every((r) => r.option.startsWith("Happy Isles")));
});
test("JMT filters trailhead opening date and maximum reservable places", () => {
  assert.throws(
    () =>
      build("jmt", {
        start: "2027-05-11",
        end: "2027-05-12",
        notes: "Lyell Canyon",
      }),
    /No ranked/,
  );
  assert.throws(
    () =>
      build("jmt", {
        start: "2027-07-14",
        end: "2027-07-14",
        notes: "Happy Isles",
        party: 10,
      }),
    /No ranked/,
  );
  const p = build("jmt", { start: "2027-06-17", end: "2027-06-19" });
  assert.ok(
    p.ranked
      .filter((r) => r.date === "2027-06-17")
      .every((r) => r.option.startsWith("Happy Isles")),
  );
});
test("A Narrows daily draw considers only one travel date and closes at 3 pm Mountain", () => {
  const p = build(
    "narrows",
    { start: "2027-07-10", end: "2027-07-10" },
    "2027-07-08",
    "15:01",
  );
  assert.equal(p.expired, true);
  assert.equal(p.period.opens, "2027-07-08");
  const next = build(
    "narrows",
    { start: "2027-07-10", end: "2027-07-12" },
    "2027-07-08",
    "15:01",
  );
  assert.equal(next.target, "2027-07-11");
});
test("New annual schedules are never silently inferred from a prior year", () => {
  for (const id of ["half", "whitney", "enchant"]) {
    const p = build(id, { start: "2027-07-10", end: "2027-07-15" });
    assert.equal(p.period, null);
    assert.deepEqual(
      calendarEvents(hike(id), p, clock).map((e) => e.title),
      ["Verify season dates"],
    );
  }
});
test("Annual-only date options do not double-count identical hikes", () => {
  for (const id of ["half", "whitney", "enchant"]) {
    const p = build(
      id,
      { start: "2026-07-10", end: "2026-07-15" },
      "2026-01-01",
    );
    assert.equal(new Set(p.ranked.map((r) => r.date)).size, p.ranked.length);
  }
});
test("Out-of-budget parties, bad dates, and excluded weekends cannot submit", () => {
  assert.throws(() => build("angels", { budget: 3 }), /fee/);
  assert.throws(() => build("angels", { party: 7 }), /groups/);
  assert.throws(() => build("angels", { start: "2027-02-30" }), /range/);
  assert.throws(
    () =>
      build("angels", {
        start: "2027-04-10",
        end: "2027-04-11",
        notes: "Weekdays only",
      }),
    /No date/,
  );
});
test("Offline text inference matches supported paraphrases and abstains on unrelated notes", () => {
  assert.equal(inferIntents("at first light").morning, true);
  assert.equal(parsePreferences("after lunch").afternoon, true);
  assert.deepEqual(inferIntents("My jacket is green"), {});
  assert.equal(parsePreferences("avoid mornings").morning, false);
});
test("Only appropriate reminders survive a result", () => {
  const p = build("jmt", { start: "2027-08-01", end: "2027-08-03" });
  p.state = "Awarded";
  const e = calendarEvents(hike("jmt"), p, clock);
  assert.equal(e.length, 1);
  assert.equal(e[0].date, "2027-02-18");
  assert.match(ics(hike("jmt"), p, e), /DTSTART;VALUE=DATE:20270218/);
  p.state = "Missed draw";
  assert.equal(calendarEvents(hike("jmt"), p, clock)[0].date, "2027-07-25");
});
test("Calendar dates survive time zone boundaries and leap days", () => {
  assert.equal(
    agencyClock(hike("narrows"), new Date("2027-07-10T02:00:00Z")).date,
    "2027-07-09",
  );
  assert.equal(shift("2028-03-01", -1), "2028-02-29");
  assert.ok(Number.isNaN(day("2027-02-29")));
});
