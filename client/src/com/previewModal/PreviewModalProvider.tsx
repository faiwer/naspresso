import { useMemo, type ReactNode } from "react";

import { useAsyncEffect } from "../../core/hooks/useAsyncEffect";
import { PreviewModalContext, PreviewModalOpenContext } from "./context";
import { getUnsupportedImageMimes } from "./formats/imageFormatSupport";
import { PreviewModal } from "./PreviewModal";
import { usePreviewSession } from "./usePreviewSession";

type PreviewModalProviderProps = {
  children: ReactNode;
};

/** App-wide preview modal. Mount once, around the whole tree. */
export const PreviewModalProvider = ({
  children,
}: PreviewModalProviderProps) => {
  const { session, openPreviewModal, requestMore, close } = usePreviewSession();
  const api = useMemo(() => ({ openPreviewModal }), [openPreviewModal]);

  // Warm up the image format check.
  useAsyncEffect(() => void getUnsupportedImageMimes(), []);

  return (
    <PreviewModalContext.Provider value={api}>
      <PreviewModalOpenContext.Provider value={session != null}>
        {children}
      </PreviewModalOpenContext.Provider>
      {session && (
        <PreviewModal
          session={session}
          onRequestMore={requestMore}
          onClose={close}
        />
      )}
    </PreviewModalContext.Provider>
  );
};
