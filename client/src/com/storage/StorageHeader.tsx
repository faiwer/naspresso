import { Breadcrumb } from "antd";

import type { Encryption } from "../../api/storage.io";
import { joinPath } from "../../core/helpers/path";
import { useMediaQuery } from "../../core/hooks/useMediaQuery";
import { MobileBreadcrumbs } from "../layout/breadcrumbs/MobileBreadcrumbs";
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
  const items = makeSegmentBreadcrumbs(segments, encryption);

  return (
    <>
      {mobile ? (
        <MobileBreadcrumbs path={joinPath(segments)} items={items} />
      ) : (
        <>
          <Breadcrumb items={items} />
          <Gap />
        </>
      )}
      <StorageModeSwitch mobile={mobile} value={mode} onChange={onModeChange} />
    </>
  );
};
