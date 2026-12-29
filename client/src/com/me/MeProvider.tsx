import { useMemo, useStableCallback, useState, type ReactNode } from "react";

import { getMe } from "../../api/auth";
import type { Me } from "../../api/auth.io";
import { trackError } from "../../core/errors/trackError";
import { useAsyncEffect } from "../../core/hooks/useAsyncEffect";
import { MeContext, type MeState } from "./context";

type MeProviderProps = {
  children: ReactNode;
};

/** Asks the server who is signed in. Mount once, around the whole tree. */
export const MeProvider = ({ children }: MeProviderProps) => {
  const [state, setState] = useState<MeState>(LOADING);
  const [attempt, setAttempt] = useState(0);

  const setMe = useStableCallback((me: Me | null) =>
    setState({ me, isLoading: false, error: null }),
  );
  const retry = useStableCallback(() => setAttempt((prev) => prev + 1));

  useAsyncEffect(
    async (signal) => {
      setState(LOADING);
      try {
        const me = await getMe({ signal });
        if (!signal.aborted) {
          setMe(me);
        }
      } catch (err) {
        if (signal.aborted) return;
        trackError(err, { feature: "me", origin: "MeProvider" });
        const error = err instanceof Error ? err : new Error(String(err));
        setState({ me: null, isLoading: false, error });
      }
    },
    [attempt],
  );

  const value = useMemo(
    () => ({ ...state, retry, setMe }),
    [state, retry, setMe],
  );

  return <MeContext.Provider value={value}>{children}</MeContext.Provider>;
};

const LOADING: MeState = { me: null, isLoading: true, error: null };
