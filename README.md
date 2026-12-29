# @rmdes/indiekit-syndicator-linkedin

Posts your notes and articles to LinkedIn from [Indiekit](https://getindiekit.com), with a page to connect your LinkedIn account.

It replaces `@rmdes/indiekit-endpoint-linkedin`, see [Upgrading](#upgrading-from-10).

## Installation

```sh
npm install @rmdes/indiekit-syndicator-linkedin
```

Add the plug-in to your Indiekit configuration:

```js
export default {
  plugins: ["@rmdes/indiekit-syndicator-linkedin"],
  "@rmdes/indiekit-syndicator-linkedin": {
    authorName: "Your Name",
    authorProfileUrl: "https://www.linkedin.com/in/yourname",
  },
};
```

Requires Node.js 22.1 or later. With a database, MongoDB or SQLite, your connection to LinkedIn survives a restart of Indiekit.

## Connect to LinkedIn

You need a LinkedIn app of your own. It is free, and takes a few minutes:

1. [Create an app](https://www.linkedin.com/developers/apps/new). LinkedIn asks for a company page; if you have none, choose ‘Default Company Page’.
2. In the ‘Products’ tab, request access to ‘Share on LinkedIn’ and ‘Sign In with LinkedIn using OpenID Connect’.
3. In the ‘Auth’ tab, add the address of your Indiekit server followed by `/linkedin/callback` to the redirect URLs, for example `https://indiekit.example/linkedin/callback`.
4. From the same tab, copy the client ID and client secret to the environment variables `LINKEDIN_CLIENT_ID` and `LINKEDIN_CLIENT_SECRET` of your Indiekit server, and restart it.
5. In Indiekit, go to ‘LinkedIn’ and choose ‘Connect to LinkedIn’.

**You need to connect again every 60 days.** LinkedIn only allows approved partners to do this automatically. The ‘LinkedIn’ page shows when your connection expires.

If a proxy in front of Indiekit only forwards some paths, add `/linkedin` to them.

## What is posted

- **Articles** are posted as a card with a link, title, description and image. The image is the post's photo, or else the `og:image` of its page. The text above the card is the post's summary, or else its content.
- **Notes**, and any other type of post, are posted as text, followed by a link to the post.

Hashtags in your text become hashtags on LinkedIn.

## Options

| Option             | Type       | Description                                                                                                              |
| :----------------- | :--------- | :----------------------------------------------------------------------------------------------------------------------- |
| `authorName`       | `string`   | Your name on LinkedIn. _Required_, defaults to `LINKEDIN_AUTHOR_NAME`.                                                   |
| `authorProfileUrl` | `string`   | Address of your LinkedIn profile. Defaults to `LINKEDIN_AUTHOR_PROFILE_URL`.                                             |
| `clientId`         | `string`   | Client ID of your LinkedIn app. Defaults to `LINKEDIN_CLIENT_ID`.                                                        |
| `clientSecret`     | `string`   | Client secret of your LinkedIn app. Defaults to `LINKEDIN_CLIENT_SECRET`.                                                |
| `accessToken`      | `string`   | Access token to use when you haven't connected on the ‘LinkedIn’ page. _Optional_, defaults to `LINKEDIN_ACCESS_TOKEN`.  |
| `checked`          | `boolean`  | Select LinkedIn by default when you create a post. _Optional_, defaults to `false`.                                      |
| `characterLimit`   | `number`   | Longest text to post. _Optional_, defaults to `3000`.                                                                    |
| `mountPath`        | `string`   | Path of the ‘LinkedIn’ page. _Optional_, defaults to `/linkedin`.                                                        |
| `postsAPIVersion`  | `string`   | [Version of LinkedIn's API](https://learn.microsoft.com/en-us/linkedin/marketing/versioning), as `YYYYMM`. _Optional_, defaults to a recent one. |
| `scopes`           | `string[]` | Permissions to ask for. _Optional_, defaults to `["openid", "profile", "w_member_social"]`.                              |

Keep the client secret and access token in environment variables, not in your configuration file.

## Upgrading from 1.0

1. Remove `@rmdes/indiekit-endpoint-linkedin` from your plug-ins. This plug-in now has its page.
2. If you had set options for it, such as `mountPath`, move them to `@rmdes/indiekit-syndicator-linkedin`.

You don't need to connect again or change your LinkedIn app: the address of the page and the saved connection are the same.

Version 1.0 stops working on 15 January 2027, when LinkedIn switches off the version of its API it uses.

## Credits

Based on the LinkedIn syndicator and endpoint [Giacomo Debidda](https://giacomodebidda.com) wrote for [Indiekit](https://github.com/getindiekit/indiekit/pull/752).

## License

MIT
