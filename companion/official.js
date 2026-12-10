// Runs only in the operator tab created for the current plan. All reads use visible controls.
(() => {
  const send = async (action, more = {}) =>
    (
      await chrome.runtime.sendMessage({
        side: "official",
        action,
        id: run?.id,
        ...more,
      })
    )?.data;
  const normal = (text) =>
    String(text || "")
      .toLowerCase()
      .replace(/[’']/g, "")
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
  const shown = (el) =>
    Boolean(
      el.getClientRects().length &&
      getComputedStyle(el).visibility !== "hidden",
    );
  const matchesProgram = (text, hike) =>
    ({
      angels: /angels landing/,
      jmt: /yosemite wilderness|john muir trail/,
      half: /half dome/,
      narrows: /zion narrows|virgin river narrows|the narrows/,
      whitney: /mt whitney|mount whitney/,
      enchant: /enchantment/,
    })[hike].test(normal(text));
  const finalLabel =
    /^(submit (?:lottery )?application|submit lottery entry|pay and submit application)$/i;
  const textOf = (el) => (el?.innerText || el?.value || "").trim();
  function visibleButtons(scope) {
    return [
      ...scope.querySelectorAll("button, input[type=submit], [role=button]"),
    ].filter(
      (el) =>
        shown(el) &&
        !el.disabled &&
        el.getAttribute("aria-disabled") !== "true",
    );
  }
  const formPage = () =>
    new RegExp("^/permits/" + run.plan.permit + "(?:/|$)").test(
      location.pathname,
    );
  const onOtherPermit = () =>
    /^\/permits\/\d+/.test(location.pathname) && !formPage();
  function dateForms(date) {
    const d = new Date(date + "T12:00:00Z");
    return [
      date,
      ...["long", "short", "numeric", "2-digit"].map((month) =>
        d.toLocaleDateString("en-US", {
          year: "numeric",
          month,
          day: month === "2-digit" ? "2-digit" : "numeric",
          timeZone: "UTC",
        }),
      ),
    ].map(normal);
  }
  function setField(el, value) {
    const proto =
      el.tagName === "SELECT"
        ? HTMLSelectElement.prototype
        : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, "value").set.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  }
  const edited = new WeakSet();
  function fillFields() {
    if (
      !formPage() ||
      !run.historyChecked ||
      run.attempted ||
      run.plan.verifyOnly
    )
      return 0;
    const controls = [
      ...document.querySelectorAll(
        "input[type=date], input[type=number], select",
      ),
    ].filter((el) => shown(el) && !el.disabled && !el.readOnly);
    const candidates = [];
    for (const el of controls) {
      const label = normal(
        [...(el.labels || [])].map((l) => l.textContent).join(" ") ||
          el.getAttribute("aria-label"),
      );
      const group = normal(
        el.closest("fieldset")?.querySelector("legend")?.textContent,
      );
      const rankText = label + " " + group;
      const rankMatch =
        rankText.match(/\b(?:choice|preference|rank) (\d{1,2})\b/) ||
        rankText.match(/\b(\d{1,2})(?:st|nd|rd|th) (?:choice|preference)\b/);
      const index = rankMatch ? Number(rankMatch[1]) - 1 : 0;
      const c = run.plan.choices[index];
      let value, key;
      if (
        /^(?:party size|group size|number of (?:hikers|people|participants)|total group size)$/.test(
          label,
        )
      ) {
        value = String(run.plan.party);
        key = "party";
      } else if (
        c &&
        el.type === "date" &&
        /\b(entry date|hike date|start date|hiking date|preferred date|trip date|requested date)\b/.test(
          label,
        )
      ) {
        value = c.date;
        key = "date" + index;
      } else if (
        c &&
        el.tagName === "SELECT" &&
        /\b(time slot|start time|trailhead|entry point|permit zone)\b/.test(
          label,
        )
      ) {
        const options = [...el.options].filter(
          (o) => !o.disabled && normal(o.textContent) === normal(c.option),
        );
        if (options.length === 1) {
          value = options[0].value;
          key = "option" + index;
        }
      }
      if (value == null) continue;
      if (
        el.tagName === "SELECT" &&
        ![...el.options].some((o) => o.value === value && !o.disabled)
      )
        continue;
      candidates.push({ el, value, key });
    }
    let count = 0;
    for (const { el, value, key } of candidates) {
      const defaultParty = key === "party" && el.value === el.defaultValue;
      if (
        edited.has(el) ||
        candidates.filter((x) => x.key === key).length !== 1 ||
        el.value === value ||
        (el.value && el.value !== "0" && !defaultParty)
      )
        continue;
      if (
        el.type === "number" &&
        ((el.max && Number(value) > Number(el.max)) ||
          (el.min && Number(value) < Number(el.min)))
      )
        continue;
      setField(el, value);
      count++;
    }
    return count;
  }
  // Only offer extension approval when the visible checkout independently identifies every ranked row,
  // its order, the party, amount due, and the operator's statement about charges on award.
  function checkout() {
    const main = document.querySelector("main, [role=main]");
    if (!main || onOtherPermit() || !run.historyChecked || run.plan.verifyOnly)
      return null;
    const txt = textOf(main);
    if (
      !matchesProgram(txt, run.plan.hike) ||
      !/review (?:your )?(?:lottery )?application|application (?:review|checkout)/i.test(
        txt,
      ) ||
      /shopping cart|additional items|multiple applications/i.test(txt)
    )
      return null;
    if (
      !new RegExp(
        "(?:group size|party size|number of (?:hikers|people|participants))\\s*[:\\-]?\\s*" +
          run.plan.party +
          "\\b",
        "i",
      ).test(txt)
    )
      return null;
    const rows = [...main.querySelectorAll("li,tr,p,[role=row]")]
      .filter(shown)
      .map((el) => normal(textOf(el)))
      .filter((s) => s.length < 300);
    const choiceRows = rows.filter(
      (s) =>
        /(?:^| )(?:choice|preference|rank) \d{1,2}\b/.test(s) &&
        /\b20\d{2}\b/.test(s),
    );
    if (
      choiceRows.length !== run.plan.choices.length ||
      !run.plan.choices.every((c, i) => {
        const line = " " + choiceRows[i] + " ";
        return (
          new RegExp(" (?:choice|preference|rank) " + (i + 1) + " ").test(
            line,
          ) &&
          dateForms(c.date).some((d) => line.includes(" " + d + " ")) &&
          line.includes(" " + normal(c.option) + " ")
        );
      })
    )
      return null;
    const due = [
      ...txt.matchAll(
        /\b(?:total due (?:today|now)|(?:amount|total) due|due today)\s*[:\-]?\s*(?:USD\s*)?\$\s*(\d+(?:\.\d{2})?)(?![\d.,])/gi,
      ),
    ];
    const awardLines = txt
      .split(/\n/)
      .map((s) => s.trim())
      .filter(
        (s) =>
          s.length <= 180 &&
          /(?:if (?:you are |you.re )?(?:awarded|selected|successful)|upon award)/i.test(
            s,
          ) &&
          /\$\s*\d|no (?:additional )?(?:fee|charge)/i.test(s),
      );
    const buttons = visibleButtons(main).filter((b) =>
      finalLabel.test(textOf(b)),
    );
    if (
      due.length !== 1 ||
      awardLines.length !== 1 ||
      !/(?:automat|will (?:be charged|charge)|on (?:acceptance|accepting)|to (?:accept|claim)|no (?:additional )?(?:fee|charge))/i.test(
        awardLines[0],
      ) ||
      buttons.length !== 1 ||
      /(?:CAD|AUD|NZD|C\$)/.test(txt)
    )
      return null;
    const dueCents = Math.round(Number(due[0][1]) * 100);
    if (
      !Number.isSafeInteger(dueCents) ||
      dueCents > Math.round(run.plan.budget * 100)
    )
      return null;
    return {
      button: buttons[0],
      dueCents,
      award: awardLines[0],
      snapshot: location.href + "\n" + txt,
    };
  }
  let run,
    host,
    root,
    status,
    controls,
    observer,
    timer,
    current,
    last = "",
    ended = false;
  function message(str) {
    if (status.textContent !== str) status.textContent = str;
  }
  function actions(items) {
    controls.replaceChildren();
    for (const [label, fn] of items) {
      const b = document.createElement("button");
      b.textContent = label;
      b.onclick = async (e) => {
        if (e.isTrusted) await fn();
      };
      controls.append(b);
    }
  }
  function end() {
    ended = true;
    observer?.disconnect();
    clearTimeout(timer);
    host?.remove();
    current = null;
  }
  async function inspect() {
    if (ended || !document.body) return;
    const main = document.querySelector("main, [role=main]") || document.body;
    const text = textOf(main);
    if (
      /automated (?:access|requests|traffic) (?:is |are )?(?:prohibited|blocked|denied)|verify (?:that )?you are human|access denied|unusual traffic from your/i.test(
        text,
      )
    ) {
      await send("blocked");
      end();
      return;
    }
    const receipt = [...main.querySelectorAll("h1,h2,[role=heading]")].some(
      (el) =>
        shown(el) &&
        /(?:application (?:submitted|confirmation|received)|lottery entry confirmed)/i.test(
          textOf(el),
        ),
    );
    if (
      !run.plan.verifyOnly &&
      !onOtherPermit() &&
      matchesProgram(text, run.plan.hike) &&
      receipt &&
      /(?:confirmation|application)\s*(?:number|#|id)\s*[:#]?\s*[A-Z\d-]{4,}\b/i.test(
        text,
      ) &&
      run.attempted
    ) {
      await send("receipt");
      end();
      return;
    }
    if (run.attempted) {
      message(
        "Check the official receipt or your application history before taking any further action.",
      );
      actions([]);
      return;
    }
    if (run.plan.verifyOnly) {
      message(
        "This trip already records an entry. Check its status in your account.",
      );
      actions([]);
      return;
    }
    if (!run.historyChecked) {
      message(
        "Check your signed-in account for an existing entry in this draw.",
      );
      actions([
        [
          "I checked. No existing entry.",
          async () => {
            await send("history");
            run.historyChecked = true;
            last = "";
            await inspect();
          },
        ],
      ]);
      return;
    }
    const q = checkout();
    if (q) {
      if (current?.snapshot !== q.snapshot) {
        current = { ...q, token: crypto.randomUUID() };
        await send("review", {
          quote: { dueCents: q.dueCents, award: q.award, token: current.token },
        });
      }
      message(
        "Return to Trail Permit Companion to approve this checkout, or use the official submission button.",
      );
      actions([]);
      return;
    }
    // Also clear a stale approval after a full page navigation.
    if (current || run.phase === "review") {
      current = null;
      run.phase = "form";
      await send("form");
    }
    const count = fillFields();
    if (count)
      last =
        "Filled " + count + " matching " + (count === 1 ? "field." : "fields.");
    message(
      (last ? last + " " : "") +
        "Review the ranked choices, complete any remaining fields, and continue on Recreation.gov. If the companion cannot verify checkout, approve it here.",
    );
    actions([]);
  }
  chrome.runtime.onMessage.addListener((msg, _, reply) => {
    if (msg.action === "end") {
      end();
      reply(true);
      return;
    }
    if (msg.action !== "submit") return;
    const q = !ended && run && !run.attempted && checkout();
    if (
      !q ||
      msg.id !== run.id ||
      current?.token !== msg.token ||
      q.snapshot !== current.snapshot
    ) {
      reply({ clicked: false });
      return;
    }
    run.attempted = true;
    current = null;
    q.button.click();
    reply({ clicked: true });
  });
  async function init() {
    run = await send("attach");
    if (!run?.plan || ended) return;
    host = document.createElement("aside");
    root = host.attachShadow({ mode: "closed" });
    const styles = document.createElement("style");
    styles.textContent =
      ":host{all:initial;position:fixed;right:12px;bottom:12px;z-index:2147483000;font:15px/1.4 system-ui;color:#17392a}details{border:1px solid #92ac94;border-radius:12px;padding:10px 14px;background:#f6f7ed;box-shadow:0 2px 14px #122b2230;max-width:min(340px,76vw);max-height:45vh;overflow:auto}summary{font-weight:700;cursor:pointer}p,ol{margin:.55em 0}li{margin:.2em 0}button{color:white;background:#214d38;border:0;border-radius:6px;padding:7px 10px;cursor:pointer}";
    root.append(styles);
    const details = document.createElement("details");
    details.open = true;
    const summary = document.createElement("summary");
    summary.textContent = "Trail Permit Companion";
    details.append(summary);
    status = document.createElement("p");
    status.setAttribute("role", "status");
    details.append(status);
    const trip = document.createElement("details");
    const label = document.createElement("summary");
    label.textContent =
      "Your " +
      run.plan.choices.length +
      " ranked choices · " +
      run.plan.party +
      " hikers";
    trip.append(label);
    const list = document.createElement("ol");
    for (const c of run.plan.choices) {
      const li = document.createElement("li");
      li.textContent = c.date + " · " + c.option;
      list.append(li);
    }
    trip.append(list);
    details.append(trip);
    controls = document.createElement("div");
    details.append(controls);
    root.append(details);
    document.body.append(host);
    document.addEventListener(
      "input",
      (e) => {
        if (e.isTrusted && e.target instanceof Element) edited.add(e.target);
      },
      true,
    );
    document.addEventListener(
      "click",
      (e) => {
        const b = e.target?.closest?.(
          "button,input[type=submit],[role=button]",
        );
        if (
          e.isTrusted &&
          !ended &&
          !run.attempted &&
          !run.plan.verifyOnly &&
          b &&
          (finalLabel.test(textOf(b)) ||
            (run.historyChecked &&
              /^(?:complete (?:purchase|reservation)|pay now|confirm and pay|place order)$/i.test(
                textOf(b),
              )))
        ) {
          run.attempted = true;
          void send("manualSubmit");
        }
      },
      true,
    );
    observer = new MutationObserver(() => {
      clearTimeout(timer);
      timer = setTimeout(() => void inspect(), 240);
    });
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ["disabled", "aria-disabled", "hidden"],
    });
    await inspect();
  }
  void init();
})();
