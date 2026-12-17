# Working notes

## Who opens this screen at 10 am?

A producer or account manager starting the day. They are not browsing — they want to
know where to spend the next hour and who to chase.

## The 3 questions

1. **What is late, and by how much?**
   "Late" is not a status in the data — it has to be derived (`due < today` and not `done`).
   Today it's 10 of the 41 open jobs, and in the current list they look identical to everything else
   apart from a red date in the last column.
2. **What is blocked, and who owns it?**
   Blocked work needs someone to step in. Four jobs, one of them also late.
3. **What is due today, and who is on it?**
   Five jobs due on 20 Nov that must ship before the day ends.

## Plan

- Derive `daysLate` / `daysLeft` from `due` and `today`.
- Put each open job in exactly one bucket, in this order:
  Late → Blocked → Due today → Next 7 days → Later. Done goes last and collapsed.
- A row of counts at the top that answers the 3 questions before any scrolling.
- Sort inside a bucket by how bad it is: most days late first, then priority.
- Keep every field, but give them different weight: title first, then due + status,
  then owners, then client/brand/type/ID as a quiet meta line.
