# Releasing

A release is a pushed tag. Nothing is stored: npm trusts the workflow itself (trusted publishing, OIDC), so there is no npm token in the repo.

1. Set `version` in package.json, merge it to main.
2. `git tag v0.1.1 && git push origin v0.1.1`


## One-time setup

Trusted publishing can only be set on a package that exists, so the first publish is manual:

1. From a clone, `npm login`, then `npm publish --access public`.
2. On npmjs.com open the package, Settings, Trusted publishing, and choose GitHub Actions.
3. Fill in organization `TheRiseCollection`, repository `lookwright`, workflow `release.yml`. Leave environment empty. Save.

From the next tag on, the workflow publishes by itself. Optionally, in the same settings page, set publishing access to "Require two-factor authentication and disallow tokens".
