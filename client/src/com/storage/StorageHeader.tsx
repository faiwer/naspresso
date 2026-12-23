import { Breadcrumb } from "antd";

import type { Encryption } from "../../api/storage.io";
import { useMediaQuery } from "../../core/hooks/useMediaQuery";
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
}: StorageHeaderProps) => {
  const mobile = useMediaQuery("(width < 61rem)");

  return (
    <>
      <Breadcrumb items={makeSegmentBreadcrumbs(segments, encryption)} />
      <Gap />
      <StorageModeSwitch mobile={mobile} value={mode} onChange={onModeChange} />
    </>
  );
};
