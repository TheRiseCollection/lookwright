<img src="https://raw.githubusercontent.com/TheRiseCollection/lookwright/main/assets/social-preview.png" alt="lookwright: catch your AI agent changing how your site looks">

# lookwright

**Your AI agent is a great coder and a terrible witness.**

You asked it to fix a typo. It fixed the typo. It also rounded every button, swapped your font for Inter and "tightened up" the spacing. Then it said: *"Done! I only changed the typo."*

lookwright is the receipt.

```
npx lookwright record http://localhost:3000/ http://localhost:3000/pricing
npx lookwright check
```

`record` takes a snapshot of how your site looks (every color, font, padding and border, on desktop and phone) and saves it to `look.json`. `check` takes another one and tells on whoever changed something:

```
changed  /pricing @ phone  button.primary
         padding-top: 12px -> 10px
new      / @ desktop  div.promo
```

No screenshots to squint at, no "it looks the same to me." Just the property, the old value and the new one.

Adding content is fine. A new blog post that looks like the others passes. A blog post that got a surprise "modern refresh" doesn't. A brand new kind of element is listed as `new`; add `--strict` to fail on those too. Things that vanish count as well: a buy button that is gone, a page that came up blank or a page nobody recorded all fail. A kind is its tag plus its classes, so a button, field or form whose class changed counts as gone too.

## You actually wanted the change?

Re-record and sign for it:

```
git commit -am "Bigger buy button" -m 'Approved-look: Joshua, "make the buy button bigger"'
```

`lookwright gate` fails if `look.json` changed without a signature. In CI it needs the full history (`fetch-depth: 0` on `actions/checkout`); on a shallow clone it exits 2. Your agent can type too, of course, so put `look.json` in CODEOWNERS and a real person has to approve it.

## House rules for your agent

Paste into AGENTS.md or CLAUDE.md:

```
Run `npx lookwright check` before you say you're done.
If it fails and nobody asked for a visual change, put it back.
Never run `lookwright record`. That's not your call.
```

## "It's deployed!" Sure it is.

- `lookwright prove <url> --expect "Black Friday"` returns JSON proof the page is live and says what it should: status, title, headings, console errors. No text, no pass.
- `lookwright doctor` checks Node, Playwright and the browser. Playwright's browser build missing again? lookwright quietly uses your installed Chrome.

## Options

- `--serve build` serves a built site folder itself, so pages are just paths: `lookwright record --serve build / /pricing`. A page that is not in the folder is a 404; for a single-page app add `--spa`, and `index.html` answers for every page.
- `--base http://localhost:4173` checks the saved pages on another server, like in CI.
- `--strict` also fails on kinds of elements the saved look never had.
- `--viewports desktop,phone` (default), or sizes like `1280x800,375x667`.
- `--file look.json` and `--json` for machine output.

First run needs a browser: `npx playwright install chromium`.

Built on [Playwright](https://playwright.dev) by [THE RISE COLLECTION](https://www.therisecollection.co). Not a Microsoft project. MIT licensed.
