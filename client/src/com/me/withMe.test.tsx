import { createRoot, type ReactNode } from "react";
import { act } from "react/testing";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { Me } from "../../api/auth.io";
import { nullthrows } from "../../core/helpers/nullthrows";
import { MeContext, type MeState } from "./context";
import { withMe } from "./withMe";

vi.mock("../layout/Frame", () => ({
  Frame: ({ children }: { children: ReactNode }) => <main>{children}</main>,
}));
vi.mock("../feedback/ErrorToast", () => ({
  ErrorToast: ({ error, onRetry }: { error: Error; onRetry: () => void }) => (
    <button onClick={onRetry}>{error.message}</button>
  ),
}));
vi.mock("../feedback/Preloader", () => ({ Preloader: () => <i>loading</i> }));

const bob: Me = {
  id: 1,
  login: "bob",
  name: "Bob",
  email: null,
  permissions: 1,
};

const Page = withMe(
  () => <b>page</b>,
  () => <b>login</b>,
);

let cleanup: (() => Promise<void>) | null = null;

const mount = async (state: MeState, retry = vi.fn()): Promise<HTMLElement> => {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  cleanup = async () => {
    await act(() => root.unmount());
    host.remove();
  };
  const value = { ...state, retry, setMe: vi.fn() };
  await act(() =>
    root.render(
      <MeContext.Provider value={value}>
        <Page />
      </MeContext.Provider>,
    ),
  );
  return host;
};

afterEach(async () => {
  await cleanup?.();
  cleanup = null;
});

describe("withMe", () => {
  it("shows only a preloader while loading", async () => {
    const host = await mount({ me: null, isLoading: true, error: null });
    expect(host.textContent).toBe("loading");
  });

  it("shows the login form when nobody is signed in", async () => {
    const host = await mount({ me: null, isLoading: false, error: null });
    expect(host.textContent).toBe("login");
  });

  it("shows the page to a signed-in user", async () => {
    const host = await mount({ me: bob, isLoading: false, error: null });
    expect(host.textContent).toBe("page");
  });

  it("offers a retry instead of the login form after a failure", async () => {
    // The user may well be signed in, so a login form would mislead.
    const retry = vi.fn();
    const error = new Error("offline");
    const host = await mount({ me: null, isLoading: false, error }, retry);
    expect(host.textContent).toBe("offline");

    // The button asks the server again.
    await act(() => nullthrows(host.querySelector("button")).click());
    expect(retry).toHaveBeenCalledOnce();
  });
});
