import { useState } from "react";

import { getOAuthLinks, getOAuthProviders } from "../../../api/oauth";
import { ErrorToast } from "../../../com/feedback/ErrorToast";
import { Preloader } from "../../../com/feedback/Preloader";
import { useAsyncData } from "../../../core/hooks/useAsyncData";
import { SettingsSection } from "../layout/SettingsSection";
import { AccountList } from "./AccountList";

/** The OAuth accounts the user can sign in with. */
export const ConnectedAccounts = () => {
  const [attempt, setAttempt] = useState(0);
  const { data, isLoading, error } = useAsyncData(
    async (signal) => {
      const [links, providers] = await Promise.all([
        getOAuthLinks({ signal }),
        getOAuthProviders({ signal }),
      ]);
      return { links, providers };
    },
    [attempt],
  );

  return (
    <SettingsSection title="Connected accounts">
      {isLoading && <Preloader />}
      {error && (
        <ErrorToast
          error={error}
          onRetry={() => setAttempt((prev) => prev + 1)}
        />
      )}
      {data && (
        <AccountList initialLinks={data.links} enabledIds={data.providers} />
      )}
    </SettingsSection>
  );
};
