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
        title: "Couldn't connect the account",
        description: ERRORS[error] ?? ERRORS.failed,
        placement: "bottomRight",
      });
    } else {
      notification.success({
        title: "Account connected",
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

/** Mirrors `FlowOutcome` in `server/src/routes/oauth/return_to_app.rs`. */
const ERRORS: Record<string, string> = {
  link_taken: "This account is already connected to another user.",
  denied: "You cancelled the request.",
  bad_state: "The request has expired. Please try again.",
  signed_out: "Sign in and try again.",
  failed: "Something went wrong. Please try again.",
};
