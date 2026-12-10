import { inferIntents } from "./intent.js";
// Portable planning core. Calendar arithmetic uses UTC as a date-only representation.
export const DAY = 86400000;
export function day(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return NaN;
  const t = Date.parse(s + "T12:00:00Z");
  return Number.isFinite(t) && iso(t) === s ? t : NaN;
}
export function iso(t) {
  return new Date(t).toISOString().slice(0, 10);
}
export function shift(s, n) {
  return iso(day(s) + n * DAY);
}
export const pretty = (s) =>
  new Date(day(s)).toLocaleDateString("en-US", {
    timeZone: "UTC",
    month: "short",
    day: "numeric",
    year: "numeric",
  });
const patterns = {
  weekdays:
    /\b(weekdays? only|only weekdays?|no weekends?|avoid weekends?|monday (?:through|to) friday)\b/i,
  weekends:
    /\b(weekends? only|only weekends?|saturdays? and sundays? only|no weekdays?)\b/i,
  morning: /\b(mornings?|early start|before (?:9|nine))\b/i,
  afternoon: /\b(afternoons?|after lunch|after noon)\b/i,
  valley: /\b(yosemite valley|happy isles|full jmt)\b/i,
  lyell: /\b(lyell canyon|tuolumne meadows)\b/i,
};
export function parsePreferences(notes = "") {
  const tags = Object.fromEntries(
    Object.entries(patterns).map(([key, p]) => [key, p.test(notes)]),
  );
  const learned = inferIntents(notes);
  for (const pair of [
    ["weekdays", "weekends"],
    ["morning", "afternoon"],
    ["valley", "lyell"],
  ]) {
    if (!pair.some((k) => tags[k]))
      for (const key of pair) if (learned[key]) tags[key] = true;
  }
  // A negated time or entry point must never become the first choice.
  const neg = (word) =>
    new RegExp(
      "(?:no|avoid|skip|except|cannot do|can.t do|don.t want)\\s+(?:the\\s+)?(?:" +
        word +
        ")",
      "i",
    ).test(notes);
  if (neg("mornings?|early starts?")) {
    tags.morning = false;
    tags.afternoon = true;
  }
  if (neg("afternoons?")) {
    tags.afternoon = false;
    tags.morning = true;
  }
  if (neg("yosemite valley|happy isles")) {
    tags.valley = false;
    tags.lyell = true;
  }
  if (neg("lyell canyon|tuolumne meadows")) {
    tags.lyell = false;
    tags.valley = true;
  }
  return tags;
}
function periodFor(hike, date) {
  const published = hike.periods?.find((p) => p.start <= date && date <= p.end);
  if (published) return published;
  if (hike.id === "narrows") {
    const application = shift(date, -2);
    return {
      start: date,
      end: date,
      opens: application,
      closes: application,
      result: application,
      rolling: true,
    };
  }
  return null;
}
export function agencyClock(hike, now = new Date()) {
  const fmt = new Intl.DateTimeFormat("sv-SE", {
    timeZone: hike.windowData.zone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  const [date, time] = fmt.format(now).split(" ");
  return { date, time };
}
export function makePlan(hike, input, enriched, today, localTime) {
  if (today === undefined) {
    const clock = agencyClock(hike);
    today = clock.date;
    localTime = clock.time;
  }
  const closed = (p) =>
    Boolean(
      p &&
        (p.closes < today ||
          (p.closes === today &&
            localTime &&
            hike.windowData.closesAt &&
            localTime > hike.windowData.closesAt)),
    );
  const { start, end, party, budget, notes = "" } = input;
  const days = (day(end) - day(start)) / DAY;
  if (!Number.isFinite(days) || days < 0 || days > 60)
    throw Error("Choose a date range from one to 61 days.");
  if (start < today) throw Error("Choose today or a future hiking date.");
  if (!Number.isInteger(party) || party < 1 || party > hike.groupMax)
    throw Error(
      "This route supports groups of 1–" + hike.groupMax + " for this entry.",
    );
  if (!Number.isFinite(budget) || budget < 0)
    throw Error("Enter a nonnegative application budget.");
  if (hike.entryFee != null && budget < hike.entryFee)
    throw Error(
      "The $" +
        hike.entryFee +
        " application fee is above your $" +
        budget +
        " entry budget.",
    );
  const tags = enriched || parsePreferences(notes);
  if (tags.weekdays && tags.weekends)
    throw Error(
      "Your weekday-only and weekend-only preferences conflict. Choose one.",
    );
  const dates = [];
  for (let t = day(start); t <= day(end); t += DAY) {
    const date = iso(t),
      weekday = new Date(t).getUTCDay(),
      weekend = weekday === 0 || weekday === 6;
    if ((tags.weekdays && weekend) || (tags.weekends && !weekend)) continue;
    if (
      hike.windowData?.excluded?.some((p) => date >= p.start && date <= p.end)
    )
      continue;
    if (
      hike.id === "half" &&
      ![4, 5, 6, 7, 8, 9].includes(new Date(t).getUTCMonth())
    )
      continue;
    if (
      hike.id === "enchant" &&
      (date.slice(5) < "05-15" || date.slice(5) > "10-31")
    )
      continue;
    if (
      hike.id === "whitney" &&
      (date.slice(5) < "05-01" || date.slice(5) > "11-01")
    )
      continue;
    dates.push(date);
  }
  if (!dates.length)
    throw Error(
      "No date in that range fits this permit season and your preferences. Try another range.",
    );
  let options = [...(hike.choices || [])];
  if (hike.id === "jmt" && (tags.valley || tags.lyell)) {
    const chosen = options.filter((o) =>
      (tags.valley ? /Happy Isles/i : /Lyell Canyon/i).test(o),
    );
    if (chosen.length) options = chosen;
  }
  if (hike.id === "angels" && (tags.morning || tags.afternoon)) {
    const wanted = options.filter((o) =>
      (tags.morning
        ? /before 9|early|morning/i
        : /after 12|after noon|afternoon/i
      ).test(o),
    );
    if (wanted.length) options = wanted;
  }
  const recordedHeads = hike.windowData?.trailheadPeriods || [];
  function dateOptions(date) {
    if (!recordedHeads.some((r) => r.start.slice(0, 4) === date.slice(0, 4)))
      return options;
    return options.filter((o) =>
      recordedHeads.some(
        (r) =>
          hike.choices[r.choice] === o &&
          r.start <= date &&
          date <= r.end &&
          party <= r.weeklyQuota,
      ),
    );
  }
  const eligibleDates = dates.filter((d) => dateOptions(d).length > 0);
  if (!eligibleDates.length)
    throw Error(
      "No ranked trailhead can accept this group on those dates in the published lottery. Try another trailhead, group size, or date range.",
    );
  const availableDates = eligibleDates.filter((d) => {
    const p = periodFor(hike, d);
    return p && !closed(p);
  });
  const target = availableDates[0] || eligibleDates[0],
    period = periodFor(hike, target);
  const expired = closed(period);
  const rankedDates = period
    ? eligibleDates.filter((d) => d >= period.start && d <= period.end)
    : eligibleDates;
  const ranked = [];
  for (const date of rankedDates) {
    const choices = ["half", "whitney", "enchant"].includes(hike.id)
      ? [
          hike.id === "half"
            ? "Half Dome cables day use"
            : hike.id === "whitney"
              ? "Mt. Whitney Trail overnight"
              : "Core Enchantment Zone overnight",
        ]
      : dateOptions(date);
    for (const option of choices) {
      if (ranked.length < (hike.choiceMax || 1)) ranked.push({ date, option });
    }
  }
  return {
    ranked,
    hike: hike.id,
    start,
    end,
    party,
    budget,
    notes,
    tags,
    target,
    options,
    dates: rankedDates.slice(0, hike.choiceMax || 1),
    period,
    expired,
    calendarReady: Boolean(period && !expired),
    state: "Planned",
    id: [hike.id, start, end, party].join("|"),
  };
}
export const actionFor = (hike, plan) =>
  plan.state === "Awarded"
    ? hike.award
    : plan.state === "Missed draw" || plan.expired
      ? hike.backup
      : plan.state === "Entered"
        ? "Watch for the official result and record it here."
        : plan.period
          ? "Review the ranked choices and complete the entry on the official site."
          : "Check the official page for this season’s dates before entering.";
export function calendarEvents(hike, plan, today = agencyClock(hike).date) {
  const p = plan.period,
    events = [];
  const add = (date, title, note) => {
    if (date && date >= today) events.push({ date, title, note });
  };
  if (
    plan.state === "Missed draw" ||
    (p && p.closes < today && plan.state === "Planned")
  ) {
    const offset = { angels: 1, half: 2, jmt: 7, narrows: 1 }[hike.id];
    if (offset)
      add(shift(plan.target, -offset), "Check backup opportunity", hike.backup);
    else if (p?.release) add(p.release, "Check released permits", hike.backup);
    return events;
  }
  if (!p) {
    if (plan.state === "Planned")
      add(today, "Verify season dates", hike.confirmedSeason);
    return events;
  }
  if (plan.state === "Planned" && !plan.expired) {
    add(p.opens, "Lottery opens", hike.windowDetail);
    if (p.closes !== p.opens)
      add(p.closes, "Application closing day", hike.windowDetail);
  }
  if (["Planned", "Entered"].includes(plan.state))
    add(p.result, "Check lottery result", hike.official);
  if (plan.state === "Awarded") add(p.claim, "Claim deadline", hike.award);
  return events;
}
export function ics(hike, plan, events) {
  const esc = (v) =>
    String(v)
      .replace(/\\/g, "\\\\")
      .replace(/\n/g, "\\n")
      .replace(/[,;]/g, "\\$&");
  const stamp = new Date()
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}/, "");
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Trail Permit Agent//Calendar 1//EN",
    "CALSCALE:GREGORIAN",
  ];
  for (const e of events)
    lines.push(
      "BEGIN:VEVENT",
      "UID:" +
        encodeURIComponent(plan.id + "|" + e.title + "|" + e.date) +
        "@trailpermitagent",
      "DTSTAMP:" + stamp,
      "DTSTART;VALUE=DATE:" + e.date.replaceAll("-", ""),
      "DTEND;VALUE=DATE:" + shift(e.date, 1).replaceAll("-", ""),
      "SUMMARY:" + esc(hike.name + " · " + e.title),
      "DESCRIPTION:" +
        esc(
          e.note +
            " Check the exact park-local cutoff on the official page. " +
            hike.official,
        ),
      "BEGIN:VALARM",
      "TRIGGER:PT0M",
      "ACTION:DISPLAY",
      "DESCRIPTION:" + esc(e.title),
      "END:VALARM",
      "END:VEVENT",
    );
  lines.push("END:VCALENDAR");
  return (
    lines
      .map((line) => {
        let out = "",
          count = 0;
        for (const c of line) {
          const n = new TextEncoder().encode(c).length;
          if (count + n > 73) {
            out += "\r\n ";
            count = 1;
          }
          out += c;
          count += n;
        }
        return out;
      })
      .join("\r\n") + "\r\n"
  );
}
