import { execFileSync } from "node:child_process";
import { afterEach, mock, test } from "node:test";
import assert from "node:assert/strict";

import LinkedInSyndicator from "../index.js";
import { getApiVersion } from "../lib/linkedin.js";
import { escapeText, findPreviewImage } from "../lib/utils.js";

const NOW = Date.parse("2026-12-27T00:00:00Z");
const TOKEN = { _id: "current", access_token: "saved", expires_at: "2027-02-01T00:00:00.000Z", updated_at: "2026-12-03T00:00:00.000Z" };

/** Indiekit whose database opens after plug-ins are initialised */
const start = async (options, doc) => {
  const docs = doc ? [doc] : [];
  let open = false;
  const collection = {
    findOne: async ({ _id }) => docs.find((each) => each._id === _id) ?? null,
    replaceOne: async ({ _id }, replacement, { upsert }) => {
      assert.equal(upsert, true);
      assert.ok(!Object.values(replacement).includes(undefined));
      docs.splice(0, 1, replacement);
    },
  };
  const added = [];
  const plugin = new LinkedInSyndicator({ clientId: "id", clientSecret: "secret", authorName: "Ada", ...options });
  plugin.init({
    addCollection: (name) => added.push(name),
    addEndpoint: () => added.push("endpoint"),
    addSyndicator: () => added.push("syndicator"),
    collections: { get: () => (open && doc !== false ? collection : undefined) },
  });
  assert.deepEqual(added, ["linkedin_tokens", "endpoint", "syndicator"]);
  open = true;
  return { plugin, docs };
};

/** Stand-in for LinkedIn, and for the author’s website */
const linkedin = (answers = {}) => {
  const requests = [];
  mock.method(globalThis, "fetch", async (url, { method = "GET", headers = {}, body } = {}) => {
    headers = new Headers(headers);
    requests.push({ url: String(url), method, headers, body: typeof body === "string" ? JSON.parse(body) : body });
    const json = (data, init) => Response.json(data, init);
    const path = String(url).replace(/^https:\/\/(api|www)\.linkedin\.com/, "");
    if (answers[path]) return answers[path]();
    if (path === "/v2/userinfo") return json({ sub: "ada1", name: "Ada" });
    if (path === "/rest/posts") return new Response(null, { status: 201, headers: { "x-restli-id": "urn%3Ali%3Ashare%3A1" } });
    if (path === "/rest/images?action=initializeUpload") return json({ value: { uploadUrl: "https://upload.example/1", image: "urn:li:image:1" } });
    if (path === "/oauth/v2/accessToken") return json({ access_token: "new", expires_in: 5_184_000 });
    if (path === "https://example.com/a") return new Response('<meta property="og:image" content="https://example.com/og.png">');
    return new Response("ok");
  });
  return requests;
};

/** Call a route as Express would */
const visit = async (plugin, path, { query = {}, session = {} } = {}) => {
  const layer = plugin.routes.stack.find((each) => each.route?.path === path);
  const response = {
    locals: { __: (key) => key },
    redirect(url) { this.location = url; },
    render(view, locals) { Object.assign(this, { view, page: locals }); },
  };
  const request = { query, session, app: { locals: { application: { url: "https://kit.example" } } } };
  await layer.route.stack[0].handle(request, response, (error) => { throw error; });
  return { ...response, session };
};

const note = { "post-type": "note", url: "https://example.com/n", content: { html: "<p>Hi</p>" } };

mock.timers.enable({ apis: ["Date"], now: NOW });
afterEach(() => mock.restoreAll());

test("uses a version of the API that exists, and is not about to be switched off", () => {
  // Versions last a year, and LinkedIn does not release one in December
  for (const [date, version] of [
    ["2026-12-27", "202609"],
    ["2027-01-31", "202610"],
    ["2027-02-01", "202611"],
    ["2027-03-31", "202611"],
    ["2027-04-01", "202701"],
  ]) {
    assert.equal(getApiVersion(new Date(date)), version, date);
  }
});

test("escapes text for LinkedIn, and keeps hashtags", () => {
  assert.equal(escapeText("a (b) [c] {d} <e> @f *g* ~h~ i|j \\"), "a \\(b\\) \\[c\\] \\{d\\} \\<e\\> \\@f \\*g\\* \\~h\\~ i\\|j \\\\");
  assert.equal(escapeText("#indieweb and (#café), #snake_case"), "{hashtag|\\#|indieweb} and \\({hashtag|\\#|café}\\), {hashtag|\\#|snake\\_case}");
  assert.equal(escapeText("C# is #1, https://a.example/x_y#top"), "C\\# is \\#1, https://a.example/x\\_y\\#top");
});

test("posts a note with the saved login", async () => {
  const { plugin } = await start({}, TOKEN);
  const requests = linkedin();
  assert.equal(await plugin.syndicate(note), "https://www.linkedin.com/feed/update/urn:li:share:1/");
  const { headers, body } = requests.at(-1);
  assert.equal(headers.get("authorization"), "Bearer saved");
  assert.equal(headers.get("linkedin-version"), "202609");
  assert.equal(headers.get("x-restli-protocol-version"), "2.0.0");
  assert.deepEqual([body.author, body.commentary, body.content], ["urn:li:person:ada1", "Hi\n\nhttps://example.com/n", undefined]);
});

test("posts an article as a card with an image", async () => {
  const { plugin } = await start({ postsAPIVersion: "202611" }, TOKEN);
  const requests = linkedin();
  await plugin.syndicate({ "post-type": "article", url: "https://example.com/a", name: "Title (1)", summary: "Sum (2)" });
  const upload = requests.find((each) => each.method === "PUT");
  assert.equal(upload.url, "https://upload.example/1");
  const { headers, body } = requests.at(-1);
  assert.equal(headers.get("linkedin-version"), "202611");
  assert.equal(body.commentary, "Sum \\(2\\)\n\nhttps://example.com/a");
  assert.deepEqual(body.content.article, { source: "https://example.com/a", title: "Title (1)", description: "Sum (2)", thumbnail: "urn:li:image:1" });
});

test("prefers the saved login, unless it expired", async () => {
  const used = async (options, doc) => {
    const { plugin } = await start(options, doc);
    const requests = linkedin();
    await plugin.syndicate(note);
    mock.restoreAll();
    return requests[0].headers.get("authorization").replace("Bearer ", "");
  };
  const expired = { ...TOKEN, expires_at: "2026-12-26T00:00:00.000Z" };
  assert.equal(await used({ accessToken: "set" }, TOKEN), "saved");
  assert.equal(await used({ accessToken: "set" }, expired), "set");
  assert.equal(await used({ accessToken: "set" }), "set");

  linkedin();
  await assert.rejects((await start({}, expired)).plugin.syndicate(note), /expired.*\/linkedin/);
  await assert.rejects((await start({})).plugin.syndicate(note), /Not connected.*\/linkedin/);
});

test("says why LinkedIn refused a post", async () => {
  const { plugin } = await start({}, TOKEN);
  linkedin({ "/rest/posts": () => Response.json({ message: "Too long" }, { status: 400 }) });
  await assert.rejects(plugin.syndicate(note), /Too long/);
  mock.restoreAll();
  linkedin({ "/v2/userinfo": () => Response.json({ message: "Revoked" }, { status: 401 }) });
  await assert.rejects(plugin.syndicate(note), /Revoked.*reconnect.*\/linkedin/i);
});

test("shows whether the login works", async () => {
  const status = async (options, doc) => (await visit((await start(options, doc)).plugin, "/")).page.status;
  assert.equal(await status({}, TOKEN), "connected");
  assert.equal(await status({}, { ...TOKEN, expires_at: "2026-12-26T00:00:00.000Z" }), "expired");
  assert.equal(await status({ accessToken: "set" }), "configured");
  assert.equal(await status({}), "disconnected");
  assert.equal(await status({}, false), "disconnected");
  const { page } = await visit((await start({})).plugin, "/", { query: { error: "100%" } });
  assert.equal(page.error, "100%");
});

test("logs in", async () => {
  const { plugin, docs } = await start({});
  const { location, session } = await visit(plugin, "/auth");
  const url = new URL(location);
  assert.equal(url.origin + url.pathname, "https://www.linkedin.com/oauth/v2/authorization");
  assert.ok(location.includes("scope=openid%20profile%20w_member_social"), "LinkedIn does not accept + for a space");
  const { state, ...sent } = Object.fromEntries(url.searchParams);
  assert.deepEqual(sent, { response_type: "code", client_id: "id", redirect_uri: "https://kit.example/linkedin/callback", scope: "openid profile w_member_social" });

  const requests = linkedin();
  const done = await visit(plugin, "/callback", { query: { code: "c", state }, session });
  assert.equal(done.location, "/linkedin?success=true");
  assert.deepEqual(Object.fromEntries(requests[0].body), { grant_type: "authorization_code", code: "c", redirect_uri: "https://kit.example/linkedin/callback", client_id: "id", client_secret: "secret" });
  assert.deepEqual(docs, [{ _id: "current", access_token: "new", updated_at: "2026-12-27T00:00:00.000Z", expires_at: "2027-02-25T00:00:00.000Z" }]);

  await plugin.syndicate(note);
  assert.equal(requests.at(-1).headers.get("authorization"), "Bearer new");
});

test("logs in without a database, until Indiekit restarts", async () => {
  const { plugin } = await start({}, false);
  const { location, session } = await visit(plugin, "/auth");
  const requests = linkedin();
  await visit(plugin, "/callback", { query: { code: "c", state: new URL(location).searchParams.get("state") }, session });
  await plugin.syndicate(note);
  assert.equal(requests.at(-1).headers.get("authorization"), "Bearer new");
});

test("refuses a login it did not start, and reports errors", async () => {
  const { plugin, docs } = await start({});
  const requests = linkedin({ "/oauth/v2/accessToken": () => Response.json({ error_description: "100% wrong" }, { status: 400 }) });
  const at = async (query, session) => decodeURIComponent((await visit(plugin, "/callback", { query, session })).location);
  assert.match(await at({ code: "c", state: "x" }, { linkedinOauthState: "y" }), /error=.*state/i);
  assert.match(await at({ code: "c" }, {}), /error=.*state/i);
  assert.match(await at({ error: "user_cancelled", error_description: "Cancelled" }), /error=Cancelled/);
  assert.equal(requests.length, 0);
  assert.match(await at({ code: "c", state: "y" }, { linkedinOauthState: "y" }), /100% wrong/);
  assert.equal(docs.length, 0);
  const { location } = await visit((await start({ clientSecret: undefined })).plugin, "/auth");
  assert.match(location, /^\/linkedin\?error=/);
});

test("takes the author from the environment, unless options say otherwise", () => {
  const info = (options) =>
    JSON.parse(
      execFileSync(
        process.execPath,
        ["--input-type=module", "-e", `import P from "./index.js"; console.log(JSON.stringify(new P(${JSON.stringify(options)}).info))`],
        { env: { ...process.env, LINKEDIN_AUTHOR_NAME: "Ada", LINKEDIN_AUTHOR_PROFILE_URL: "https://www.linkedin.com/in/ada" } },
      ),
    );
  const { name, uid, error } = info({});
  assert.deepEqual([name, uid, error], ["Ada", "https://www.linkedin.com/in/ada", undefined]);
  assert.equal(info({ authorName: "Grace" }).name, "Grace");
});

test("finds the preview image of a page, wherever it is", () => {
  const og = '<meta property="og:image" content="https://example.com/a.png?w=1&amp;h=2">';
  const twitter = "<meta name='twitter:image' content='https://example.com/b.png'>";
  for (const [html, image] of [
    [`<!doctype html><html lang="en"><head><title>A</title>${twitter}${og}</head><body><p>Text</p></body></html>`, "https://example.com/a.png?w=1&h=2"],
    [`<html><head>${twitter}</head><body></body></html>`, "https://example.com/b.png"],
    [`<!doctype html><title>No head or body tags</title>${og}<p>Text`, "https://example.com/a.png?w=1&h=2"],
    [`<html><head><!-- ${og} --><meta property="og:image" content=""></head></html>`, undefined],
    ["<p>Nothing</p>", undefined],
    ["", undefined],
  ]) assert.equal(findPreviewImage(html), image, html);
});
