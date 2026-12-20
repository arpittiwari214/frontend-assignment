# All work: "What do I do first?"

A redesign of the **All work** screen of a production studio's work tracker.

- **Live:** https://frontend-assignment-ten-pied.vercel.app
- **States:** [normal](https://frontend-assignment-ten-pied.vercel.app) · [empty](https://frontend-assignment-ten-pied.vercel.app/?data=empty) · [overloaded, 5×](https://frontend-assignment-ten-pied.vercel.app/?data=overloaded) (also switchable at the bottom of the page)

![Before: one flat list of 50 rows, all with the same weight](docs/starting-screen.png)

## The 3 questions (10 am, producer or account manager)

1. **What's late, and by how much?** "Late" isn't a status in the data, so it's derived: `due < today` and not done. Right now 10 of 41 open jobs are late. In the old list, the only sign was a red date in the last column.
2. **What's blocked, and who owns it?** Blocked work needs a person to step in, so you need the owners as well as the count.
3. **What's due today, and who's on it?** The 5 jobs that have to ship before the end of the day.

Each one is answered by a tile at the top of the page (count + worst item / owners), before any scrolling. Each tile also jumps to its section.

## What I changed, and why

**Grouped**
- The flat list became sections in urgency order: **Late → Blocked → Due today → Next 7 days → Later → Done**. Every job sits in exactly one section. Inside a section, the worst comes first: most days late, then priority.
- A job that is blocked *and* late stays under Late (lateness is the bigger problem). The Blocked heading says "+1 blocked and late, listed under Late" so the counts still add up to the tile.
- You can also **group by client or owner** when you think in accounts or people. The groups with the most late, then blocked, then due-today work come first.

**Moved / re-weighted**
- **Title** is now first and the strongest text. **Due** moved next to it as "3 days late / Today / In 5 days", with the date underneath, so nobody has to subtract dates.
- **Client, brand, type and ID** became one quiet line under the title. Nothing was dropped, but they no longer compete with the title.
- **Owners** became initial avatars. The full name and role are on hover, and the Owner filter shows full names.
- **Late rows** get a red rail and tint, so late work stands out without reading. Blocked and due-today rows get their own rail colours.
- **Status** uses shape + colour + text (▲ to do, ◆ in progress, ◇ client review, ■ blocked, ● done), so it never relies on colour alone.

**Removed / hidden**
- **"normal" priority badge:** it's the default for about half the jobs, so showing it was noise. Only urgent, high and low are shown. Screen readers still announce "Normal priority".
- **Done jobs:** collapsed into a closed section at the bottom. They're one click away, not deleted.
- **Under load:** each section shows its 8 worst rows, plus "Show all N". The visible rows are always the most urgent ones.

**Added**
- **Filters** for search (title, brand, ID, owner name), client, owner, type, priority and status. They also drive the tiles, so "what's late for Sana?" is one click. Filters live in the URL, so a filtered view can be shared. The sidebar client links now filter too.
- **Possible duplicates:** open jobs with the same title and client, due within 2 days of each other, get a note. For example, WRD-123/124 are the same colour grade, with different owners, and both late. Repeat work weeks apart isn't flagged, so the note stays rare (7 of 41).

**Data:** no fields were added to the JSON. `daysLeft`, the section and the duplicate flag are all worked out in the browser from `due` and `today`.

## States
- **Normal:** the 50 jobs in `data/`.
- **Empty** (`?data=empty`): no tiles or filters, just a plain message saying what will appear here. If filters match nothing, there's a separate "No jobs match" message with a clear-filters link.
- **Overloaded** (`?data=overloaded`): 250 jobs (the 50, copied 4 times with new IDs and due dates shifted by a few days). Sections cap at their worst rows, and the Late tile names the client with the most late work.

Works on laptop and phone. On a phone the sidebar becomes a menu, the tiles stack, extra filters fold behind a button and rows become cards. Light and dark themes follow the system, and the toggle remembers your choice.

## How I used AI
I used Claude (Anthropic's AI assistant) as my main build tool, and I'm being upfront about that. I gave it the brief, and it analysed the data, proposed the 3 questions and the urgency-first layout, and wrote the HTML/CSS/JS in stages, testing each step with screenshots and automated browser checks.

My part: I reviewed the reasoning behind each design decision, tested the result on my phone and laptop in both themes, and handled the repo and deployment myself (forking, pushing from my machine, and fixing a GitHub authentication issue along the way) before deploying to Vercel.

What I took from it: designing around the 3 questions first, then building, made every later choice easier to justify. Next time I'd sketch the first layout myself before using AI to build and check it.

## Run it

No install, no build step. Plain HTML, CSS and JS.

```bash
python3 -m http.server 8000
# open http://localhost:8000
```

(Opening `index.html` directly won't load the data, because browsers block `fetch` from `file://`.)

## Files
- `index.html`: page structure, filters
- `app.js`: loads the data, works out late / sections / duplicates, renders, and handles filters, theme and data states
- `styles.css`: one spacing scale and colour set; light, dark and phone layouts
- `data/`: unchanged from the starter
