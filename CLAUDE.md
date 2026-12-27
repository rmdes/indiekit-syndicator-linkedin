# CLAUDE.md

Guidance for working on `@rmdes/indiekit-syndicator-linkedin`. The README describes what it does for users.

One plug-in is both a syndicator (`syndicate()`) and an endpoint (`routes`), as suggested by Indiekit's maintainer on [#752](https://github.com/getindiekit/indiekit/pull/752). It took over `@rmdes/indiekit-endpoint-linkedin` in 1.1.0.

## Files

- `index.js`: options, routes, which access token to use, `syndicate()`
- `lib/linkedin.js`: LinkedIn's API: author, images, posts, and which version to ask for
- `lib/utils.js`: text of a post, escaping, `og:image`
- `lib/oauth.js`: the two OAuth requests
- `lib/token.js`: saved login
- `lib/controllers/linkedin.js`, `views/linkedin.njk`: the ‘LinkedIn’ page

Run the tests with `npm test`. They use a stand-in for LinkedIn; nothing here has a test against the real API.

## Rules

- **API version.** LinkedIn switches a version off a year after its release, and releases none in December. `getApiVersion()` uses the one from 3 months ago. Don't go back to a fixed version.
- **Escaping.** `commentary` is in LinkedIn's [‘little’ format](https://learn.microsoft.com/en-us/linkedin/marketing/community-management/shares/little-text-format): reserved characters need a backslash. `createPost()` escapes, so text elsewhere is plain. The title and description of an article are not in this format.
- **Saved login.** Document `{ _id: "current", access_token, updated_at, expires_at }` in `linkedin_tokens`, unchanged since `endpoint-linkedin` so that nobody needs to connect again. It wins over the `accessToken` option until it expires. Look up the collection when it is needed: Indiekit opens its database after `init()`.
- **`info.uid`** is `authorProfileUrl`. Posts refer to it in `mp-syndicate-to`, so changing it breaks posts waiting to be syndicated.
- **Scopes** are separated by `%20` in the authorization URL, as LinkedIn does not accept `+`.
- LinkedIn only gives refresh tokens to approved partners, so users connect again every 60 days.
