import { Breadcrumb } from "antd";

import type { Encryption } from "../../api/storage.io";
import { Gap } from "../layout/Gap";
import { makeSegmentBreadcrumbs } from "./SegmentBreadcrumb";
import { StorageModeSwitch } from "./StorageModeSwitch";
import type { StorageViewMode } from "./viewMode";

type StorageHeaderProps = {
  /** The listed directory as path segments; empty for the root. */
  segments: string[];
  encryption: Encryption;
  mode: StorageViewMode;
  onModeChange: (mode: StorageViewMode) => void;
};

export const StorageHeader = ({
  segments,
  encryption,
  mode,
  onModeChange,
}: StorageHeaderProps) => (
  <>
    <Breadcrumb items={makeSegmentBreadcrumbs(segments, encryption)} />
    <Gap />
    <StorageModeSwitch value={mode} onChange={onModeChange} />
  </>
);
