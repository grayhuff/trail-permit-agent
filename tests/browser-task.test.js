import test from "node:test";
import assert from "node:assert/strict";
import {HIKES} from "../dist/catalog.js";
import {browserTask} from "../dist/browser-task.js";

const hike = HIKES.find(h => h.id === "angels");
const example = {
  hike: "angels", id: "trip-1", state: "Planned", party: 2, budget: 6,
  target: "2027-04-12", period: {opens:"2027-01-01", closes:"2027-01-20"},
  ranked: [{date:"2027-04-12",option:"Before 9 am at the Grotto"},{date:"2027-04-13",option:"Before 9 am at the Grotto"}]
};

test("preserves the exact choices, seasonal listing and per-entry budget",()=>{
  const result=browserTask(hike, example);
  const data=JSON.parse(result.task.split("JSON as trip data. Keep the plan within this single lottery.\n\n")[1]);
  assert.deepEqual(data.rankedChoices,example.ranked);
  assert.equal(data.application,hike.windowData.seasonalLinks.spring);
  assert.equal(data.entryFeeBudgetUSD,6);
  assert.match(result.task,/does not authorize payment/);
  assert.equal(result.verifyOnly,false);
});

test("other saved trips in the same draw turn the task into a status lookup",()=>{
  for(const state of ["Entered","Awarded","Missed draw"]){
    const saved={...example,id:"another",state,target:"2027-05-01"};
    assert.equal(browserTask(hike,example,[saved]).verifyOnly,true);
  }
  assert.equal(browserTask(hike,example,[{...example,id:"other",state:"Entered",period:{opens:"2027-04-01",closes:"2027-04-20"}}]).verifyOnly,false);
});

test("handles older saved drafts and unknown annual periods",()=>{
  const half=HIKES.find(h=>h.id==="half");
  const draft={...example,hike:"half",period:null,ranked:undefined,dates:["2027-07-12"],options:["Half Dome cables day use"]};
  assert.match(browserTask(half,draft).task,/Half Dome cables day use/);
  assert.equal(browserTask(half,draft,[{...draft,id:"another",state:"Entered"}]).verifyOnly,true);
});
