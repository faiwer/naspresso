import { ConnectedAccounts } from "./ConnectedAccounts";
import { PasswordSettings } from "./PasswordSettings";

import styles from "./AuthorizationSettings.module.css";

export const AuthorizationSettings = () => (
  <div className={styles.root}>
    <PasswordSettings />
    <ConnectedAccounts />
  </div>
);
