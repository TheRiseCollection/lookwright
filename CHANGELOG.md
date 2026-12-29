# Changelog

## 0.3.0

- `check` fails when a page shows less than half of the element kinds it had (a blank page used to pass), when a saved page or size was not measured, and when a page or size is not in `look.json`.
- `check` fails when a kind of button, field or form is gone. A kind is a tag plus its classes, so a changed class counts. Other kinds that are gone still pass.
- `gate` exits 2 on a shallow clone. It used to skip and pass, which is what a default CI checkout got. Fetch the full history: `fetch-depth: 0`.
- `gate` on main itself checks the last commit. It used to check nothing.
- `--serve` answers 404 for a page that is not in the folder. It used to serve the home page. A folder with only an `index.html`, or with a `200.html`, still gets its one page for every address. For a single-page app with other `.html` files beside it, add `--spa`; the 404 error says so.
- `--serve` no longer crashes on an address with a bare percent sign.
- `--serve` stops its server after an error. The command used to hang.

## 0.2.1

- New banner in the same format as the other RISE packages, loaded from an absolute URL so it shows on the npm page too.

## 0.2.0

- A style is now the set of values an element kind uses on the page, so two button sizes are not a change.
- Kinds that disappear are not changes; brand new kinds are listed as `new` and fail only with `--strict`.
- Image-like boxes that had one size everywhere must keep it.
- `--serve <dir>` checks a built site folder by path, no server needed.
- `gate` skips shallow clones (CI checkouts with no history).
- Shorter package description, and the README has more personality.

## 0.1.0

- First release: `record`, `check`, `gate`, `prove` and `doctor`.
- Falls back to installed Chrome when Playwright's own browser build is missing.
