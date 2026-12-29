import { createContext, useContext } from "react";

import type { Me } from "../../api/auth.io";
import { nullthrows } from "../../core/helpers/nullthrows";

/** Loading, loaded (`me` is `null` when nobody is signed in), or failed. */
export type MeState =
  | { me: null; isLoading: true; error: null }
  | { me: Me | null; isLoading: false; error: null }
  | { me: null; isLoading: false; error: Error };

export type MeContextValue = MeState & {
  /** Ask the server again after a failure. */
  retry: () => void;
  /** Store the outcome of a login or a logout. */
  setMe: (me: Me | null) => void;
};

export const MeContext = createContext<MeContextValue | null>(null);

/** Throws outside {@link MeProvider}. */
export const useMeContextX = (): MeContextValue =>
  nullthrows(
    useContext(MeContext),
    "useMeContextX must be used inside MeProvider",
  );

/** For components that render only for a signed-in user, throws otherwise. */
export const useMeX = (): { me: Me; setMe: MeContextValue["setMe"] } => {
  const { me, setMe } = useMeContextX();
  return { me: nullthrows(me, "useMeX needs a signed-in user"), setMe };
};
