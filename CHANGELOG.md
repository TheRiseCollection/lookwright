# Changelog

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
