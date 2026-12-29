import { SearchOutlined, UserOutlined } from "@ant-design/icons";
import { Link } from "react-router";

import { routes } from "../../core/routes";
import { IconButton } from "../core/IconButton";
import { IconLink } from "../core/IconLink";
import { useMeContextX } from "../me/context";
import { UserMenu } from "../me/UserMenu";
import { Gap } from "./Gap";

import styles from "./AppRow.module.css";

/**
 * The app-wide top row: the brand link, then the search and the user menu, or a
 * login link when nobody is signed in. Only the brand shows while the user is
 * unknown.
 */
export const AppRow = () => {
  const { me, isLoading, error } = useMeContextX();
  const isSignedOut = !me && !isLoading && !error;

  return (
    <header className={styles.root}>
      <Link className={styles.brand} to={routes.home()}>
        <img className={styles.logo} src="/favicon.svg" alt="" />
        NASpresso
      </Link>
      <Gap />
      {me && (
        <>
          {/* TODO: open the search. */}
          <IconButton icon={<SearchOutlined />} label="Search" size="medium" />
          <UserMenu me={me} />
        </>
      )}
      {isSignedOut && (
        <IconLink
          icon={<UserOutlined />}
          label="Log in"
          size="medium"
          to={routes.home()}
        />
      )}
    </header>
  );
};
