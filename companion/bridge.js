// The planner tab can manage its own run. It cannot choose a tab, URL or script.
let gesture;
window.addEventListener(
  "click",
  (event) => {
    if (!event.isTrusted) return;
    const button = event.target?.closest?.("button[data-permit-action]");
    gesture = button
      ? { action: button.dataset.permitAction, at: performance.now() }
      : null;
  },
  true,
);
window.addEventListener("message", async (event) => {
  const msg = event.data;
  if (
    window.top !== window ||
    event.source !== window ||
    event.origin !== location.origin ||
    msg?.channel !== "trail-permit:v1:request"
  )
    return;
  if (
    !["ping", "start", "status", "focus", "approve", "stop"].includes(
      msg.action,
    ) ||
    typeof msg.id !== "string"
  )
    return;
  let answer;
  if (msg.action === "approve" || msg.action === "start") {
    if (gesture?.action !== msg.action || performance.now() - gesture.at > 1200)
      return;
    gesture = null;
  }
  try {
    answer = await chrome.runtime.sendMessage({
      side: "planner",
      action: msg.action,
      data: msg.data,
    });
  } catch {
    answer = { error: "Reload the planner to reconnect the companion." };
  }
  window.postMessage(
    { channel: "trail-permit:v1:response", id: msg.id, answer },
    location.origin,
  );
});
