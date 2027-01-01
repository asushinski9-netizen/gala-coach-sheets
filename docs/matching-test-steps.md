# Matching fixes: test steps

## 1. Install
Back up your project or make a branch. Copy `src/core.js`, `index.html`, `tests/matching/run.js` and `HANDOVER.md` from this package over your own. Test files are in `test-kit/` (all names made up).

## 2. Automated tests
| Command | Expected |
| --- | --- |
| `npm test` | 0 failures |
| `node tests/matching/run.js` | 55 passed, 0 failed, 1 known weakness (W3) |
| `node tests/history/run.js` | All pass |
| `node tests/payload/run.js` | 31 checks, 0 failures |
| `npm run print-check` | Passes (`npm install` first if needed) |

## 3. Screen test
Run `start.bat`, open http://localhost:8080 in Chrome, press Ctrl+F5. Under History data > Offline option load `test_history.json` (16 swimmers, one duplicate-name warning). Process `test_ages.pdf` (15 swimmers, 15 entries; there should be no "unreadable characters" warning).

## 4. Expected labels (View by swimmer)
| Swimmer | Label |
| --- | --- |
| Alex Alpha | Matched, PB 1:11.20 |
| Ben Bravo (both) | Two swimmers match one record - choose |
| Thomas James | Confirm match (name order differs) |
| Carl A Charlie | Confirm match (initials conflict) |
| Dan Delta | Confirm match (duplicate name in Sheet) |
| Eli O’Echo, Finn J Foxtrot, Max Mike–November | Matched |
| Zoe Golf, Hal Hotel-India | Confirm match (accent or hyphen differs) |
| Sam Juliet, Bill Kilo | Confirm match (short forename) |
| Al Lima | Unmatched |
| Otto Oscar | Confirm match (initial differs) |

## 5. Actions
1. "Confirm 1 suggested match" changes only Otto Oscar.
2. Choose Zoë Golf for Zoe Golf: "Matched by you".
3. Set First day to 13/03/2030: automatic matches ask for confirmation; Zoe Golf and Otto Oscar stay matched. Set it back to 13/03/2027.
4. Preview sheets: Alex Alpha shows the PB and splits 34.00 and 37.20; unconfirmed swimmers have no PB or standards.

## 6. PDF without ages
Reload, load the history again, process `test_no_ages.pdf`. Max Papa: short forename, not bulk. Quinn Quebec: the only bulk match.

## 7. Real data
Load from the live Sheet with a recent real PDF and check every label that is not "Matched". Keep real data out of the repository. Choosing Alex Alpha by hand for Al Lima should show "Same record as another swimmer - check" on both.
