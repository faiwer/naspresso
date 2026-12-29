import { Divider } from "antd";

import { getOAuthProviders } from "../../api/oauth";
import { useAsyncData } from "../../core/hooks/useAsyncData";
import { useErrorToast } from "../../core/hooks/useErrorToast";
import { ProviderButtons } from "../oauth/ProviderButtons";

import styles from "./OAuthLogin.module.css";

/** Sign-in through the enabled providers. Renders nothing when there are none. */
export const OAuthLogin = () => {
  const { data, error } = useAsyncData(
    (signal) => getOAuthProviders({ signal }),
    [],
  );

  useErrorToast(error, { title: "Couldn't load other ways to sign in" });

  if (error || data?.length === 0) return null;

  return (
    <div className={styles.root}>
      {data && (
        <>
          <Divider className={styles.divider} plain>
            or
          </Divider>
          <ProviderButtons
            className={styles.providers}
            providerIds={data}
            intent="login"
          />
        </>
      )}
    </div>
  );
};
