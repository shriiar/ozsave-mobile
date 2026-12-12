# What happens when someone leaves or is removed from a house

Every case to check before shipping "Remove from house". Tested on 12 Dec 2026 against a local backend
using the separate `ozsave-test` database (never the real one), with five fake accounts:
Ava (admin, Test House), Ben and Cara (members), Dan (admin, Other House), Eve (his member).

- **Script**: `ozsave-back/test/member-removal/run.mjs` resets the data before every case, so cases don't
  affect each other. It refuses to run on any database other than `ozsave-test`.
  - `node test/member-removal/run.mjs` runs every case. Add case ids (`B1 C7`) to run just those.
  - `--scenario` sets up a scene to look at in the app: Ben settled up and then removed.
- **Before** is what the live server did before these changes. **Now** is the result after them.
- "You" = the admin, "M" = the member who leaves or is removed, "C" = a third housemate.

Status: ✅ passes · ❌ fails · 🟡 needs a decision · ⬜ not tested

**Result: 40 of 41 automatic cases pass, plus the app screens checked by hand. The one that fails (E4) needs a product decision.**

---

## The rules now

1. **Leaving needs a clean slate.** Removed by the admin or leaving on your own, the same checks run:
   - no money owing either way;
   - you don't pay for a running bill;
   - no running bill is split with you alone.
   The message says exactly what's in the way.
2. **Running bills drop the person** from their split, so later costs aren't shared with someone who left.
   Paused and ended bills are left alone.
3. **Past costs keep the person, by name.** Their balance is zero, so nothing is owed. On those costs (and on
   payments with them) the amount, payer, split and delete are locked, because changing them would give
   the person a debt nobody can settle. Name, category, date and notes can still change.
4. **The admin must hand admin over before leaving.** They can't remove themselves.

---

## A. How someone ends up out of the house

| # | Case | Before | Now | Status |
|---|------|--------|-----|--------|
| A1 | Admin removes M (settled, no bills) | M out | M out | ✅ |
| A2 | M leaves on their own | M out, no checks | M out, same checks as A1 | ✅ |
| A3 | Admin removes themselves | Allowed, house left broken | "Admin can not remove himself" | ✅ |
| A4 | Admin taps "Leave house" | Allowed, same broken state | Refused (403): admin must hand over first | ✅ |
| A5 | Admin removes someone from *another* house by id | Allowed (security hole) | "Member not found" | ✅ |
| A6 | Admin hands admin to M, then M removes the old admin | Old admin out | Old admin out, and loses admin pages at once | ✅ |
| A7 | Remove everyone else (house of 1) | Works | Works | ✅ |
| A8 | Remove M twice | Unclear | 2nd: "Member not found", no damage | ✅ |
| A9 | A regular member tries to remove someone | Refused | Refused (403) | ✅ |

## B. Money still owing

| # | Case | Before | Now | Status |
|---|------|--------|-----|--------|
| B1 | M owes you | Allowed; debt stuck forever | "Ben Member still has $10.00 to settle up in this house." | ✅ |
| B2 | You owe M | Allowed; you can never pay it | Same message | ✅ |
| B3 | M owes C | Allowed; C's money stuck | Same message | ✅ |
| B4 | M has settled up | Allowed | Allowed | ✅ |
| B5 | M leaves while owing | Allowed | "You still have $10.00 to settle up in this house." | ✅ |
| B6 | Delete an old payment with M after they left | Reopened a $10 debt nobody can settle | "Ben Member has left the house, so this payment can't be deleted any more." | ✅ |
| B7 | M partly settled | Allowed | "…still has $5.00 to settle up…" | ✅ |

## C. Past costs that involve M

| # | Case | Before | Now | Status |
|---|------|--------|-----|--------|
| C1 | Cost you paid, shared with M: details | M listed by name | Same | ✅ |
| C2 | Cost M paid, shared with you: list + details | List said **"Someone paid"** | "Ben paid · split 2 ways" (seen in the app) | ✅ |
| C3 | Cost C paid, shared with M: C sees it | Yes | Yes | ✅ |
| C4 | Cost M and C shared, not you | Hidden from you | Hidden | ✅ |
| C5 | Names after refresh / restart | Kept (from M's account) | Kept | ✅ |
| C6 | Open the cost (Edit cost) | **M vanished** from the chips | "Ben (left)" chip, amount and chips locked, note explains why (seen in the app) | ✅ |
| C7 | Change the amount | Created a $10 debt with M | Refused: "Ben Member has left the house, so this cost's amount and split can't change any more…" | ✅ |
| C7b | Rename / edit notes | Failed "Invalid request" | Saves (saved in the app too) | ✅ |
| C8 | Take M off the split | Created a debt | Refused, same message | ✅ |
| C9 | Add M back to a cost after they left | "Invalid request" | "Someone on this isn't in the house any more. Refresh and try again." | ✅ |
| C10 | Delete the cost | Created a debt the other way | Refused: "…this cost can't be deleted any more." | ✅ |
| C11 | Cost M paid: change category | Failed | Saves | ✅ |
| C12 | Cost filters by person | Not tested: the filters have no "paid by" person option | n/a | ⬜ |
| C13 | Dashboard balances after M left | Loads | Loads, $0 with M | ✅ |

## D. Repeating bills that involve M

| # | Case | Before | Now | Status |
|---|------|--------|-----|--------|
| D1 | Bill shared by you, M and C; M removed | M kept in the split | M taken off (2 left) | ✅ |
| D1b | Same, M leaves on their own | M kept | M taken off | ✅ |
| D2 | Bill **paid by** M; remove M | Allowed | "Ben Member pays for the bill D2 internet. Change who pays first." | ✅ |
| D2b | Same, M tries to leave | Allowed | "You pay for the bill … Change who pays first." | ✅ |
| D3 | Bill split with M only | Allowed | "The bill D3 gym is only split with Ben Member. Change who it's split with first." | ✅ |
| D4 | Paused bill with M | Untouched | Untouched, removal allowed | ✅ |
| D5 | Edit a paused bill that still has M | Failed | Saves | ✅ |
| D6 | Bills page "your share" after D1 | Not checked on screen | Uses the bill's split, which now has one less person | ⬜ |
| D7 | The real hourly bill job, after removal | Cost split with M | Cost split between the 2 left | ✅ |

## E. What M sees

| # | Case | Before | Now | Status |
|---|------|--------|-----|--------|
| E1 | M's app calls profile, costs, bills, balances, incomes | Not tested | All 200, nothing from the old house | ✅ |
| E2 | M reopens the app | Setup screen | Not re-checked on screen | ⬜ |
| E3 | M's saved (cached) screens | Cache is per account, so old house data can show until refresh | Not changed | ⬜ |
| E4 | M's own income after leaving | List goes **empty**: incomes are filed under the house | Same | 🟡 decide |
| E5 | M rejoins the same house | Old costs back | Old costs back, balances still $0 | ✅ |
| E6 | M joins a different house | Old house hidden | Hidden | ✅ |
| E7 | M's other pending invites | Not tested | Skipped: someone in a house can't be invited | ⬜ |

## F. Timing / stale screens

| # | Case | Before | Now | Status |
|---|------|--------|-----|--------|
| F1 | Add cost with M selected after M was removed | "Invalid request" | "Someone on this isn't in the house any more. Refresh and try again." | ✅ |
| F1b | Pay M after they were removed | "Invalid request" | "That person isn't in the house any more. Refresh and try again." | ✅ |
| F2 | Member list cached on another phone | Shows M until refresh | Not changed | ⬜ |
| F3 | Admin's view after removing | List updates | Same | ✅ |
| F4 | Removal blocked, seen in the app | n/a | Alert: "Can't remove Cara Member yet: Cara Member still has $28.00 to settle up in this house." | ✅ |

---

## Still open

- **E4, income (decision):** incomes are filed under the house. Someone who leaves loses sight of their
  own income history, and gets it back only if they rejoin. Options:
  - (a) make income personal: list by owner only, so it follows the person;
  - (b) keep it as it is.
  (a) is a small change, but the dashboard's income numbers would then include income added in an earlier
  house.
- **No "Leave house" button in the app.** The server endpoint now has the safeguards, but members have no
  way to leave from the app.
- **E3 / F2:** saved screens can show the old house until a refresh. Clearing the cache when the house
  changes would fix both.
- **Not part of this work:** pull-to-refresh on Costs didn't fire from the simulator's swipe, so the list
  stayed on its saved copy. Worth a check on a real phone.
