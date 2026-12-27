export const COLLECTION = "linkedin_tokens";

const ID = "current";

/**
 * The login saved from the LinkedIn page. Kept in the database, or in memory
 * until Indiekit restarts if there is none.
 */
export class TokenStore {
  #inMemory;

  /**
   * @param {Function} getCollection - Returns the collection, if there is a
   *   database. A function, as Indiekit opens it after plug-ins are initialised
   */
  constructor(getCollection) {
    this.getCollection = getCollection;
  }

  /**
   * @param {object} token - Response from LinkedIn
   * @param {string} token.access_token - Access token
   * @param {number} [token.expires_in] - Lifetime, in seconds
   */
  async save({ access_token, expires_in }) {
    const now = Date.now();
    const doc = {
      _id: ID,
      access_token,
      updated_at: new Date(now).toISOString(),
      ...(expires_in && {
        expires_at: new Date(now + expires_in * 1000).toISOString(),
      }),
    };

    this.#inMemory = doc;
    await this.getCollection()?.replaceOne({ _id: ID }, doc, { upsert: true });
  }

  /**
   * @returns {Promise<{accessToken: string, updatedAt: string, expiresAt?: string, isExpired: boolean}|undefined>} Login
   */
  async get() {
    const collection = this.getCollection();
    const doc = collection
      ? await collection.findOne({ _id: ID })
      : this.#inMemory;
    if (!doc?.access_token) return;

    return {
      accessToken: doc.access_token,
      updatedAt: doc.updated_at,
      expiresAt: doc.expires_at,
      isExpired: Date.parse(doc.expires_at) <= Date.now(),
    };
  }
}
