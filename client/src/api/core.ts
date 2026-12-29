import camelcaseKeys from "camelcase-keys";
import snakecaseKeys from "snakecase-keys";
import type { z } from "zod";

/**
 * GET `path` (relative to the API root) and validate the JSON body against `schema`.
 * Throws an `ApiError` subclass on failure.
 */
export const apiGet = async <T extends z.ZodType>(
  path: string,
  schema: T,
  options: ApiRequestOptions = {},
): Promise<z.infer<T>> => {
  const response = await fetchOk(path, options);
  return decodeJson(response, schema);
};

/**
 * POST `path` with a JSON body and validate the response against `schema`.
 * Body keys are camelCase here and snake_cased on the wire.
 */
export const apiPost = async <T extends z.ZodType>(
  path: string,
  schema: T,
  body: JsonBody,
  options: ApiRequestOptions = {},
): Promise<z.infer<T>> => {
  const response = await fetchOk(path, { ...options, method: "POST", body });
  return decodeJson(response, schema);
};

/** Like {@link apiPost}, but a PATCH. */
export const apiPatch = async <T extends z.ZodType>(
  path: string,
  schema: T,
  body: JsonBody,
  options: ApiRequestOptions = {},
): Promise<z.infer<T>> => {
  const response = await fetchOk(path, { ...options, method: "PATCH", body });
  return decodeJson(response, schema);
};

/** Like {@link apiPost}, but a PUT. */
export const apiPut = async <T extends z.ZodType>(
  path: string,
  schema: T,
  body: JsonBody,
  options: ApiRequestOptions = {},
): Promise<z.infer<T>> => {
  const response = await fetchOk(path, { ...options, method: "PUT", body });
  return decodeJson(response, schema);
};

/** POST `path` with a JSON body. The response has no body (`204`). */
export const apiPostVoid = async (
  path: string,
  body: JsonBody,
  options: ApiRequestOptions = {},
): Promise<void> => {
  await fetchOk(path, { ...options, method: "POST", body });
};

/** DELETE `path`. The response has no body (`204`). */
export const apiDelete = async (
  path: string,
  options: ApiRequestOptions = {},
): Promise<void> => {
  await fetchOk(path, { ...options, method: "DELETE" });
};

/** GET a file by a URL from {@link buildApiUrl}. */
export const fetchBlob = async (
  url: string,
  options: Pick<FetchOptions, "signal" | "cache"> = {},
): Promise<Blob> => {
  const response = await fetchUrlOk(url, options);
  try {
    return await response.blob();
  } catch (cause) {
    throw toNetworkError(cause, `GET ${url}`);
  }
};

/** Absolute URL of an API endpoint, for places that load it themselves (`<a href>`, `<img src>`). */
export const buildApiUrl = (path: string, query?: ApiQuery): string =>
  API_ROOT + buildPath(path, query);

/** Encodes each segment, keeping the slashes between them. */
export const encodePath = (path: string): string =>
  path
    .split("/")
    .filter((segment) => segment.length > 0)
    .map(encodeURIComponent)
    .join("/");

/**
 * Query-string values. `undefined` is dropped. Keys are camelCase here and
 * snake_cased at the wire boundary, like response bodies.
 */
export type ApiQuery = Record<string, string | number | boolean | undefined>;

export interface ApiRequestOptions {
  signal?: AbortSignal;
  query?: ApiQuery;
}

/** Base class so callers can `catch (e) { if (e instanceof ApiError) ... }`. */
export class ApiError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = new.target.name;
  }
}

/** Network-level failure: offline, DNS, fetch threw, etc. */
export class NetworkError extends ApiError {}

/** Server returned a non-2xx response with a `{ code, message }` body. */
export class HttpError extends ApiError {
  readonly status: number;
  /** The server's machine-readable code, like `"NotFound"`. `null` if the body was unreadable. */
  readonly code: string | null;

  constructor(status: number, message: string | null, code: string | null) {
    super(message ?? `HTTP ${status}`);
    this.status = status;
    this.code = code;
  }
}

export type FieldError = {
  /** Machine-readable, like `"NameTaken"`. */
  code: string;
  /** What to show when there is no better copy for `code`. */
  message: string;
};

/** The server refused some fields of the request. */
export class ValidationError extends HttpError {
  /** Field name in camelCase → what is wrong with it. */
  readonly fields: Record<string, FieldError>;

  constructor(
    status: number,
    message: string | null,
    code: string | null,
    fields: Record<string, FieldError>,
  ) {
    super(status, message, code);
    this.fields = fields;
  }
}

/** Server returned a 2xx but the body didn't match the expected schema. */
export class DecodeError extends ApiError {
  readonly issues: z.core.$ZodIssue[];
  readonly raw: unknown;

  constructor(issues: z.core.$ZodIssue[], raw: unknown) {
    super(`Response did not match schema: ${formatIssues(issues)}`);
    this.issues = issues;
    this.raw = raw;
  }
}

const API_ROOT = "/api";

const DEV_DELAY_MAX_MS = 200;

type JsonBody = Record<string, string | number | boolean | null>;

interface FetchOptions extends ApiRequestOptions {
  method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  body?: JsonBody;
  cache?: RequestCache;
}

const fetchOk = (path: string, options: FetchOptions): Promise<Response> =>
  fetchUrlOk(buildApiUrl(path, options.query), options);

const fetchUrlOk = async (
  url: string,
  options: Omit<FetchOptions, "query">,
): Promise<Response> => {
  const method = options.method ?? "GET";
  if (import.meta.env.DEV) {
    // Local responses are instant; this surfaces loading states and races.
    const delay = Math.random() * DEV_DELAY_MAX_MS;
    await new Promise((resolve) => setTimeout(resolve, delay));
  }

  let response: Response;
  try {
    response = await fetch(url, {
      method,
      signal: options.signal,
      cache: options.cache,
      headers: options.body
        ? { "content-type": "application/json" }
        : undefined,
      body: options.body
        ? JSON.stringify(snakecaseKeys(options.body))
        : undefined,
    });
  } catch (cause) {
    throw toNetworkError(cause, `${method} ${url}`);
  }

  if (!response.ok) {
    throw await readErrorBody(response);
  }
  return response;
};

/** Aborts stay as they are, so callers can tell them from failures. */
const toNetworkError = (cause: unknown, request: string): unknown =>
  cause instanceof DOMException && cause.name === "AbortError"
    ? cause
    : new NetworkError(`${request} failed`, { cause });

const buildPath = (path: string, query: ApiQuery | undefined): string => {
  if (!query) {
    return path;
  }

  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(snakecaseKeys(query))) {
    if (value !== undefined) {
      params.append(key, String(value));
    }
  }

  const qs = params.toString();
  return qs ? `${path}?${qs}` : path;
};

const readErrorBody = async (response: Response): Promise<HttpError> => {
  let raw: unknown;
  try {
    raw = await response.json();
  } catch {
    return new HttpError(response.status, null, null);
  }

  const body =
    raw && typeof raw === "object"
      ? (raw as {
          code?: string;
          message?: string;
          fields?: Record<string, FieldError>;
        })
      : null;
  const message = body?.message ?? null;
  const code = body?.code ?? null;
  return body?.fields
    ? new ValidationError(
        response.status,
        message,
        code,
        camelcaseKeys(body.fields),
      )
    : new HttpError(response.status, message, code);
};

const decodeJson = async <T extends z.ZodType>(
  response: Response,
  schema: T,
): Promise<z.infer<T>> => {
  let raw: unknown;
  try {
    raw = await response.json();
  } catch (cause) {
    throw new DecodeError([], cause);
  }

  // The wire is snake_case (Rust convention); the rest of the client is camelCase.
  // Converting at this single boundary keeps snake_case keys out of schemas and components.
  const body =
    raw && typeof raw === "object"
      ? camelcaseKeys(raw as Record<string, unknown>, { deep: true })
      : raw;
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    throw new DecodeError(parsed.error.issues, body);
  }
  return parsed.data;
};

const formatIssues = (issues: z.core.$ZodIssue[]): string =>
  issues
    .map((issue) => `${issue.path.join(".") || "<root>"}: ${issue.message}`)
    .join("; ");
