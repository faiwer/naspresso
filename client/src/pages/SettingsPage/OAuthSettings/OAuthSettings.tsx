import { useState } from "react";

import { getOAuthProviderSettings } from "../../../api/oauth";
import { ErrorToast } from "../../../com/feedback/ErrorToast";
import { Preloader } from "../../../com/feedback/Preloader";
import { OAUTH_PROVIDERS } from "../../../com/oauth/providers";
import { useAsyncData } from "../../../core/hooks/useAsyncData";
import { SettingsSection } from "../layout/SettingsSection";
import { ProviderForm } from "./ProviderForm";

export const OAuthSettings = () => {
  const [attempt, setAttempt] = useState(0);
  const { data, isLoading, error } = useAsyncData(
    (signal) => getOAuthProviderSettings({ signal }),
    [attempt],
  );

  return (
    <SettingsSection title="OAuth">
      {isLoading && <Preloader />}
      {error && (
        <ErrorToast
          error={error}
          onRetry={() => setAttempt((prev) => prev + 1)}
        />
      )}
      {data &&
        OAUTH_PROVIDERS.map((provider) => (
          <ProviderForm
            key={provider.id}
            provider={provider}
            settings={
              data.find((item) => item.provider === provider.id) ?? null
            }
          />
        ))}
    </SettingsSection>
  );
};
