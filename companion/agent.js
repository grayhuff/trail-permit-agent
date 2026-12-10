import { HIKES } from "./shared/catalog.js";
import { makePlan, agencyClock, shift } from "./shared/engine.js";
import {
  runPlan,
  runWindow,
  activeRun,
  closeRunner,
  showRunner,
} from "./shared/runner.js";

const field = (id) => document.getElementById(id);
const form = field("trip");
const output = field("run");
const error = field("error");
const selectedHike = () =>
  HIKES.find((hike) => hike.id === field("hike").value);
for (const hike of HIKES) field("hike").add(new Option(hike.name, hike.id));

function defaults() {
  const hike = selectedHike();
  const { date } = agencyClock(hike);
  const summer = date.slice(0, 4) + "-07-14";
  const upcoming = hike.periods?.find((p) => p.opens >= date && p.end > date);
  const target = upcoming
    ? upcoming.start
    : summer >= date
      ? summer
      : Number(date.slice(0, 4)) + 1 + "-07-14";
  field("start").min = field("end").min = date;
  field("start").value = target < date ? date : target;
  field("end").value = shift(field("start").value, 2);
  field("party").max = hike.groupMax;
  field("party").value = Math.min(
    Number(field("party").value) || 2,
    hike.groupMax,
  );
}
function editTrip() {
  closeRunner();
  output.replaceChildren();
  form.hidden = false;
  field("hike").focus();
}
function display(hike, plan, windowInfo, resumed) {
  form.hidden = true;
  error.textContent = "";
  showRunner({
    body: output,
    hike,
    plan,
    windowInfo,
    resumed,
    onBack: editTrip,
    listing: "https://www.recreation.gov/permits/" + plan.permit,
  });
}
field("hike").addEventListener("change", defaults);
defaults();
form.addEventListener("submit", (event) => {
  event.preventDefault();
  try {
    const hike = selectedHike();
    const draft = makePlan(hike, {
      start: field("start").value,
      end: field("end").value,
      party: field("party").valueAsNumber,
      budget: field("budget").valueAsNumber,
      notes: field("notes").value.trim(),
    });
    if (field("lookup").checked) draft.state = "Entered";
    display(hike, runPlan(hike, draft, []), runWindow(hike, draft));
  } catch (e) {
    error.textContent = e.message;
  }
});
try {
  const current = await activeRun();
  if (current)
    display(
      HIKES.find((h) => h.id === current.plan.hike),
      current.plan,
      null,
      current,
    );
} catch (e) {
  error.textContent = e.message;
}
