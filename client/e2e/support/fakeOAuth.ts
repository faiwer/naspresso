import { createHash } from "node:crypto";
import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";

import { OAUTH_PORT, OAUTH_URL } from "./env";

/**
 * Starts a stand-in for the real providers. The server finds it through
 * `OAUTH_ENDPOINT_BASE`, at `/{provider}/authorize|token|userinfo|emails`.
 *
 * It agrees to every request at once, so a flow is a chain of redirects that
 * ends in the app.
 */
export const startFakeOAuth = async (): Promise<FakeOAuth> => {
  let state = makeState();

  const server = createServer((request, response) => {
    answer(request, response, state).catch((error: unknown) =>
      sendJson(response, 500, { error: String(error) }),
    );
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(OAUTH_PORT, "127.0.0.1", resolve);
  });

  return {
    useAccount: (account) => {
      state.account = account;
    },
    setConsent: (consent) => {
      state.consent = consent;
    },
    breakTokenExchange: () => {
      state.isTokenExchangeBroken = true;
    },
    reset: () => {
      state = makeState();
    },
    close: () =>
      new Promise((resolve) => {
        server.close(() => resolve());
        // The browser and the server keep theirs open for reuse.
        server.closeAllConnections();
      }),
  };
};

export type FakeOAuth = {
  /** Whose account the next flows return. */
  useAccount: (account: OAuthAccount) => void;
  setConsent: (consent: Consent) => void;
  /** Makes the provider fail after the user has agreed. */
  breakTokenExchange: () => void;
  /** Forgets everything the previous test did. */
  reset: () => void;
  close: () => Promise<void>;
};

/** An account at a provider. */
export type OAuthAccount = {
  /** Digits only, because GitHub's ids are numbers. */
  id: string;
  name: string;
  /** A verified one. */
  email: string;
};

/**
 * - `allow`: agree at once.
 * - `deny`: refuse at once.
 * - `ask`: show a page with an "Allow" link, so a test can do something in the
 *   middle of a flow.
 */
type Consent = "allow" | "deny" | "ask";

/** The only credentials that the providers accept. */
export const OAUTH_CLIENT = { id: "e2e-client", secret: "e2e-secret" };

type State = {
  account: OAuthAccount | null;
  consent: Consent;
  isTokenExchangeBroken: boolean;
  grants: Map<string, Grant>;
  accountByToken: Map<string, OAuthAccount>;
};

/** What an authorization code stands for. */
type Grant = {
  account: OAuthAccount;
  codeChallenge: string | null;
  redirectUri: string;
};

const makeState = (): State => ({
  account: null,
  consent: "allow",
  isTokenExchangeBroken: false,
  grants: new Map(),
  accountByToken: new Map(),
});

const answer = async (
  request: IncomingMessage,
  response: ServerResponse,
  state: State,
): Promise<void> => {
  const url = new URL(request.url ?? "/", OAUTH_URL);
  const [, provider, endpoint] = url.pathname.split("/");

  switch (endpoint) {
    case "authorize":
      return authorize(url, response, state);
    case "token":
      return exchangeCode(request, await readBody(request), response, state);
    case "userinfo":
    case "emails": {
      const token = request.headers.authorization?.replace(/^Bearer /, "");
      const account = state.accountByToken.get(token ?? "");
      if (!account) return sendJson(response, 401, { error: "invalid_token" });

      const body =
        endpoint === "emails"
          ? getGithubEmails(account)
          : getUserinfo(provider, account);
      return sendJson(response, 200, body);
    }
    default:
      return sendJson(response, 404, { error: `no route ${url.pathname}` });
  }
};

const authorize = (url: URL, response: ServerResponse, state: State): void => {
  const { account, consent } = state;
  const redirectUri = url.searchParams.get("redirect_uri");
  if (!account || !redirectUri) {
    return sendJson(response, 400, {
      error: account ? "no redirect_uri" : "call useAccount() first",
    });
  }

  if (url.searchParams.get("client_id") !== OAUTH_CLIENT.id) {
    return sendJson(response, 400, { error: "unknown client_id" });
  }

  const callback = new URL(redirectUri);
  callback.searchParams.set("state", url.searchParams.get("state") ?? "");
  if (consent === "deny") {
    callback.searchParams.set("error", "access_denied");
  } else {
    const code = crypto.randomUUID();
    state.grants.set(code, {
      account,
      codeChallenge: url.searchParams.get("code_challenge"),
      redirectUri,
    });
    callback.searchParams.set("code", code);
  }

  if (consent === "ask") {
    response.writeHead(200, { "content-type": "text/html" });
    const href = callback.href.replaceAll("&", "&amp;");
    response.end(`<!doctype html><a href="${href}">Allow</a>`);
    return;
  }

  response.writeHead(302, { location: callback.href });
  response.end();
};

/** As strict as the real providers, so a wrong request fails here too. */
const exchangeCode = (
  request: IncomingMessage,
  body: string,
  response: ServerResponse,
  state: State,
): void => {
  if (state.isTokenExchangeBroken) {
    return sendJson(response, 503, { error: "temporarily_unavailable" });
  }

  const params = new URLSearchParams(body);
  if (!hasClientCredentials(request, params)) {
    return sendJson(response, 401, { error: "invalid_client" });
  }

  const code = params.get("code") ?? "";
  const grant = state.grants.get(code);
  // A code works only once.
  state.grants.delete(code);
  const challenge = createHash("sha256")
    .update(params.get("code_verifier") ?? "")
    .digest("base64url");
  if (
    grant?.codeChallenge !== challenge ||
    grant.redirectUri !== params.get("redirect_uri")
  ) {
    return sendJson(response, 400, { error: "invalid_grant" });
  }

  const token = crypto.randomUUID();
  state.accountByToken.set(token, grant.account);
  sendJson(response, 200, { access_token: token, token_type: "Bearer" });
};

/** They come in the `Authorization` header or in the body. */
const hasClientCredentials = (
  request: IncomingMessage,
  params: URLSearchParams,
): boolean => {
  const basic = request.headers.authorization?.replace(/^Basic /, "");
  const [id, secret] = basic
    ? Buffer.from(basic, "base64").toString().split(":").map(decodeURIComponent)
    : [params.get("client_id"), params.get("client_secret")];
  return id === OAUTH_CLIENT.id && secret === OAUTH_CLIENT.secret;
};

const getUserinfo = (
  provider: string,
  { id, name, email }: OAuthAccount,
): unknown => {
  switch (provider) {
    case "google":
      return { sub: id, name, email, email_verified: true };
    case "github":
      // GitHub doesn't tell here whether the email is verified, so the server
      // must not take this one.
      return { id: Number(id), name, email: `public-${email}` };
    default:
      throw new Error(`The fake ${provider} is not implemented`);
  }
};

const getGithubEmails = ({ email }: OAuthAccount): unknown => [
  { email: `secondary-${email}`, primary: false, verified: true },
  { email, primary: true, verified: true },
];

const readBody = async (request: IncomingMessage): Promise<string> => {
  const chunks: Buffer[] = [];
  for await (const chunk of request) {
    chunks.push(chunk as Buffer);
  }
  return Buffer.concat(chunks).toString();
};

const sendJson = (
  response: ServerResponse,
  status: number,
  body: unknown,
): void => {
  response.writeHead(status, { "content-type": "application/json" });
  response.end(JSON.stringify(body));
};
