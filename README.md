# Trail Permit Agent

[Play permit season](https://grayhuff.github.io/trail-permit-agent/dist/)

Choose a hike and press **Play permit season**. A five-scene replay follows a party from the trailhead to the lottery desk and a sealed result envelope. Open it yourself or let the film play. Try the other ending to see what the agent does after a missed draw. Sound is opt-in. Results in the replay are illustrative.

## Plan a real trip

Choose dates, party size, an application-fee budget and optional preferences. The planner ranks eligible combinations, prepares one application at a time and links to the official application. A Yosemite Valley start prefers Happy Isles. A top-down Narrows day trip uses the two-day lottery. **Play my trip’s demo** loads your own draft into the replay.

Choose **Use browser agent** on a draft or saved trip. Copy the task into a ChatGPT Work conversation with interactive browser access. It carries the official listing, ranked entries, party size and entry-fee budget. The assistant checks the live form and application history and presents the exact checkout for approval. An existing recorded entry generates a status lookup. The public planner sends the trip to the clipboard only when you press **Copy trip task**.

The filing step runs in the connected assistant’s browser. It depends on the operator allowing the interaction, an open application window, sign-in and any transaction confirmation the browser requires. Recreation.gov describes countermeasures for automated bookings, including some individual bookings. A site denial ends automated interaction. A receipt or matching official history record establishes that an application was filed. [Recreation.gov FAQ](https://www.recreation.gov/faq)

Save drafts in your browser and mark each as entered, awarded or missed once you hear from the operator. Export dated reminders to your calendar. After recording a result, export the updated reminders and remove any obsolete events from your calendar. A season with unpublished dates offers a reminder to check the official listing. Agency cutoffs are in the permit program’s local time.

| Route | Permit covered |
| --- | --- |
| Angels Landing | Zion seasonal advanced lottery, with a day-before fallback |
| John Muir Trail | Southbound from Yosemite via a Donohue Pass eligible trailhead |
| Half Dome | Preseason cables day-hike lottery |
| The Narrows | Top-down day hike from Chamberlain’s Ranch, last-minute lottery |
| Mount Whitney | Overnight Mt. Whitney Trail entry from Whitney Portal |
| The Enchantments | Overnight Core Enchantment Zone entry |

## How the agent works

1. The browser interprets preferences using six intent slots, phrase rules and a small nearest-example classifier with inverse-document-frequency weighting. Unsupported notes are retained for the hiker to review. Dates, group size and budget have explicit form fields.
2. The planning engine applies published seasons, closures, party limits, trailhead availability, fee limits and ranked-choice caps. It selects one lottery window for the draft. Published yearly periods and standing rolling rules are kept separate.
3. The trip record drives the next action and reminder calendar. Filing happens on the official site. The hosted demo uses no account, payment service, credentials, analytics or external model. The simulation and saved trips have separate state.
4. An optional locally hosted language model can interpret the same fields. Its output must pass a six-boolean schema before the rules engine receives it.

The catalog was reviewed on December 10, 2026. The guide links to the park and Recreation.gov. Published 2027 schedules are included where verified. The replay also uses explicitly dated earlier seasons to demonstrate programs without a confirmed future date table. Check the official listing for changes in rules and conditions. The app does not monitor your email or send background messages. Calendar alerts run in the calendar app after import.

## Run locally

Python 3.10 or later can serve the project without additional packages. Open the address printed in the terminal.

```sh
python3 local_agent.py
```

To use a model you already have installed in Ollama, start Ollama and pass the local model name, for example:

```sh
python3 local_agent.py --model qwen2.5:3b
```

The optional service listens on loopback. If Ollama is unavailable or returns an invalid response, the built-in parser handles the note. The interface identifies which interpreter handled a draft.

## Verify

```sh
npm test
python3 -m unittest discover -s tests -p 'test_*.py'
```

The JavaScript suite uses Node 20 or later. No npm install or build step is required.

## Source

- `dist/catalog.js` contains agency URLs, verified periods and qualifications for all six routes.
- `dist/intent.js` and `dist/engine.js` handle preference inference, eligibility, calendar arithmetic and exports.
- `dist/app.js` manages saved trip state, the five-scene replay and generated sound.
- `local_agent.py` serves the app and validates optional local model output.
- Photo authors, licenses, original sources and modifications are listed in [photography credits](dist/credits.json) and available inside the app. Bundled font licenses are in [dist/fonts](dist/fonts).
