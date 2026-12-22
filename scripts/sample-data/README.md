# Sample data for testing

Fills a throwaway database with 150 assets, 50 employees and about three years of history:
allocations, approvals, returns, inspections, transfers, repairs, service contracts, losses,
retirements, notifications and audit entries. Every name, email and serial number is invented.

## Use

Docker must be running and the project built (`npm run build`).

```powershell
$env:SAMPLE_DATA_PASSWORD = '<a password you choose, 12 to 128 characters>'
node scripts/sample-data/run.mjs seed     # about two minutes; prints one account per role
node scripts/sample-data/run.mjs start    # http://localhost:3000, Ctrl+C to stop
node scripts/sample-data/run.mjs down     # deletes the database and everything in it
```

`seed` can be run again at any time. It deletes the earlier sample database, including anything
changed while testing, and builds it again. Runs on the same day give the same data; only ids and
password hashes differ. Stop `start` first, and start it again afterwards.

All accounts share the password you set. It is stored only as a hash, and is never printed.

## Why it cannot reach a real database

- There is no option for a database address, and the repository's `.env` is not used.
- It creates its own PostgreSQL container, `itam-sample-data`, on `127.0.0.1:55433`.
- Before it fills, opens or deletes that container it checks the label, name, image and port. Before
  it fills or opens the database it also checks a marker stored inside it.
- It refuses a remote Docker engine and `NODE_ENV=production`.

## How it works

`plan.mjs` decides what exists. `timeline.mjs` plays it through the API's own use cases with the
clock set back, so the business rules, history and audit entries are the real ones. `verify.mjs`
checks the result, and a run that fails is deleted. Two things are written directly: accounts skip
the forced password change, and notifications older than two weeks are marked as read.

Tests: `node --test scripts/sample-data/sample-data.test.mjs`

## Removing it

Run `down`, then delete this folder. Nothing else in the repository refers to it.
