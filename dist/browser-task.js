export function applicationUrl(hike, plan) {
  if (hike.id !== "angels" || !plan) return hike.apply;
  const month = Number(plan.target.slice(5, 7));
  const season =
    month >= 3 && month <= 5
      ? "spring"
      : month >= 6 && month <= 8
        ? "summer"
        : month >= 9 && month <= 11
          ? "fall"
          : "winter";
  return hike.windowData.seasonalLinks[season];
}

function sameDraw(a, b) {
  if (a.hike !== b.hike) return false;
  if (a.id === b.id) return true;
  if (a.period && b.period)
    return (
      a.period.opens === b.period.opens && a.period.closes === b.period.closes
    );
  // An unconfirmed annual schedule still identifies a season, but a week or daily draw needs its dates.
  return (
    ["half", "whitney", "enchant"].includes(a.hike) &&
    a.target.slice(0, 4) === b.target.slice(0, 4)
  );
}

export function hasRecordedEntry(plan, savedPlans = []) {
  return [plan, ...savedPlans].some(
    (other) =>
      other.state && other.state !== "Planned" && sameDraw(plan, other),
  );
}
