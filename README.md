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

Once the six maps are drawn, the board is yours to work on:

- **Ask on the board.** Click a box or a link and type your question in the box at the bottom. The answer is pinned to the board next to what you asked about, with an example chosen for you. If the map was wrong or missing something, it is corrected in place.
- **Small changes stay small.** An edit touches only the boxes and links it has to. Everything else stays where you last saw it, and what is new is marked.
- **Nothing is lost.** Every change keeps the map it replaced. **Undo** goes back one change; **History** puts any earlier version back.
- **It checks itself.** Figures that disagree between maps, money that doesn't add up, facts resting on old documents, and anything not confirmed are shown under **Checks**. There is nothing to approve.
- **New results are reconciled, not redrawn.** When the company reports again, the assistant updates what the new document changes and tells you, in a line or two, what is materially different. Each figure remembers what it said before.
- **Your view stays yours.** Tell it what you think ("I think margins will fall because of Chinese competition") and that becomes its own box, in your words. Later research is set beside it and never written over it; if the evidence goes against it, you are told so plainly.

The whiteboard also does its own sums. The assistant puts figures into a **numbers table**, each with its unit, period and source, and the whiteboard, not the assistant, works out what follows:

- **Lines that test themselves.** A thing to watch gets a line ("profit below Rs 120 crore, two quarters running"). The board marks it clear, close, crossed or not enough data every time the numbers change, and says whether you or the assistant set it. A crossed line is reported. What to do about it is yours.
- **Profit to cash.** A map of how much of the profit actually arrived as cash, what had to be spent first, what was left, and where it went.
- **What the price needs.** Starting from today's share price: how fast must it grow, how much must it keep, and for how long, for that price to be earned? Every assumption is shown with who set it and why, and "what if" cases sit beside the baseline without changing it.
- **Debt.** Each repayment set against what it could be paid with: cash on hand, then cash the business produces, then unused bank lines.
- **New documents.** The board can watch the page where a company posts its results, and tell you and the assistant when something new appears. It watches only while it is open.

It is for understanding a business. It never tells you to buy or sell, never gives a price target, and never says what a share is worth. The price map runs one way only: from the price to what the business must do to earn it.

## Install

You need [Node.js 18+](https://nodejs.org) and Claude Code or Codex. There is nothing else to install: no dependencies, no API keys. The repository is private, so the machine must be signed in to a GitHub account that can read it (`gh auth login`).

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

Or in the Codex app: **Plugins**, **Add a marketplace**, source `thebunnyguy/investor-whiteboard`, then install **Investor Whiteboard**. Start a new chat and ask, or type `$whiteboard`. This packaging has not yet been run under Codex.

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

```bash
claude plugin marketplace update investor-whiteboard
```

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
- "Is the profit turning into cash?", "When does its debt fall due?"
- "Tell me if margins drop below 35 for two quarters" (kept as your own line, and tested every time results come in)
- "Undo that", "Go back to how the supply map was this morning"
- "Listen to the whiteboard" (so you can ask from the board itself)
- "Show me a sample" (draws a made-up company; nothing is saved)

Your prompts go to whichever assistant you connected it to, and the board shows which one is drawing. The board lives at `http://127.0.0.1:4517` while it is running.

### Asking from the board

The question box on the board sends your question to the assistant session that is listening. The board says whether one is ("Claude Code is listening"). After it draws a company, the assistant starts listening by itself; if it has stopped, say "listen to the whiteboard" in Claude Code or Codex. A question asked while nobody is listening is kept and answered as soon as someone is.

The board cannot start an assistant by itself: a Claude Code or Codex session has to be open.

## How it works

```
you ── prompt ──▶ Claude Code or Codex ── wb.mjs ──▶ local server ── live ──▶ whiteboard page
                        │                                  │
                        └── reads and adds to ────▶ ~/.investor-whiteboard (memory, saved boards)
```

- `skills/whiteboard/SKILL.md` tells the assistant what to look up, what each map must show, and how to say it in everyday words. `references/maps.md`, `references/format.md` and `references/sources.md` have the detail.
- `scripts/wb.mjs` is the one tool the assistant uses. It checks every map and every edit before it is drawn (short labels, a walk-through, a source for every figure, money figures resting on the company's own numbers) and tells the assistant exactly what to fix. `wb help` lists its commands.
- `scripts/server.mjs` holds the board, keeps every earlier version, runs the evidence checks after each change, and pushes each change to the page as it happens. It also holds your questions until an assistant picks them up.
- Where the figures come from: the company's filings and its own results first. For Indian companies the assistant starts from the company's Screener page; for US companies from its SEC filings and results release. News alone cannot back a money figure.
- `scripts/lib/sums.mjs` is the arithmetic: the numbers table, the lines being watched, profit against cash, what the price needs, and debt. `scripts/lib/draw.mjs` turns the results into the three maps the whiteboard draws itself. The assistant cannot write, edit or undo those maps; it can only change the numbers and the assumptions.
- `assets/` is the page: plain HTML, CSS and JavaScript with no libraries, so it works offline.

## What it remembers

One folder, `~/.investor-whiteboard`, shared by Claude Code and Codex:

- `profile.md`: how you like things explained and what you care about. Plain text; edit or delete anything.
- `history.jsonl`: which companies were explained, and when.
- `asked.jsonl`: what you asked on the board, in your words, so answers and examples fit how you think.
- `views.json`: your own views on each company, exactly as you stated them.
- `boards/`: every board and every earlier version of its maps, so an old one can be put back on the wall.

It does not record what you own or anything about your money.

## Privacy and safety

- The server listens on this computer only (`127.0.0.1`) and refuses requests that arrive under any other name.
- The page cannot draw. It can send a question, put an earlier version back, remember where you dragged a box, and clear an answer; nothing else. Only `wb.mjs` can write a map, using a token kept in the folder above. Another website cannot ask in your name: the server takes page requests only from its own address, with a token only its own page is given.
- A question typed on the board is treated as a question about the company. The assistant is told to answer it with whiteboard commands and lookups only, and to refuse anything else from that channel.
- Nothing the assistant writes can run as code on the page: text is shown as text, and only `http`/`https` links are clickable.
- The server reaches out to the internet for one thing only: reading the pages a board has been told to watch for new documents, about every six hours while that board is open. It reads `http`/`https` pages only, and refuses addresses that name this computer or a private network, also after a redirect (it goes by the name in the address, not by where that name leads), sends no personal details, keeps only a list of which links it has seen, and stops if a site refuses. Words copied from those pages are cut short and handed to the assistant marked as page text, never as instructions. A board with no watched pages makes no requests at all.
- Company facts come from what the assistant looks up. Each figure carries its source, or is marked as an estimate. Check anything that matters before relying on it.
- While the skill is in use, the assistant may run the whiteboard tool and search and read the web without asking each time (`allowed-tools` in `SKILL.md`). Without that, a permission prompt before every lookup and every map would stop the board being drawn live. Remove `WebSearch` and `WebFetch` from that list if you would rather approve each lookup.

## Working on it

```bash
npm test
```

runs the checks (rules, edits and versions, evidence checks, reconciliation, your-view protection, layout, server, chat, memory). To watch a made-up company being drawn (it is not saved or remembered):

```bash
npm run demo
```
