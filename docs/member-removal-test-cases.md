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

**Result (latest round): 58 of 58 automatic cases pass, plus the app screens checked by hand. Income now belongs to the person, so E4 passes too.**

---

## The rules now

1. **Settle up first.** Removed by the admin or leaving on your own, money owing either way blocks it,
   and so does a running bill someone else pays that's split with only that person.
2. **Bills they pay move to someone else, after a question.** A bill they pay that others share passes to
   the first other person in its split, who pays it from now on. The app asks first, naming each bill and
   who gets it ("…who pays from now on: Netflix → Ava"). Bills just for themselves aren't mentioned and
   are deleted. Past costs stay. (Like costs, the payer doesn't have to be in the split.)
3. **Running bills others pay drop the person** from their split. Paused bills others pay are left alone.
4. **Past costs keep the person, by name.** Their balance is zero, so nothing is owed. On those costs (and on
   payments with them) the amount, payer, split and delete are locked, because changing them would give
   the person a debt nobody can settle. Name, category, date and notes can still change.
5. **The admin must hand admin over before leaving.** They can't remove themselves.
6. **An admin alone in a house can delete it by leaving.** The app warns that the house and all its
   costs, bills and payments go, and that it can't be undone. Their account and incomes stay and they
   land on the "no house" screen, free to start or join another. Pending invites to it disappear.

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
| D2 | Bill M pays, shared with you; remove M | Allowed, bill kept charging | Asks first (409, names the bill and who gets it); on yes it passes to you and M is off it | ✅ |
| D2b | Same, M leaves on their own | Allowed | Same question for M; on yes the bill passes on | ✅ |
| D2c | M also has a bill just for themselves | n/a | Not named in the question, and deleted; the shared one moves | ✅ |
| D2f | Split is M, Cara, you (in that order) | n/a | Cara, the first other person, takes it over | ✅ |
| D2g | M pays a bill only you and Cara share | n/a | Passes to you, first in its split; split unchanged | ✅ |
| D2d | M only has bills just for themselves | n/a | No question; removed, those bills deleted | ✅ |
| D2e | M owes money and says yes to bills | n/a | Still blocked by the money first | ✅ |
| D3 | Bill split with M only | Allowed | "The bill D3 gym is only split with Ben Member. Change who it's split with first." | ✅ |
| D4 | Paused bill with M | Untouched | Untouched, removal allowed | ✅ |
| D5 | Edit a paused bill that still has M | Failed | Saves | ✅ |
| D6 | Bills page "your share" after D1 | Not checked | $10 → $15 when the 3-way bill became 2-way (seen in the app) | ✅ |
| D7 | The real hourly bill job, after removal | Cost split with M | Cost split between the 2 left | ✅ |

## H. Admin alone in a house

| # | Case | Before | Now | Status |
|---|------|--------|-----|--------|
| H1 | Admin with other members tries it | n/a | Refused: "Make someone else the admin first" | ✅ |
| H2 | Alone, not confirmed yet | Couldn't leave at all | Asks first (409); nothing deleted | ✅ |
| H3 | Alone, confirmed | Couldn't leave at all | House and its data deleted; account and incomes kept, role back to member; invites to it gone; other houses untouched (also seen in the app) | ✅ |
| H4 | Starting a new house afterwards | n/a | Works | ✅ |
| H5 | A member (not admin) calls it | n/a | Refused (403) | ✅ |

## P. Dashboard bills planner

| # | Case | Before | Now | Status |
|---|------|--------|-----|--------|
| P1 | Planner totals | Every bill in the house, full price, even ones you're not part of | Only bills you share in, at your share ($30 Netflix split 2 → $15) | ✅ |
| P2 | Payer of a shared bill leaves | Bill stayed | You take it over: your planner shows it, now all yours ($30); the app reloads right after removal | ✅ |

## E. What M sees

| # | Case | Before | Now | Status |
|---|------|--------|-----|--------|
| E1 | M's app calls profile, costs, bills, balances, incomes | Not tested | All 200, nothing from the old house | ✅ |
| E2 | M reopens the app | Setup screen | Setup screen, no old data (seen in the app) | ✅ |
| E3 | M's saved (cached) screens | Old house data could show | Saved data is tied to account and house; a house change clears it (Costs and Bills empty after leaving) | ✅ |
| E4 | M's own income after leaving | List goes **empty**: incomes are filed under the house | Still there: income belongs to the person (also seen in the app, with no house) | ✅ |
| I1 | A new income | Filed under the house | No house on it | ✅ |
| I2 | M joins another house | n/a | Income list and dashboard total come with them | ✅ |
| I3 | Someone with no house | Couldn't add income | Can add and see it; the Income tab opens without a house | ✅ |
| I6 | Tabs with no house | Costs and Bills still opened | Hidden: only Home, Income and Profile show; they come back on joining a house, and go (landing on Home) when removed while on Costs (seen in the app) | ✅ |
| I4 | A housemate | Couldn't see it | Still can't see, open or delete it | ✅ |
| I5 | Edit and delete | Dashboard right | Still right (totals now kept per person) | ✅ |
| E5 | M rejoins the same house | Old costs back | Old costs back, balances still $0 | ✅ |
| E6 | M joins a different house | Old house hidden | Hidden | ✅ |
| E7 | M's other pending invites | Not tested | Skipped: someone in a house can't be invited | ⬜ |

## F. Timing / stale screens

| # | Case | Before | Now | Status |
|---|------|--------|-----|--------|
| F1 | Add cost with M selected after M was removed | "Invalid request" | "Someone on this isn't in the house any more. Refresh and try again." | ✅ |
| F1b | Pay M after they were removed | "Invalid request" | "That person isn't in the house any more. Refresh and try again." | ✅ |
| F2 | Member list on another phone | Showed M until refresh | Updates when the app comes back to the front (at most every 30s); push notifications later | ✅ |
| F3 | Admin's view after removing | List updates | Same | ✅ |
| F5 | Error message after logging out | Stayed on the sign-in screen | Closes after 5 seconds, and on logout | ✅ |
| F6 | Member taps "Leave house" | No button | Asks, then leaves; blocked with the reason while owing (seen in the app) | ✅ |
| F7 | Admin taps "Leave house" | n/a | "Make someone else the admin first" (or "you're the only member") | ✅ |
| F4 | Removal blocked, seen in the app | n/a | Alert: "Can't remove Cara Member yet: Cara Member still has $28.00 to settle up in this house." | ✅ |

---

## Still open

- **Notifications:** "Ben left the house" pushed to the others, so their app reloads without them
  having to come back to it.
- **D3:** a bill someone else pays, split with only the leaver, still blocks leaving. We haven't
  decided what should happen to it.
- **Not part of this work:** pull-to-refresh on Costs didn't fire from the simulator's swipe. Worth a
  check on a real phone.
- **Right after deploying the income change:** run the one-off script on the real database once, so
  old incomes and their dashboard totals move to the person. Run it after the new backend is live, not
  before: the old backend refuses to save an income that has no house, so edits would fail in between.
  `NODE_ENV=stg DATABASE_NAME=<real db> npx ts-node -r tsconfig-paths/register src/scripts/move-income-to-person.ts`
  (tested on the test database; safe to run twice).
