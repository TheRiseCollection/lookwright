<img src="assets/icon.svg" width="64" height="64" alt="lookwright icon">


# lookwright

You asked your AI agent to fix a typo. It also made the buttons rounder, swapped your font and "tidied up" the spacing. It says it didn't touch the CSS.

lookwright checks. It locks how your site looks, catches every change the agent swears it didn't make, and only lets a person approve it.

```
npx lookwright record http://localhost:3000/ http://localhost:3000/pricing
npx lookwright check
```

`record` opens each page in Chromium at desktop and phone size and saves the style of every kind of element to `look.json`. Commit it. `check` does it again and fails on any difference, in plain text an agent can't argue with:

```
changed  /pricing @ phone  button.primary
         padding-top: 12px -> 10px
added    / @ desktop  div.promo
```

New content isn't a change. A new paragraph that looks like the others passes. A paragraph that suddenly looks "modern" doesn't.

## When you actually wanted the change

Run `record` again and sign off on it in the commit message:

```
git commit -am "Bigger buy button" -m 'Approved-look: Joshua, "make the buy button bigger"'
```

`lookwright gate` fails when `look.json` changed without that line. Run `check` and `gate` in CI. Agents can type too, so list `look.json` in CODEOWNERS and a person has to approve it for real.

## Tell your agent

Paste this into AGENTS.md or CLAUDE.md:

```
Run `npx lookwright check` before you say you're done. If it fails and nobody
asked for a visual change, you changed something you shouldn't have. Put it back.
Never run `lookwright record` yourself.
```

## "It's deployed," it said

- `lookwright prove <url> --expect "text"` prints JSON proof that a page is actually live: status, title, headings, console errors. It fails if the text isn't there. Receipts, not vibes.
- `lookwright doctor` checks Node, Playwright and the browser. If Playwright's browser build is missing (it usually is), lookwright uses your installed Chrome instead of giving up.

## Options

- `--base http://localhost:4173` checks the saved pages on another server, like CI.
- `--viewports desktop,phone` (default), or sizes like `1280x800,375x667`.
- `--file look.json` sets the baseline path. `--json` gives machine output.

The first run needs a browser: `npx playwright install chromium`.

Built on [Playwright](https://playwright.dev) by THE RISE COLLECTION. Not a Microsoft project. MIT licensed.
