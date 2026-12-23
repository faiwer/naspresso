import {
  CheckOutlined,
  DownloadOutlined,
  EllipsisOutlined,
  ExpandOutlined,
  InfoCircleOutlined,
} from "@ant-design/icons";
import { Dropdown } from "antd";

import { getEntryFileUrl } from "../../../api/storage";
import type { StorageFile } from "../../../api/storage.io";
import { useLocalStorageState } from "../../../core/hooks/useLocalStorageState";
import { MenuOptionKbd } from "../../keyboard/MenuOptionKbd";
import { AUTO_FULLSCREEN_STORAGE } from "../autoFullscreen";
import { INFORMATION_KEY } from "./PreviewInformation";

type PreviewActionsProps = {
  className: string;
  container: HTMLElement;
  file: StorageFile;
  segments: string[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  informationOpen: boolean;
  onToggleInformation: () => void;
};

export const PreviewActions = ({
  className,
  container,
  file,
  segments,
  open,
  onOpenChange,
  informationOpen,
  onToggleInformation,
}: PreviewActionsProps) => {
  const [autoFullscreen, setAutoFullscreen] = useLocalStorageState(
    ...AUTO_FULLSCREEN_STORAGE,
  );

  return (
    <div onPointerDown={(event) => event.stopPropagation()}>
      <Dropdown
        trigger={["click"]}
        placement="bottomRight"
        getPopupContainer={() => container}
        open={open}
        onOpenChange={onOpenChange}
        // Shift the menu body a bit down
        align={{ offset: [0, 8] }}
        // To .blur() once the menu is hidden. Otherwise it blocks the arrow keys.
        destroyOnHidden
        menu={{
          items: [
            {
              key: "download",
              icon: <DownloadOutlined />,
              label: <DownloadOriginalLink file={file} segments={segments} />,
            },
            {
              key: "information",
              icon: <InfoCircleOutlined />,
              label: informationOpen
                ? "Hide information panel"
                : "Information panel",
              extra: <MenuOptionKbd chord={INFORMATION_KEY} />,
              onClick: onToggleInformation,
            },
            {
              key: "auto-fullscreen",
              icon: <ExpandOutlined />,
              label: "Always full screen",
              extra: autoFullscreen ? <CheckOutlined /> : null,
              onClick: () => setAutoFullscreen(!autoFullscreen),
            },
          ],
        }}
      >
        <button
          type="button"
          className={className}
          tabIndex={-1}
          aria-label="More actions"
          aria-haspopup="menu"
          aria-expanded={open}
        >
          <EllipsisOutlined />
        </button>
      </Dropdown>
    </div>
  );
};

type DownloadOriginalLinkProps = {
  file: StorageFile;
  segments: string[];
};

const DownloadOriginalLink = ({
  file,
  segments,
}: DownloadOriginalLinkProps) => (
  <a
    href={getEntryFileUrl(segments, file, file.originalName != null)}
    download={file.name}
    tabIndex={-1}
  >
    Download original file
  </a>
);
