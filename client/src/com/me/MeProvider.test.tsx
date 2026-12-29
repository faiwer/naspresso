import { createRoot, useLayoutEffect } from "react";
import { act } from "react/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { getMe } from "../../api/auth";
import type { Me } from "../../api/auth.io";
import { nullthrows } from "../../core/helpers/nullthrows";
import { useMeContextX, type MeContextValue } from "./context";
import { MeProvider } from "./MeProvider";

vi.mock("../../api/auth", () => ({ getMe: vi.fn() }));
vi.mock("../../core/errors/trackError", () => ({ trackError: vi.fn() }));

const bob: Me = {
  id: 1,
  login: "bob",
  name: "Bob",
  email: null,
  permissions: 1,
};

const probe: { context: MeContextValue | null } = { context: null };
let cleanup: (() => Promise<void>) | null = null;

const Probe = () => {
  const context = useMeContextX();
  useLayoutEffect(() => {
    probe.context = context;
  }, [context]);
  return null;
};

const current = (): MeContextValue => nullthrows(probe.context);

const mount = async (): Promise<void> => {
  const root = createRoot(document.createElement("div"));
  cleanup = async () => {
    await act(() => root.unmount());
  };
  await act(() =>
    root.render(
      <MeProvider>
        <Probe />
      </MeProvider>,
    ),
  );
};

beforeEach(() => {
  vi.mocked(getMe).mockReset();
  probe.context = null;
});

afterEach(async () => {
  await cleanup?.();
  cleanup = null;
});

describe("MeProvider", () => {
  it("loads the signed-in user and follows a logout", async () => {
    // The page opens with a live session.
    vi.mocked(getMe).mockResolvedValue(bob);
    await mount();
    expect(current()).toMatchObject({ me: bob, isLoading: false });

    // A logout must not need another request.
    await act(() => current().setMe(null));
    expect(current().me).toBeNull();
    expect(getMe).toHaveBeenCalledOnce();
  });

  it("reports a failure apart from an anonymous user, and can retry", async () => {
    // A dead server must not look like a signed-out user.
    vi.mocked(getMe).mockRejectedValueOnce(new Error("offline"));
    await mount();
    expect(current().error).toEqual(new Error("offline"));

    // The server is back.
    vi.mocked(getMe).mockResolvedValueOnce(bob);
    await act(() => current().retry());
    expect(current()).toMatchObject({ me: bob, error: null });
  });
});
