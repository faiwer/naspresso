import { App as AntdApp } from "antd";
import { BrowserRouter, Navigate, Route, Routes } from "react-router";

import { LoginForm } from "./com/me/LoginForm";
import { MeProvider } from "./com/me/MeProvider";
import { withMe } from "./com/me/withMe";
import { PreviewModalProvider } from "./com/previewModal/PreviewModalProvider";
import { routes } from "./core/routes";
import { StoragePage } from "./pages/StoragePage";

export const App = () => (
  <AntdApp>
    <MeProvider>
      <BrowserRouter>
        <PreviewModalProvider>
          <Routes>
            <Route
              path={routes.home()}
              element={<Navigate to={routes.storage()} replace />}
            />
            <Route path="/storage/*" element={<StoragePageWithMe />} />
          </Routes>
        </PreviewModalProvider>
      </BrowserRouter>
    </MeProvider>
  </AntdApp>
);

const StoragePageWithMe = withMe(StoragePage, LoginForm);
