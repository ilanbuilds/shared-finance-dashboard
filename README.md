# Shared finance dashboard

A private website that shows a couple's money in one place: net worth, spending, budgets, bills and savings. It updates from their banks each week.

**Everything shown here is made up.** Alex and Sam don't exist, and neither do their banks or accounts. Our own version is separate and private.

**[Try the live demo](https://shared-finance-demo.vercel.app)**

## Run it yourself

You need [Node.js 24](https://nodejs.org) or newer. No database, account or settings are needed.

```bash
npm install
npm run demo
```

Then open http://localhost:3400. You can look at everything, but changes aren't saved.

## What it does

- **Overview:** combined net worth, this month's spending, and anything that needs attention
- **Both or one:** every page can show the couple together or one person
- **Budgets and bills:** monthly limits, and bills and price rises found from past payments
- **Fix it once:** correct a merchant's category and it stays corrected
- **Weekly bank updates:** read-only, with each service failure explained in plain words
- **Phone and laptop, light and dark**

## How it works

```
Banks → SimpleFIN → weekly Python job → encrypted Postgres → Next.js site → two people
        read-only   redact, categorize,                      Google sign-in
                    match transfers, encrypt                 checked first
```

| Folder | What's inside |
|---|---|
| `src/lib` | Calculations, sign-in and encryption. `finance.ts` and `plans.ts` hold the money rules |
| `src/app`, `src/components` | Pages and their parts |
| `tools` | The weekly update, bank feed, redaction and database, in Python |
| `scripts` | The demo, the break-in test and the privacy check |

## Decisions worth a look

- **Nothing loads before sign-in.** Every page and every save checks for one of two approved Google accounts on the server.
- **The database can't be read on its own.** Descriptions, names and amounts are encrypted with AES-256-GCM. Each value is tied to its own row, so two amounts can't be swapped unnoticed. Dates and categories stay readable.
- **Moving money isn't spending it.** Transfers between the couple's accounts are matched and left out of totals. Unclear ones are left for a person to decide.
- **A failed bank never shows as $0.** It keeps its last balance and is marked out of date.
- **The demo can't open real accounts.** Demo mode turns itself off when a database is connected.

## Tests

```bash
npm test                # money rules, budgets, bills and encryption
npm run test:demo       # the demo opens, and refuses every change
npm run check:private   # no keys, addresses or bank files
```

These need Postgres 17, plus Python 3.13 packages in `.venv`:

```bash
python3 -m venv .venv && .venv/bin/pip install -r tools/requirements.txt
createdb finance_dashboard_test
(cd tools && ../.venv/bin/python -m pytest)   # redaction, bank feed and weekly update
npm run test:lock                             # tries to break in, signed out and as the wrong person
npm run test:outage                           # explains database failures
```

## Built with AI

I made this with Claude Code. I decided what it should do, how private it had to be and how it should look, then tested each version and asked for changes. Claude wrote most of the code and tests.
