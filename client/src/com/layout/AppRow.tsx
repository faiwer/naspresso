import { SearchOutlined, UserOutlined } from "@ant-design/icons";
import { Link } from "react-router";

import { routes } from "../../core/routes";
import { IconButton } from "../core/IconButton";
import { useMeContextX } from "../me/context";
import { Gap } from "./Gap";

import styles from "./AppRow.module.css";

/**
 * The app-wide top row: the brand link and the account controls, which appear once the
 * user is loaded.
 */
export const AppRow = () => {
  const { isLoading } = useMeContextX();

  return (
    <header className={styles.root}>
      <Link className={styles.brand} to={routes.home()}>
        <img className={styles.logo} src="/favicon.svg" alt="" />
        NASpresso
      </Link>
      <Gap />
      {!isLoading && (
        <>
          {/* TODO: open the search. */}
          <IconButton icon={<SearchOutlined />} label="Search" size="medium" />
          {/* TODO: log in, and show the user menu once there is a session. */}
          <IconButton icon={<UserOutlined />} label="Log in" size="medium" />
        </>
      )}
    </header>
  );
};
