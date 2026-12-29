import { App } from "antd";
import { useState } from "react";

import { useAsyncEffect } from "../../core/hooks/useAsyncEffect";

/**
 * Shows how an OAuth flow ended, then removes the outcome from the URL, so a
 * refresh doesn't show it again. Mount once, before the routes. A flow can end on
 * any page, even on the login form.
 */
export const OAuthReturnHandler = () => {
  const { notification } = App.useApp();
  // Read before the effects, because a redirect like the one from `/` drops the
  // query in its own.
  const [{ success, error }] = useState(readOutcome);

  useAsyncEffect(() => {
    if (success == null && error == null) return;

    if (error != null) {
      notification.error({
        title: "Authorization failed",
        description: ERRORS[error] ?? ERRORS.failed,
        placement: "bottomRight",
      });
    } else {
      notification.success({
        title: SUCCESSES[success ?? ""] ?? "Done",
        placement: "bottomRight",
      });
    }

    // Not a router navigation, which would undo such a redirect.
    const url = new URL(location.href);
    url.searchParams.delete(SUCCESS_PARAM);
    url.searchParams.delete(ERROR_PARAM);
    history.replaceState(history.state, "", url);
  }, []);

  return null;
};

const SUCCESS_PARAM = "oauth";
const ERROR_PARAM = "oauth_error";

const readOutcome = () => {
  const params = new URLSearchParams(location.search);
  return { success: params.get(SUCCESS_PARAM), error: params.get(ERROR_PARAM) };
};

// Both mirror `FlowOutcome` in `server/src/routes/oauth/return_to_app.rs`.
const SUCCESSES: Record<string, string> = {
  logged_in: "Signed in",
  linked: "Account connected",
};

const ERRORS: Record<string, string> = {
  not_linked:
    "This account isn't connected to any user. Sign in with your password and connect it in the settings.",
  banned:
    "This account is disabled. Contact the administrator if you think that's a mistake.",
  link_taken: "This account is already connected to another user.",
  denied: "You cancelled the request.",
  bad_state: "The request has expired. Please try again.",
  signed_out: "Sign in and try again.",
  failed: "Something went wrong. Please try again.",
};
