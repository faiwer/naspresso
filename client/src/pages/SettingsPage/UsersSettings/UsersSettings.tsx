import { PlusOutlined } from "@ant-design/icons";
import { Button, Input } from "antd";
import fuzzysort from "fuzzysort";
import { useState } from "react";

import { getUsers } from "../../../api/users";
import type { User } from "../../../api/users.io";
import { ErrorToast } from "../../../com/feedback/ErrorToast";
import { Preloader } from "../../../com/feedback/Preloader";
import { useMeX } from "../../../com/me/context";
import { useAsyncData } from "../../../core/hooks/useAsyncData";
import { SettingsSection } from "../layout/SettingsSection";
import { UserFormModal } from "./UserFormModal";
import { UsersTable } from "./UsersTable";

import styles from "./UsersSettings.module.css";

export const UsersSettings = () => {
  const { me, setMe } = useMeX();
  const [users, setUsers] = useState<User[]>([]);
  const [query, setQuery] = useState("");

  const [isFormOpen, setIsFormOpen] = useState(false);
  // `null` for a new user.
  const [editedUser, setEditedUser] = useState<User | null>(null);

  const [attempt, setAttempt] = useState(0);
  const { data, isLoading, error } = useAsyncData(
    async (signal) => {
      const loaded = await getUsers({ signal });
      if (!signal.aborted) {
        setUsers(loaded);
      }
      return loaded;
    },
    [attempt],
  );

  const openForm = (user: User | null) => {
    setEditedUser(user);
    setIsFormOpen(true);
  };

  const onSaved = (saved: User) => {
    setUsers((prev) =>
      prev.some(({ id }) => id === saved.id)
        ? prev.map((user) => (user.id === saved.id ? saved : user))
        : [saved, ...prev],
    );
    setIsFormOpen(false);
    if (saved.id === me.id) {
      setMe(saved);
    }
  };

  const onDeleted = ({ id }: User) =>
    setUsers((prev) => prev.filter((user) => user.id !== id));

  return (
    <SettingsSection
      title="Users"
      scrollable
      action={
        <div className={styles.actions}>
          <Input.Search
            className={styles.search}
            allowClear
            placeholder="Name, login or email"
            aria-label="Search users"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          <Button
            type="primary"
            icon={<PlusOutlined />}
            aria-label="Add user"
            disabled={data == null}
            onClick={() => openForm(null)}
          />
        </div>
      }
    >
      {isLoading && <Preloader />}
      {error && (
        <ErrorToast
          error={error}
          onRetry={() => setAttempt((prev) => prev + 1)}
        />
      )}
      {data && (
        <UsersTable
          users={filterUsers(users, query)}
          onEdit={openForm}
          onDeleted={onDeleted}
        />
      )}

      <UserFormModal
        open={isFormOpen}
        user={editedUser}
        onSaved={onSaved}
        onClose={() => setIsFormOpen(false)}
      />
    </SettingsSection>
  );
};

/** The best matches first. Without a query the order stays as it is. */
const filterUsers = (users: User[], query: string): User[] => {
  const needle = query.trim();
  if (!needle) return users;

  return fuzzysort
    .go(needle, users, {
      keys: ["name", "login", "email"],
      limit: 0,
      // The default 0.5 drops "stpn" → "Stepan" (~0.32).
      threshold: 0.3,
    })
    .map(({ obj }) => obj);
};
