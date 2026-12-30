import {
  createRoot,
  useEffect,
  useLayoutEffect,
  useState,
  type ReactNode,
} from "react";
import { act } from "react/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Me } from "../../api/auth.io";
import { MeContext } from "../../com/me/context";
import { nullthrows } from "../../core/helpers/nullthrows";
import { SettingsPage } from "./SettingsPage";

vi.mock("../../com/layout/Frame", () => ({
  Frame: ({
    header,
    children,
  }: {
    header?: ReactNode;
    children: ReactNode;
  }) => (
    <main>
      {header}
      {children}
    </main>
  ),
}));

vi.mock("@ant-design/icons", () => ({
  ApiOutlined: () => null,
  LockOutlined: () => null,
  SettingFilled: () => null,
  TeamOutlined: () => null,
  UserOutlined: () => null,
}));

vi.mock("./ProfileSettings/ProfileSettings", () => ({
  ProfileSettings: () => <h2>Profile</h2>,
}));

vi.mock("./AuthorizationSettings/AuthorizationSettings", () => ({
  AuthorizationSettings: () => <h2>Authorization</h2>,
}));

vi.mock("./OAuthSettings/OAuthSettings", () => ({
  OAuthSettings: () => <h2>OAuth</h2>,
}));

vi.mock("./UsersSettings/UsersSettings", () => ({
  UsersSettings: () => <h2>Users</h2>,
}));

type LinkProps = { to: string; children: ReactNode };

const router = vi.hoisted(() => ({
  url: "",
  navigate: (_url: string) => {},
}));

vi.mock("react-router", () => {
  const Link = ({ to, children }: LinkProps) => (
    <a
      href={to}
      onClick={(event) => {
        event.preventDefault();
        router.navigate(to);
      }}
    >
      {children}
    </a>
  );
  return {
    Link,
    NavLink: Link,
    Navigate: ({ to }: { to: string }) => {
      useEffect(() => router.navigate(to), [to]);
      return null;
    },
    useParams: () => ({ section: router.url.split("/")[2] }),
  };
});

/** Re-renders the page on every navigation of the fake router. */
const RoutedPage = () => {
  const [url, setUrl] = useState(router.url);
  // A layout effect, to be ready before the effect of `Navigate`.
  useLayoutEffect(() => {
    router.navigate = (next) => {
      router.url = next;
      setUrl(next);
    };
  }, []);
  return <SettingsPage key={url} />;
};

const bob: Me = {
  id: 1,
  login: "bob",
  name: "Bob",
  email: null,
  permissions: 1,
};
const admin: Me = { ...bob, permissions: 7 };

let cleanup: (() => Promise<void>) | null = null;

type MountOptions = { me: Me; url: string; mobile: boolean };

const mount = async ({ me, url, mobile }: MountOptions) => {
  router.url = url;
  vi.stubGlobal("matchMedia", () => ({
    matches: mobile,
    addEventListener: () => {},
  }));

  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);

  cleanup = async () => {
    await act(() => root.unmount());
    host.remove();
  };

  const value = {
    me,
    isLoading: false as const,
    error: null,
    retry: vi.fn(),
    setMe: vi.fn(),
  };
  await act(() =>
    root.render(
      <MeContext.Provider value={value}>
        <RoutedPage />
      </MeContext.Provider>,
    ),
  );
  return host;
};

const getHeading = (host: HTMLElement) =>
  host.querySelector("h2")?.textContent ?? null;

const findLink = (host: HTMLElement, url: string) =>
  host.querySelector<HTMLElement>(`a[href="${url}"]`);

beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
});

afterEach(async () => {
  await cleanup?.();
  cleanup = null;
  vi.unstubAllGlobals();
});

describe("SettingsPage", () => {
  it("opens the first section on desktop and switches between them", async () => {
    // Desktop has no root view, so the bare URL must lead somewhere.
    const host = await mount({ me: admin, url: "/settings", mobile: false });
    expect(getHeading(host)).toBe("Profile");

    // The sidebar stays available while a section is open.
    await act(() => nullthrows(findLink(host, "/settings/oauth")).click());
    expect(getHeading(host)).toBe("OAuth");
    expect(findLink(host, "/settings/profile")).not.toBeNull();
  });

  it("goes from the list to a section and back on mobile", async () => {
    // The root lists the sections without opening any.
    const host = await mount({ me: admin, url: "/settings", mobile: true });
    expect(getHeading(host)).toBeNull();

    // An open section replaces the list.
    await act(() =>
      nullthrows(findLink(host, "/settings/authorization")).click(),
    );
    expect(getHeading(host)).toBe("Authorization");
    expect(findLink(host, "/settings/profile")).toBeNull();

    // The breadcrumbs are the way back.
    await act(() => nullthrows(findLink(host, "/settings")).click());
    expect(getHeading(host)).toBeNull();
    expect(findLink(host, "/settings/profile")).not.toBeNull();
  });

  it("keeps the system sections away from regular users", async () => {
    // A direct URL must not reveal what the sidebar hides.
    const host = await mount({
      me: bob,
      url: "/settings/oauth",
      mobile: false,
    });
    expect(getHeading(host)).toBe("Profile");
    expect(findLink(host, "/settings/oauth")).toBeNull();
    expect(host.textContent).not.toContain("System");
  });
});
