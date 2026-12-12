<img src="assets/icon.svg" width="64" height="64" alt="lookwright icon">


# lookwright

lookwright locks how your site looks. If an AI agent (or anyone) changes a color, a font or the padding, the check fails until a person approves the change.

```
npx lookwright record http://localhost:3000/ http://localhost:3000/pricing
npx lookwright check
```

`record` opens each page in Chromium at desktop and phone size and saves the style of every kind of element to `look.json`. Commit that file. `check` does it again and fails on any difference. You get plain text, not a picture to squint at:

```
changed  /pricing @ phone  button.primary
         padding-top: 12px -> 10px
added    / @ desktop  div.promo
```

Adding content is not a change. A new paragraph looks like the old ones, so it passes. A paragraph that looks different does not.

## When the change was wanted

Run `record` again, and say who asked for it in the commit message:

```
git commit -am "Bigger buy button" -m 'Approved-look: Joshua, "make the buy button bigger"'
```

`lookwright gate` fails when `look.json` changed in a commit without that line. Run `check` and `gate` in CI. To make sure only people can approve, list `look.json` in CODEOWNERS.

## For agents

Put this in your AGENTS.md or CLAUDE.md:

```
Run `npx lookwright check` before you finish. If it fails and nobody asked
for a visual change, fix the code. Never run `lookwright record` yourself.
```

Two more commands help agents prove their work:

- `lookwright prove <url> --expect "text"` prints JSON proof that a page is live: status, title, headings, console errors. It fails if the text is missing. Paste it instead of "it's deployed".
- `lookwright doctor` checks Node, Playwright and the browser. If Playwright's own browser build is missing, lookwright uses your installed Chrome instead of failing.

## Options

- `--base http://localhost:4173` checks the saved pages on another server, like CI.
- `--viewports desktop,phone` (default), or sizes like `1280x800,375x667`.
- `--file look.json` sets the baseline path. `--json` gives machine output.

The first run needs a browser: `npx playwright install chromium`.

lookwright is built on [Playwright](https://playwright.dev). It is not a Microsoft project. MIT licensed.
