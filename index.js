import process from "node:process";
import { IndiekitError } from "@indiekit/error";
import express from "express";
import { linkedinController } from "./lib/controllers/linkedin.js";
import { LinkedIn } from "./lib/linkedin.js";
import { COLLECTION, TokenStore } from "./lib/token.js";

const defaults = {
  accessToken: process.env.LINKEDIN_ACCESS_TOKEN,
  characterLimit: 3000,
  checked: false,
  authorName: process.env.LINKEDIN_AUTHOR_NAME || "",
  authorProfileUrl: process.env.LINKEDIN_AUTHOR_PROFILE_URL || "",
  clientId: process.env.LINKEDIN_CLIENT_ID,
  clientSecret: process.env.LINKEDIN_CLIENT_SECRET,
  mountPath: "/linkedin",
  scopes: ["openid", "profile", "w_member_social"],
};

export default class LinkedInSyndicator {
  name = "LinkedIn syndicator";

  /**
   * @param {object} [options] - Plug-in options
   * @param {string} [options.accessToken] - LinkedIn access token
   * @param {number} [options.characterLimit] - Character limit (default 3000)
   * @param {boolean} [options.checked] - Check syndicator in UI
   * @param {string} [options.postsAPIVersion] - LinkedIn API version (YYYYMM)
   * @param {string} [options.clientId] - Client ID of your LinkedIn app
   * @param {string} [options.clientSecret] - Client secret of your LinkedIn app
   * @param {string} [options.mountPath] - Path of page to connect to LinkedIn
   * @param {string[]} [options.scopes] - Permissions to ask for
   * @param {string} [options.authorName] - Author display name
   * @param {string} [options.authorProfileUrl] - LinkedIn profile URL
   */
  constructor(options = {}) {
    this.options = { ...defaults, ...options };
    this.mountPath = this.options.mountPath;
  }

  get environment() {
    return [
      "LINKEDIN_ACCESS_TOKEN",
      "LINKEDIN_AUTHOR_NAME",
      "LINKEDIN_AUTHOR_PROFILE_URL",
      "LINKEDIN_CLIENT_ID",
      "LINKEDIN_CLIENT_SECRET",
    ];
  }

  get navigationItems() {
    return { href: this.mountPath, text: "LinkedIn" };
  }

  get routes() {
    const router = express.Router();
    const controller = linkedinController(this.options, this.tokens);

    router.get("/", controller.view);
    router.get("/auth", controller.authorize);
    router.get("/callback", controller.callback);

    return router;
  }

  get info() {
    const name = this.options.authorName || "LinkedIn user";
    const uid = this.options.authorProfileUrl || "https://www.linkedin.com/";
    const url = this.options.authorProfileUrl || "https://www.linkedin.com/";

    const info = {
      checked: this.options.checked,
      name,
      uid,
      service: {
        name: "LinkedIn",
        photo: "/assets/@rmdes-indiekit-syndicator-linkedin/icon.svg",
        url: "https://www.linkedin.com/",
      },
      user: {
        name,
        url,
      },
    };

    if (!this.options.authorName) {
      info.error = "Author name not configured";
    }

    return info;
  }

  get prompts() {
    return [
      {
        type: "text",
        name: "authorName",
        message: "What is your name on LinkedIn?",
      },
      {
        type: "text",
        name: "authorProfileUrl",
        message: "What is your LinkedIn profile URL?",
        validate: (value) =>
          URL.canParse(value)
            ? true
            : "Enter a valid URL, e.g. https://www.linkedin.com/in/yourname",
      },
    ];
  }

  async #getAccessToken() {
    const saved = await this.tokens.get();
    if (saved && !saved.isExpired) return saved.accessToken;
    if (this.options.accessToken) return this.options.accessToken;

    throw new IndiekitError(
      `${saved ? "The connection to LinkedIn has expired" : "Not connected to LinkedIn"}. Connect at ${this.mountPath}`,
      { status: 401 },
    );
  }

  async syndicate(properties) {
    try {
      const linkedin = new LinkedIn({
        accessToken: await this.#getAccessToken(),
        characterLimit: this.options.characterLimit,
        postsAPIVersion: this.options.postsAPIVersion,
      });

      return await linkedin.post(properties);
    } catch (error) {
      const isRefused =
        error.status === 401 && !(error instanceof IndiekitError);
      throw new IndiekitError(
        isRefused
          ? `${error.message}. Reconnect at ${this.mountPath}`
          : error.message,
        { cause: error, plugin: this.name, status: error.status || 500 },
      );
    }
  }

  init(Indiekit) {
    this.tokens = new TokenStore(() => Indiekit.collections.get(COLLECTION));

    Indiekit.addCollection(COLLECTION);
    Indiekit.addEndpoint(this);
    Indiekit.addSyndicator(this);
  }
}
