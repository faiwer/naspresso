import { createRoot, type ReactNode } from "react";
import { act } from "react/testing";
import { afterEach, describe, expect, it, vi } from "vitest";

import { logout } from "../../api/auth";
import type { Me } from "../../api/auth.io";
import { nullthrows } from "../../core/helpers/nullthrows";
import { MeContext, type MeState } from "../me/context";
import { AppRow } from "./AppRow";

vi.mock("../../api/auth", () => ({ logout: vi.fn(async () => {}) }));
vi.mock("../../core/hooks/useErrorToast", () => ({ useErrorToast: vi.fn() }));
vi.mock("@ant-design/icons", () => ({
  LogoutOutlined: () => null,
  SearchOutlined: () => null,
  SettingOutlined: () => null,
  UserOutlined: () => null,
}));
vi.mock("react-router", () => ({
  Link: ({ to, ...rest }: { to: string; children: ReactNode }) => (
    <a href={to} {...rest} />
  ),
}));
vi.mock("antd", () => ({
  Dropdown: ({ children, menu }: DropdownProps) => (
    <>
      {children}
      {menu.items.map(({ key, type, label, onClick }) =>
        type ? (
          <p key={key ?? type}>{label}</p>
        ) : (
          <button key={key} role="menuitem" onClick={onClick}>
            {label}
          </button>
        ),
      )}
    </>
  ),
}));

type DropdownProps = {
  children: ReactNode;
  menu: {
    items: {
      key?: string;
      type?: "group" | "divider";
      label?: ReactNode;
      onClick?: () => void;
    }[];
  };
};

const bob: Me = {
  id: 1,
  login: "bob",
  name: "Bob",
  email: null,
  permissions: 1,
};

let cleanup: (() => Promise<void>) | null = null;

const mount = async (state: MeState, setMe = vi.fn()): Promise<HTMLElement> => {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  cleanup = async () => {
    await act(() => root.unmount());
    host.remove();
  };
  const value = { ...state, retry: vi.fn(), setMe };
  await act(() =>
    root.render(
      <MeContext.Provider value={value}>
        <AppRow />
      </MeContext.Provider>,
    ),
  );
  return host;
};

const findControl = (host: HTMLElement, label: string) =>
  host.querySelector<HTMLElement>(`[aria-label="${label}"]`);

afterEach(async () => {
  await cleanup?.();
  cleanup = null;
  vi.clearAllMocks();
});

describe("AppRow", () => {
  it("offers only a login link when nobody is signed in", async () => {
    const host = await mount({ me: null, isLoading: false, error: null });
    expect(findControl(host, "Log in")?.getAttribute("href")).toBe("/");
    expect(findControl(host, "Search")).toBeNull();
    expect(findControl(host, "Account")).toBeNull();
  });

  it("offers no login link when the user couldn't be loaded", async () => {
    // The user may well be signed in, so the link would mislead.
    const error = new Error("offline");
    const host = await mount({ me: null, isLoading: false, error });
    expect(findControl(host, "Log in")).toBeNull();
    expect(findControl(host, "Search")).toBeNull();
  });

  it("shows whose account it is", async () => {
    const host = await mount({ me: bob, isLoading: false, error: null });
    expect(host.textContent).toContain("Bob");
  });

  it("links a signed-in user to the settings", async () => {
    const host = await mount({ me: bob, isLoading: false, error: null });
    expect(host.querySelector('a[href="/settings"]')).not.toBeNull();
  });

  it("logs a signed-in user out from the menu", async () => {
    const setMe = vi.fn();
    const host = await mount({ me: bob, isLoading: false, error: null }, setMe);
    expect(findControl(host, "Search")).not.toBeNull();
    expect(findControl(host, "Log in")).toBeNull();

    // Forgetting the user before the server drops the session would let a
    // reload sign them back in.
    const response = Promise.withResolvers<void>();
    vi.mocked(logout).mockReturnValueOnce(response.promise);
    const items = host.querySelectorAll<HTMLElement>("[role=menuitem]");
    const item = Array.from(items).find((it) => it.textContent === "Log out");
    await act(() => nullthrows(item).click());
    expect(logout).toHaveBeenCalledOnce();
    expect(setMe).not.toHaveBeenCalled();

    // The server's answer ends the session on the page too.
    await act(() => response.resolve());
    expect(setMe).toHaveBeenCalledWith(null);
  });
});
