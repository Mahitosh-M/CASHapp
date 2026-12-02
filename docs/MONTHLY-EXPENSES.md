# Monthly expense totals

Open Admin → Reports and choose a month or year. Monthly expenses shows ASHOKA, SMPA and combined totals, with operating expenses, EMI, purchases and total expense cash outflows separated. Prior months remain available. Corrections and deletions recalculate the affected month.

Enter stock payments in Purchases, loan payments in EMI and running costs in Expenses. Cashapp's existing cash-basis report now shows operating results before EMI, EMI separately, and the net cash result after both expenses and EMI. Collections less purchases is a cash-basis figure; it is not the same as CISapp's invoice gross profit.

CISapp Analytics → Breakeven Analysis uses invoice gross profit less recorded operating expenses and EMI. Purchases are not deducted again because invoice gross profit already includes the cost of goods sold. Estimated credit cost remains a separately identified further estimate.

Both apps request the same Admin-only monthly summaries from the existing CISapp data project. Missing historical summaries are built on demand, and expense changes update affected months automatically. Refresh forces a rebuild. Normal viewing reads saved summaries, not every historical expense. Daily buckets preserve exact partial-date ranges in India time. No source expense or cash balance is changed by reporting.

Backend implementation and detailed validation: CISapp repository, docs/MONTHLY-CASH-EXPENSES.md. Shared pure calculation tests are included in both repositories to keep the data contract consistent.
