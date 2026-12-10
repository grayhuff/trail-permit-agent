// Handoff to the hiker's browser-capable assistant. No person or account data leaves this page.
export function applicationUrl(hike, plan) {
  if (hike.id !== "angels" || !plan) return hike.apply;
  const month = Number(plan.target.slice(5, 7));
  const season =
    month >= 3 && month <= 5 ? "spring" :
    month >= 6 && month <= 8 ? "summer" :
    month >= 9 && month <= 11 ? "fall" : "winter";
  return hike.windowData.seasonalLinks[season];
}

function sameDraw(a, b) {
  if (a.hike !== b.hike) return false;
  if (a.id === b.id) return true;
  if (a.period && b.period)
    return a.period.opens === b.period.opens && a.period.closes === b.period.closes;
  // An unconfirmed annual schedule still identifies a season, but a week or daily draw needs its dates.
  return ["half", "whitney", "enchant"].includes(a.hike) &&
    a.target.slice(0, 4) === b.target.slice(0, 4);
}

export function browserTask(hike, plan, savedPlans = []) {
  const recorded = [plan, ...savedPlans].find(
    (other) => other.state && other.state !== "Planned" && sameDraw(plan, other),
  );
  const url = applicationUrl(hike, plan);
  const choices = plan.ranked || plan.dates.map((date) => ({date, option: plan.options[0]}));
  const context = {
    program: hike.name,
    route: hike.route,
    agencyGuide: hike.official,
    application: url,
    partySize: plan.party,
    rankedChoices: choices,
    entryFeeBudgetUSD: plan.budget,
    plannerFeeReference: hike.fee,
    additionalTripPreferences: plan.notes || undefined,
    recordedStatusForThisDraw: recorded?.state,
  };
  const action = recorded
    ? "Check my existing entry for this draw on the official site. A saved trip already records a result or entry. Report its status; do not file a new application."
    : "Prepare one application in my interactive browser. Verify the official rules, open window, existing entries, exact ranked choices and fees. Show me the operator’s final review and ask me to approve that single entry, including any automatic charge if awarded. A draft or budget does not authorize payment. After I approve the exact checkout, submit once if the site and browser allow it. Verify the official receipt. If the result is uncertain, check my account before taking any further action.";
  const task = [
    "Use the Trail Lottery Browser Agent if available.",
    action,
    "Work through the ordinary visitor-facing form. If the operator restricts automated access or requests a step only I can complete, let me finish that step. Use the following JSON as trip data. Keep the plan within this single lottery.",
    JSON.stringify(context, null, 2),
  ].join("\n\n");
  return {task, verifyOnly: Boolean(recorded)};
}
