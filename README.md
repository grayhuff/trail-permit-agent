# Trail Permit Agent

**[Open the live Trail Permit Planner](https://grayhuff.github.io/trail-permit-agent/)**

Pick one of six Western hikes, check its permit rules, and apply on Recreation.gov. To run the agent in your own browser, [download the Chrome extension](https://grayhuff.github.io/trail-permit-agent/dist/trail-permit-companion.zip).

## Apply manually

Choose a hike and select **Apply on Recreation.gov**. To compare dates first, enter your group size, dates and budget and choose **Prepare my plan**. The draft ranks eligible choices and links to the permit listing for that trip.

## Run the Chrome extension

Download **Trail Permit Companion** from the website’s **Chrome extension** section. Unzip it, open `chrome://extensions`, enable **Developer mode**, and select **Load unpacked**. Choose the extracted folder that contains `manifest.json`.

Open **Trail Permit Companion** from Chrome’s Extensions menu or its toolbar icon. The agent opens in its own tab. Choose a hike and dates, select **Review trip**, then **Start live run** when the application window permits. Use **Check an existing entry** for a status lookup. You can close the website and run the extension independently.

The agent opens the official listing in your browser. After you check your signed-in account for a previous entry, it fills matching fields as you advance the form. When it recognizes the exact dates, party size, current fee and award-charge terms, you can approve one submission from the extension. If checkout has an unfamiliar layout, finish on Recreation.gov. Following an uncertain submission, check application history before retrying. [Recreation.gov FAQ](https://www.recreation.gov/faq)

## Track a manual application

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
3. The trip record drives the next action and reminder calendar. Filing happens on the official site. The manual planner keeps saved trips in this browser. The extension uses your separate Recreation.gov tab for filing.
4. An optional locally hosted language model can interpret the same fields. Its output must pass a six-boolean schema before the rules engine receives it.

The catalog was reviewed on December 10, 2026. The guide links to the park and Recreation.gov. Published 2027 schedules are included where verified. Check the official listing for changes in rules and conditions. The app does not monitor your email or send background messages. Calendar alerts run in the calendar app after import.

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
- `dist/app.js` handles the manual planner and saved trip state.
- `companion/` contains the standalone Chrome extension. Run `python3 scripts/package_companion.py` to rebuild the downloadable ZIP with the shared planning modules.
- `local_agent.py` serves the app and validates optional local model output.
- Photo authors, licenses, original sources and modifications are listed in [photography credits](dist/credits.json) and available inside the app. Bundled font licenses are in [dist/fonts](dist/fonts).
