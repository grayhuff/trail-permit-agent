const permits = {
  angels: ["4675310", "4675324", "4675325", "4675326"],
  jmt: ["445859"],
  half: ["234652"],
  narrows: ["4251918"],
  whitney: ["445860"],
  enchant: ["233273"],
};
export function plannerPage(raw) {
  const url = new URL(raw);
  return (
    url.origin === "https://trail-permit-agent.huffuufffgir4.chatgpt.site" ||
    (url.origin === "https://grayhuff.github.io" &&
      url.pathname.startsWith("/trail-permit-agent/dist/")) ||
    ["http://localhost:8765", "http://127.0.0.1:8765"].includes(url.origin)
  );
}
export function cleanPlan(p) {
  const limits = {
    angels: [6, 7],
    jmt: [15, 8],
    half: [6, 7],
    narrows: [12, 1],
    whitney: [15, 11],
    enchant: [8, 3],
  };
  if (
    !p ||
    !Object.hasOwn(permits, p.hike) ||
    !permits[p.hike].includes(p.permit)
  )
    throw Error("Unknown permit program.");
  const [maxParty, maxRanks] = limits[p.hike];
  if (
    !Number.isInteger(p.party) ||
    p.party < 1 ||
    p.party > maxParty ||
    !Number.isFinite(p.budget) ||
    p.budget < 0 ||
    p.budget > 999 ||
    !Array.isArray(p.choices) ||
    !p.choices.length ||
    p.choices.length > maxRanks
  )
    throw Error("Invalid trip details. Prepare a new plan.");
  if (
    typeof p.draw !== "string" ||
    !/^(?:\d{4}|\d{4}-\d{2}-\d{2}(?:\/\d{4}-\d{2}-\d{2})?)$/.test(p.draw)
  )
    throw Error("Invalid application window.");
  const choices = p.choices.map((c) => {
    if (
      typeof c?.option !== "string" ||
      !c.option.length ||
      c.option.length > 160 ||
      !/^\d{4}-\d{2}-\d{2}$/.test(c.date) ||
      !Number.isFinite(Date.parse(c.date)) ||
      new Date(c.date).toISOString().slice(0, 10) !== c.date
    )
      throw Error("Invalid ranked choice.");
    return { date: c.date, option: c.option };
  });
  return {
    hike: p.hike,
    draw: p.draw,
    permit: p.permit,
    party: p.party,
    budget: p.budget,
    choices,
    verifyOnly: p.verifyOnly === true,
  };
}
