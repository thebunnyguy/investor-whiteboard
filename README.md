# Investor Whiteboard

Name a company. Claude Code or Codex draws it on a whiteboard in your browser while it works, as six flowchart maps you can click through:

| Map | The question it answers |
|---|---|
| Business | What does it sell, and who buys it? |
| Money flow | For every 100 of sales, where does the money come from and go? |
| Supply chain | What has to arrive, and from whom, before the product reaches the buyer? |
| Technology | What know-how makes it work, and how hard is that to copy? |
| Competition | Who else wants the same buyers, and what keeps them out? |
| Thesis | What would have to be true for this to be a good business to own, and what would break it? |

Boxes appear one at a time and each link is drawn from one box to the next. Every map has **Walk me through it**, a step-by-step explanation in plain words that highlights what it is talking about. Click any box for what it is, why it matters and where the figure comes from.

Up to six more maps are drawn by the whiteboard itself, from the numbers and records it keeps. They cover what today's price expects, where the cash goes, what management promised and what is outside the company's control.

Once the six maps are drawn, the board is yours to work on:

- **Ask on the board.** Click a box or a link and type your question in the box at the bottom. The answer is pinned to the board next to what you asked about, with an example chosen for you. If the map was wrong or missing something, it is corrected in place.
- **Small changes stay small.** An edit touches only the boxes and links it has to. Everything else stays where you last saw it, and what is new is marked.
- **Nothing is lost.** Every change keeps the map it replaced. **Undo** goes back one change; **History** puts any earlier version back.
- **It checks itself.** Figures that disagree between maps, money that doesn't add up, facts resting on old documents, and anything not confirmed are shown under **Checks**. There is nothing to approve.
- **New results are reconciled, not redrawn.** When the company reports again, the assistant updates what the new document changes and tells you, in a line or two, what is materially different. Each figure remembers what it said before.
- **Your view stays yours.** Tell it what you think ("I think margins will fall because of Chinese competition") and that becomes its own box, in your words. Later research is set beside it and never written over it; if the evidence goes against it, you are told so plainly.

## The whiteboard's own sums

The assistant puts figures into a **numbers table**, each with its unit, period and source. The whiteboard, not the assistant, does the arithmetic. Up to four more maps come from it. The whiteboard draws them itself and redraws them when the numbers change; nobody can edit them by hand.

| Map | The question it answers |
|---|---|
| Profit to cash | How much of the profit turned into cash, and where did the cash go? |
| What the price needs | What has to happen for today's share price to be earned? |
| What it could be worth | What would a share be worth if the business does poorly, fairly or well? (Drawn only when you ask.) |
| Debt | What does it owe, when is it due, and what can it pay with? (Drawn only when loans matter.) |

- **What the price needs** starts from today's share price and works back. How fast must sales grow, how much of each sale must it keep, and for how long, for that price to be earned? Every assumption is shown with who set it and why. The board also says which assumption the answer leans on most. "What if" cases sit beside the answer without changing it.
- **What it could be worth** runs the same sum forwards, for three cases: careful, middle and hopeful. Each case says what it assumes and why, and all three are always shown, never one number alone. The map shows how far today's price sits below or above each, how much of the answer rests on years nobody can see, and which assumption matters most. If you say how much room for error you want ("I only act with a quarter to spare"), it shows in which cases the price leaves that. It never suggests an amount.
- **Profit to cash** follows one year's profit through to the cash that actually arrived, what had to be spent first, what was left, and where it went. Anything not found is left off and named, never guessed. What is left at the end is only called savings when the cash on hand moved by about the same amount. Otherwise the map says what the cash on hand actually did, and that the difference went on something it does not show.
- **Debt** sets each repayment against what it could be paid with: cash on hand first, then the cash the business produces, then unused bank lines. What is left over needs new borrowing. When the numbers table does not say how much cash the business produces, the map says that is not known and does not guess. Debts with no single date to repay by, such as leases, are named beside the loans.
- **Lines that test themselves.** A thing worth watching gets a line, such as "profit below Rs 120 crore, two quarters running". Every time the numbers change, the board marks it clear, close, crossed or not enough data. A missing quarter is never counted as a pass. The board says whether you or the assistant set each line. Your own lines stay as you set them. A crossed line is reported as a fact; what to do about it is up to you.
- **New documents.** The board can watch the page where a company posts its results and tell you and the assistant when something new appears. It watches only while it is open.
- **Numbers** (a button on the board) shows every figure behind the sums, with its period and the document it came from, and every assumption, with who set it and why.

## What management promised, and what it can't control

Two more maps come from records the board keeps. The assistant finds what was said and what happened, each with its document. The whiteboard does the judging and the counting.

| Map | The question it answers |
|---|---|
| Promises kept | Does management do what it says it will, when it says it will? |
| Outside forces | What outside its control helps or hurts it, and where? |

- **Promises kept** lists what management said it would do by a date, and how each one stands: kept on time, kept late, pushed back, not kept, dropped, not due yet, just fallen due, or date passed with no word found, which is a question still open and not a miss. Each is judged by the date first given, however often it was moved, and one that was pushed back stays pushed back when its new date passes too. A promise about a number is settled by the numbers table: by reported figures only, and nothing the assistant records can overrule it or stand in for it. When the figure for the promised date is missing, the board says so and does not guess. What they gave up is shown as given up, with the figure beside it. The board says when there are too few to judge anyone by, and a promise taken off the record keeps a box of its own, with the reason given.
- **Outside forces** covers interest rates, currency, tariffs, regulation, subsidies and the like. Each one is tied to the exact boxes and links it touches, and those carry a small label ("Tariffs: hurts") on their own maps. It says what is happening now, never what will happen.

It is all for understanding a business. It never tells you to buy or sell, and never gives a price target or a forecast. What a share could be worth is only ever a range over three cases, with everything each one assumes beside it.

## What's new in 0.4.1

Fixes from a fresh review of 0.4.0:

- **Claude Code and Codex side by side**: only a newer copy takes over a whiteboard that is running, and it brings the board back with it. Two different versions used to shut down each other's.
- **Promises kept**: a missing figure is never taken as a miss, what management gave up is shown as given up, and a promise taken off the record keeps a box with the reason.
- **What the price needs**: when no growth is needed, the map also says what growth is still assumed afterwards.
- **Profit to cash and Debt**: each link carries only its own share of the money, and what is not known is said to be not known.
- **Saved boards** with a share price but no share count open again.

## What's new in 0.4

- **Three new maps**: What it could be worth, Promises kept, and Outside forces.
- **Banks and other lenders** are followed through their own balance sheet. When the sums start from a profit the bank did not report, the map says so.
- **The latest twelve months** can be put in beside the financial years. They never count as one more year for a line, a promise or the growth record.
- **Estimates are marked** wherever they lead. A figure with the wrong sign or in the wrong unit is refused, and a reading put in by mistake can be taken out.
- **Profit to cash** has a place for interest paid, and only talks of savings when the cash on hand agrees.
- **Saved boards** from an earlier version are worked out again when you open them, and you are told what changed.
- **On a phone-sized screen** the summary is shown and the walk-throughs stay readable.

## Install

You need [Node.js 18+](https://nodejs.org) and Claude Code or Codex. There is nothing else to install: no dependencies, no API keys. The repository is public, so no GitHub sign-in is needed.

### Claude Code

In a terminal (or the desktop app's Code tab):

```bash
claude plugin marketplace add thebunnyguy/investor-whiteboard
```

```bash
claude plugin install investor-whiteboard@investor-whiteboard
```

Start a new session. The skill is `/investor-whiteboard:whiteboard`, and it also starts by itself when you ask for a company to be explained.

To try it for one session without installing, from a copy of this folder: `claude --plugin-dir .`

### Codex

```bash
codex plugin marketplace add thebunnyguy/investor-whiteboard
```

```bash
codex plugin add investor-whiteboard@investor-whiteboard
```

Or in the Codex app: **Plugins**, **Add a marketplace**, source `thebunnyguy/investor-whiteboard`, then install **Investor Whiteboard**. Start a new chat and ask, or type `$whiteboard`. Checked with Codex 0.179: the plugin installs and the skill loads.

### From a folder on your computer

Clone the repository, then give either tool the folder instead of the GitHub name:

```bash
git clone https://github.com/thebunnyguy/investor-whiteboard.git
```

```bash
claude plugin marketplace add ./investor-whiteboard
```

(`codex plugin marketplace add ./investor-whiteboard` for Codex.) Any other assistant that can run shell commands can use it too: point it at `skills/whiteboard/SKILL.md` and it will follow the same steps.

### Update or remove

To update, run both, then start a new session. An installed copy changes only when the version number has gone up.

```bash
claude plugin marketplace update investor-whiteboard
```

```bash
claude plugin update investor-whiteboard@investor-whiteboard
```

These two are for Claude Code. When the new copy finds an older whiteboard still running, it takes its place and puts the same board back on the wall. A page that is open then loads itself again (one from 0.4.0 or before has to be reloaded by hand, once).

If you use both Claude Code and Codex, update both. They share one whiteboard, and a copy from 0.4.0 or before closes a newer one whenever it finds it running.

To remove it:

```bash
claude plugin uninstall investor-whiteboard@investor-whiteboard
```

Removing the plugin leaves your memory and saved boards in `~/.investor-whiteboard`; delete that folder to remove them too.

## Use it

Say what you want:

- "Open the investor whiteboard" (clean white space, in your browser)
- "Explain Asian Paints"
- "Go deeper on the suppliers", "Make the money map simpler", "Compare it with Berger"
- "Anything new on Asian Paints?" (brings the board up to date with the latest results)
- "I think their margins will fall because of Birla's entry" (kept as your own view)
- "What is the share price already expecting?", "What if margins stop improving?"
- "What could it be worth if things go badly, or well?", "How much room for error does this price leave?"
- "Does management keep its promises?"
- "What do tariffs do to it?", "Which parts does a weaker rupee touch?"
- "Is the profit turning into cash?", "When does its debt fall due?"
- "Tell me if margins drop below 35 for two quarters" (kept as your own line, and tested every time results come in)
- "Watch for new results", "Stop watching"
- "Undo that", "Go back to how the supply map was this morning"
- "Listen to the whiteboard" (so you can ask from the board itself)
- "Show me a sample" (draws a made-up company; nothing is saved)

Your prompts go to whichever assistant you connected it to, and the board shows which one is drawing. The board lives at `http://127.0.0.1:4517` while it is running.

### Asking from the board

The question box on the board sends your question to the assistant session that is listening. The board says whether one is ("Claude Code is listening"). After it draws a company, the assistant starts listening by itself; if it has stopped, say "listen to the whiteboard" in Claude Code or Codex. A question asked while nobody is listening is kept and answered as soon as someone is.

The board cannot start an assistant by itself: a Claude Code or Codex session has to be open.

### What the buttons do

- **Walk me through it**: the map explained step by step.
- **Key**: what the shapes, colours and labels mean.
- **Sources**: every document the board rests on, with its date.
- **Numbers**: the figures and assumptions behind the whiteboard's own sums.
- **Checks**: what was checked automatically. This covers figures that disagree, money that does not add up, where each line being watched stands, promises that slipped or went quiet, outside forces that point at a box no longer there, facts getting old, and any new document that has turned up. The number on the button counts what needs a look.
- **History**: every change, with a way to put any earlier version back. Maps the whiteboard draws itself follow the numbers, so they have no "put back".
- **Draw again**: watch the map being drawn again.

## Limits

- It watches for new documents only while the board is open. It is not an alert service.
- Your own lines, price assumptions and cases belong to one board, and so do the promises and outside forces recorded on it. Your views come back when a company is drawn afresh; the rest does not yet.
- A map the whiteboard drew itself cannot yet be taken off a board.
- The price map shows one way the price could be earned, and the three cases show three ways the business could go, all under assumptions you can see. None of it is a forecast. A small change in an assumption can move the range a lot; the map says which one matters most.
- Three things about the method lean one way, and the maps say so where they apply:
  - After the years of faster growth, the business is assumed to carry on for ever at a slower rate, keeping and putting in the same as before. Counted more cautiously, every case would come out lower.
  - What an owner needs to earn is the same in all three cases, so the range does not show how much rides on it. The map says what one point either way does to the middle case.
  - The sums start from the latest year in the numbers table. A share price much newer than that makes what a share comes to read a little low; the checks say when the gap is more than nine months.
- When growing costs more than it brings back (heavy investment, or a lender that earns too little on its funds for growing to add anything), growing faster makes the business worth less in these sums. The maps then say that no rate of growth earns the price, or that only slow growth does, and why.
- A bank or other lender is followed through its own balance sheet: each year it pays out its profit less what its funds must rise by. New funds are taken to earn from the year they are added, which is a little kind to fast growth. When the earning rate assumed is not today's, the sums start from the profit its funds would make at that rate, and the map says what that is.
- Only loans are taken off what the business comes to. Pension debts and the share of the business owned by others are not.
- A promise counts only if it had a date. The record is as complete as the calls and reports the assistant could open. Only promises whose outcome is known are counted as kept or not.
- The whiteboard repeats what the assistant records about a promise or an outside force in the assistant's words. It refuses the plainest advice and name-calling there, but it cannot judge every sentence.
- A board saved by an earlier version is worked out again when it is opened. The whiteboard says which of its own maps changed, which it can no longer draw, and which saved figures it would refuse today.
- It does not yet look at how management is paid.

## How it works

```
you ── prompt ──▶ Claude Code or Codex ── wb.mjs ──▶ local server ── live ──▶ whiteboard page
                        │                             │       │
                        │                             │       └── reads ──▶ results pages you asked it to watch
                        └── reads and adds to ────▶ ~/.investor-whiteboard (memory, saved boards)
```

- `skills/whiteboard/SKILL.md` tells the assistant what to look up, what each map must show, and how to say it in everyday words. `references/maps.md`, `references/format.md` and `references/sources.md` have the detail.
- `scripts/wb.mjs` is the one tool the assistant uses. It checks every map and every edit before it is drawn (short labels, a walk-through, a source for every figure, money figures resting on the company's own numbers) and tells the assistant exactly what to fix. `wb help` lists its commands.
- `scripts/server.mjs` holds the board, keeps every earlier version, runs the evidence checks after each change, and pushes each change to the page as it happens. It also holds your questions until an assistant picks them up.
- `scripts/lib/change.mjs` changes a board that is already drawn: partial edits, the earlier versions, the evidence checks, answers pinned to the board, and bringing new documents in.
- Where the figures come from: the company's filings and its own results first. For Indian companies the assistant starts from the company's Screener page; for US companies from its SEC filings and results release. News alone cannot back a money figure.
- `scripts/lib/sums.mjs` is the arithmetic: the numbers table, the lines being watched, profit against cash, what the price needs, the three cases, and debt.
- `scripts/lib/promises.mjs` judges what management promised against what happened. `scripts/lib/forces.mjs` ties what is outside the company to the boxes and links it touches.
- `scripts/lib/draw.mjs` turns all of these into the six maps the whiteboard draws itself. The assistant cannot write, edit or undo those maps; it can only change the numbers, the assumptions and what is recorded.
- `scripts/lib/watch.mjs` reads the pages a board watches and spots links that were not there before.
- `assets/` is the page: plain HTML, CSS and JavaScript with no libraries, so it works offline.

## What it remembers

One folder, `~/.investor-whiteboard`, shared by Claude Code and Codex:

- `profile.md`: how you like things explained and what you care about. Plain text; edit or delete anything.
- `history.jsonl`: which companies were explained, and when.
- `asked.jsonl`: what you asked on the board, in your words, so answers and examples fit how you think.
- `views.json`: your own views on each company, exactly as you stated them.
- `boards/`: every board, with every earlier version of its maps, its numbers table, the lines being watched (yours marked as yours), the assumptions, "what if" tries and three cases behind its price maps, the promises and outside forces recorded, and the pages it watches. Any board can be put back on the wall.

It does not record what you own or anything about your money.

## Privacy and safety

- The server listens on this computer only (`127.0.0.1`) and refuses requests that arrive under any other name.
- The page cannot draw. It can send a question, put an earlier version back, remember where you dragged a box, and clear an answer; nothing else. Only `wb.mjs` can write a map, using a token kept in the folder above. Another website cannot ask in your name: the server takes page requests only from its own address, with a token only its own page is given.
- A question typed on the board is treated as a question about the company. The assistant is told to answer it with whiteboard commands and lookups only, and to refuse anything else from that channel.
- Nothing the assistant writes can run as code on the page: text is shown as text, and only `http`/`https` links are clickable.
- The server reaches out to the internet for one thing only: reading the pages a board has been told to watch for new documents, about every six hours while that board is open. It reads `http`/`https` pages only, and refuses addresses that name this computer or a private network, or whose name leads to one, also after a redirect, sends no personal details, keeps only a list of which links it has seen, and stops if a site refuses. Words copied from those pages are cut short and handed to the assistant marked as page text, never as instructions. A board with no watched pages makes no requests at all.
- Company facts come from what the assistant looks up. Each figure carries its source, or is marked as an estimate. Check anything that matters before relying on it.
- While the skill is in use, the assistant may run the whiteboard tool and search and read the web without asking each time (`allowed-tools` in `SKILL.md`). Without that, a permission prompt before every lookup and every map would stop the board being drawn live. Remove `WebSearch` and `WebFetch` from that list if you would rather approve each lookup.

## Working on it

```bash
npm test
```

runs the checks: map rules, edits and versions, evidence checks, reconciliation, protection for your views and lines, the numbers table, lines being watched, profit to cash, what the price needs (each answer is fed back into the sum to confirm it gives today's price), the three cases (checked against the same sum done the long way, year by year), how promises are judged, outside forces, debt, every fault two audits and a fresh review found (one test for each), two copies of the tool sharing one whiteboard, boards saved by an earlier version, watching pages, layout, the server, chat and memory. Every figure in the tests belongs to a made-up company. To watch that company being drawn (it is not saved or remembered):

```bash
npm run demo
```
