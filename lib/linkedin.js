import {
  createNoteContent,
  createArticleContent,
  escapeText,
  fetchOpenGraphImage,
} from "./utils.js";

const API_URL = "https://api.linkedin.com";

/**
 * Get a version of LinkedIn’s API that works today. LinkedIn releases one each
 * month, except in December, and switches it off a year later. This uses the
 * one from 3 months ago, so that there is no version to update every year.
 * @param {Date} [date] - Date
 * @returns {string} Version (YYYYMM)
 * @see {@link https://learn.microsoft.com/en-us/linkedin/marketing/integrations/migrations#api-migration-status}
 */
export const getApiVersion = (date = new Date()) => {
  const then = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() - 3));
  const month = Math.min(then.getUTCMonth() + 1, 11);
  return `${then.getUTCFullYear()}${String(month).padStart(2, "0")}`;
};

export class LinkedIn {
  /**
   * @param {object} options
   * @param {string} options.accessToken - LinkedIn access token
   * @param {number} [options.characterLimit] - Character limit (default 3000)
   * @param {string} [options.postsAPIVersion] - API version string (YYYYMM)
   */
  constructor(options) {
    this.accessToken = options.accessToken;
    this.characterLimit = options.characterLimit || 3000;
    this.postsAPIVersion = options.postsAPIVersion || getApiVersion();
  }

  /**
   * Make a request to LinkedIn’s API
   * @param {string} path - Path
   * @param {object} [body] - Data to post
   * @returns {Promise<Response>} Response
   */
  async #request(path, body) {
    const response = await fetch(`${API_URL}${path}`, {
      headers: {
        Authorization: `Bearer ${this.accessToken}`,
        "LinkedIn-Version": this.postsAPIVersion,
        "X-Restli-Protocol-Version": "2.0.0",
        ...(body && { "Content-Type": "application/json" }),
      },
      ...(body && { method: "POST", body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(30_000),
    });

    if (!response.ok) {
      const { message } = await response.json().catch(() => ({}));
      throw Object.assign(
        new Error(`LinkedIn: ${message || `HTTP ${response.status}`}`),
        { status: response.status },
      );
    }

    return response;
  }

  /**
   * Get URN of the user who gave permission
   * The /userinfo endpoint is unversioned and requires the `openid` OAuth scope
   * @returns {Promise<string>} LinkedIn author URN
   */
  async getAuthor() {
    const response = await this.#request("/v2/userinfo");
    const { sub } = await response.json();
    return `urn:li:person:${sub}`;
  }

  /**
   * Create a post on LinkedIn
   * @param {string} author - LinkedIn author URN
   * @param {string} text - Post text content
   * @param {object} [article] - Article to show as a card
   * @param {string} article.source - Article URL
   * @param {string} article.title - Article title
   * @param {string} article.description - Article description
   * @param {string} [article.thumbnail] - LinkedIn image URN for thumbnail
   * @returns {Promise<string>} Syndicated post URL
   */
  async createPost(author, text, article) {
    const response = await this.#request("/rest/posts", {
      author,
      commentary: escapeText(text),
      visibility: "PUBLIC",
      distribution: {
        feedDistribution: "MAIN_FEED",
        targetEntities: [],
        thirdPartyDistributionChannels: [],
      },
      ...(article && { content: { article } }),
      lifecycleState: "PUBLISHED",
      isReshareDisabledByAuthor: false,
    });
    const id = decodeURIComponent(response.headers.get("x-restli-id"));
    return `https://www.linkedin.com/feed/update/${id}/`;
  }

  /**
   * Upload an image to LinkedIn via the Images API
   * @param {string} ownerUrn - Owner URN (urn:li:person:{id})
   * @param {string} imageUrl - URL of the image to upload
   * @returns {Promise<string|null>} LinkedIn image URN or null on failure
   */
  async uploadImage(ownerUrn, imageUrl) {
    try {
      const imageResponse = await fetch(imageUrl, {
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; IndiekitBot/1.0)",
        },
        redirect: "follow",
        signal: AbortSignal.timeout(15000),
      });

      if (!imageResponse.ok) return null;

      const imageBuffer = await imageResponse.arrayBuffer();

      // Initialize the upload via LinkedIn Images API
      const initResponse = await this.#request(
        "/rest/images?action=initializeUpload",
        { initializeUploadRequest: { owner: ownerUrn } },
      );
      const { uploadUrl, image: imageUrn } = (await initResponse.json()).value;

      // Upload the binary image to the provided URL
      const uploadResponse = await fetch(uploadUrl, {
        method: "PUT",
        headers: {
          Authorization: `Bearer ${this.accessToken}`,
          "Content-Type": "application/octet-stream",
        },
        body: imageBuffer,
        signal: AbortSignal.timeout(30_000),
      });

      if (!uploadResponse.ok) return null;

      return imageUrn;
    } catch {
      return null;
    }
  }

  /**
   * Resolve a thumbnail image URN for an article post
   * Tries: 1) post photo property, 2) OG image from article URL
   * @param {string} ownerUrn - Owner URN
   * @param {object} properties - JF2 post properties
   * @returns {Promise<string|null>} LinkedIn image URN or null
   */
  async getArticleThumbnail(ownerUrn, properties) {
    // Try post's featured photo first
    if (properties.photo) {
      const photo = Array.isArray(properties.photo)
        ? properties.photo[0]
        : properties.photo;
      const photoUrl = typeof photo === "string" ? photo : photo?.url;
      if (photoUrl) {
        const urn = await this.uploadImage(ownerUrn, photoUrl);
        if (urn) return urn;
      }
    }

    // Fall back to OG image from the article URL
    if (properties.url) {
      const ogImageUrl = await fetchOpenGraphImage(properties.url);
      if (ogImageUrl) {
        return this.uploadImage(ownerUrn, ogImageUrl);
      }
    }

    return null;
  }

  /**
   * Post to LinkedIn — dispatches to the appropriate post type
   * @param {object} properties - JF2 post properties
   * @returns {Promise<string>} Syndicated post URL
   */
  async post(properties) {
    const authorUrn = await this.getAuthor();

    const postType = properties["post-type"];

    if (postType === "article") {
      const article = createArticleContent(properties);
      const commentary = createNoteContent(properties, {
        characterLimit: this.characterLimit,
        isArticle: true,
      });

      // Resolve thumbnail: post photo → OG image → none
      const thumbnail = await this.getArticleThumbnail(authorUrn, properties);
      if (thumbnail) {
        article.thumbnail = thumbnail;
      }

      return this.createPost(authorUrn, commentary, article);
    }

    // Default: note (text-only post)
    const commentary = createNoteContent(properties, {
      characterLimit: this.characterLimit,
    });
    return this.createPost(authorUrn, commentary);
  }
}
