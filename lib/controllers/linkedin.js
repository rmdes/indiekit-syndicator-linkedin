import { randomUUID } from "node:crypto";

import { getAuthorizationUrl, requestToken } from "../oauth.js";

/**
 * @param {object} options - Plug-in options
 * @param {import("../token.js").TokenStore} tokens - Saved login
 * @returns {object} Controller
 */
export const linkedinController = (options, tokens) => {
  const { accessToken, clientId, clientSecret, mountPath, scopes } = options;

  const getRedirectUri = (request) =>
    request.app.locals.application.url.replace(/\/$/, "") +
    `${mountPath}/callback`;

  const fail = (response, message) =>
    response.redirect(`${mountPath}?error=${encodeURIComponent(message)}`);

  return {
    /** Show whether Indiekit is connected to LinkedIn */
    async view(request, response, next) {
      try {
        const saved = await tokens.get();
        let status = saved ? "connected" : "disconnected";
        if (!saved || saved.isExpired) {
          if (accessToken) status = "configured";
          else if (saved) status = "expired";
        }

        response.render("linkedin", {
          title: "LinkedIn",
          status,
          updatedAt: saved?.updatedAt,
          expiresAt: saved?.expiresAt,
          authHref: `${mountPath}/auth`,
          success:
            request.query.success === "true"
              ? response.locals.__("linkedin.success")
              : undefined,
          error: request.query.error && String(request.query.error),
        });
      } catch (error) {
        next(error);
      }
    },

    /** Send the user to LinkedIn, to give permission */
    authorize(request, response) {
      if (!clientId || !clientSecret) {
        return fail(response, response.locals.__("linkedin.error.credentials"));
      }

      const state = randomUUID();
      request.session.linkedinOauthState = state;

      response.redirect(
        getAuthorizationUrl({
          clientId,
          redirectUri: getRedirectUri(request),
          scopes,
          state,
        }),
      );
    },

    /** Receive the user back from LinkedIn */
    async callback(request, response) {
      const { code, error, error_description, state } = request.query;

      if (error) {
        return fail(response, error_description || error);
      }

      // Only accept an answer to a request made from this browser
      if (!state || state !== request.session.linkedinOauthState) {
        return fail(response, response.locals.__("linkedin.error.state"));
      }

      delete request.session.linkedinOauthState;

      try {
        await tokens.save(
          await requestToken({
            clientId,
            clientSecret,
            code,
            redirectUri: getRedirectUri(request),
          }),
        );
        response.redirect(`${mountPath}?success=true`);
      } catch (error_) {
        fail(
          response,
          `${response.locals.__("linkedin.error.token")} ${error_.message}`,
        );
      }
    },
  };
};
