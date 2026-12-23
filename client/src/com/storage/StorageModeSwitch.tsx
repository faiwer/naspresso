import {
  AppstoreOutlined,
  BlockOutlined,
  CheckOutlined,
  TableOutlined,
  UnorderedListOutlined,
} from "@ant-design/icons";
import { Dropdown, Segmented } from "antd";
import type { ReactNode } from "react";

import { nullthrows } from "../../core/helpers/nullthrows";
import type { StorageViewMode } from "./viewMode";

import styles from "./StorageModeSwitch.module.css";

type StorageModeSwitchProps = {
  mobile?: boolean;
  value: StorageViewMode;
  onChange: (mode: StorageViewMode) => void;
};

export const StorageModeSwitch = ({
  mobile = false,
  value,
  onChange,
}: StorageModeSwitchProps) => {
  if (!mobile) {
    return (
      <Segmented<StorageViewMode>
        value={value}
        onChange={onChange}
        options={MODES.map(({ value, icon, label }) => ({
          value,
          icon,
          tooltip: label,
        }))}
      />
    );
  }

  return <MobileModeSwitch value={value} onChange={onChange} />;
};

type MobileModeSwitchProps = {
  value: StorageViewMode;
  onChange: (mode: StorageViewMode) => void;
};

const MobileModeSwitch = ({ value, onChange }: MobileModeSwitchProps) => {
  const current = nullthrows(MODES.find((mode) => mode.value === value));

  return (
    <Dropdown
      trigger={["click"]}
      placement="bottomRight"
      destroyOnHidden
      menu={{
        items: MODES.map(({ value: mode, icon, label }) => ({
          key: mode,
          icon,
          label,
          extra: mode === value ? <CheckOutlined /> : null,
          onClick: () => onChange(mode),
        })),
      }}
    >
      <button
        type="button"
        className={styles.button}
        aria-label={current.label}
        aria-haspopup="menu"
      >
        {current.icon}
      </button>
    </Dropdown>
  );
};

type ModeOption = {
  value: StorageViewMode;
  icon: ReactNode;
  label: string;
};

const MODES: ModeOption[] = [
  { value: "thumbnails", icon: <AppstoreOutlined />, label: "Thumbnails" },
  { value: "masonry", icon: <BlockOutlined />, label: "Masonry" },
  { value: "list", icon: <UnorderedListOutlined />, label: "List" },
  { value: "table", icon: <TableOutlined />, label: "Table" },
];
