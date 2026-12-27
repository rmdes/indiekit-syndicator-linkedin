const AUTHORIZATION_URL = "https://www.linkedin.com/oauth/v2/authorization";
const TOKEN_URL = "https://www.linkedin.com/oauth/v2/accessToken";

/**
 * Get URL of the page where LinkedIn asks for permission
 * @param {object} parameters - Parameters
 * @param {string} parameters.clientId - Client ID
 * @param {string} parameters.redirectUri - Callback URL
 * @param {string[]} parameters.scopes - Scopes
 * @param {string} parameters.state - Value LinkedIn should send back
 * @returns {string} URL
 */
export const getAuthorizationUrl = ({
  clientId,
  redirectUri,
  scopes,
  state,
}) => {
  const query = Object.entries({
    response_type: "code",
    client_id: clientId,
    redirect_uri: redirectUri,
    scope: scopes.join(" "),
    state,
  })
    // Not URLSearchParams: LinkedIn does not accept `+` for a space in scopes
    .map(([key, value]) => `${key}=${encodeURIComponent(value)}`)
    .join("&");

  return `${AUTHORIZATION_URL}?${query}`;
};

/**
 * Exchange an authorization code for an access token
 * @param {object} parameters - Parameters
 * @param {string} parameters.clientId - Client ID
 * @param {string} parameters.clientSecret - Client secret
 * @param {string} parameters.code - Authorization code
 * @param {string} parameters.redirectUri - Callback URL used to get the code
 * @returns {Promise<{access_token: string, expires_in?: number}>} Token
 */
export const requestToken = async ({
  clientId,
  clientSecret,
  code,
  redirectUri,
}) => {
  const response = await fetch(TOKEN_URL, {
    method: "POST",
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: redirectUri,
      client_id: clientId,
      client_secret: clientSecret,
    }),
    signal: AbortSignal.timeout(15_000),
  });
  const body = await response.json().catch(() => ({}));

  if (!response.ok || !body.access_token) {
    throw new Error(
      body.error_description || body.error || `HTTP ${response.status}`,
    );
  }

  return body;
};
