import { App as AntdApp } from "antd";
import { BrowserRouter, Navigate, Route, Routes } from "react-router";

import { LoginForm } from "./com/me/LoginForm";
import { MeProvider } from "./com/me/MeProvider";
import { withMe } from "./com/me/withMe";
import { OAuthReturnHandler } from "./com/oauth/OAuthReturnHandler";
import { PreviewModalProvider } from "./com/previewModal/PreviewModalProvider";
import { routes } from "./core/routes";
import { SettingsPage } from "./pages/SettingsPage/SettingsPage";
import { StoragePage } from "./pages/StoragePage";

export const App = () => (
  <AntdApp>
    <MeProvider>
      <BrowserRouter>
        <OAuthReturnHandler />
        <PreviewModalProvider>
          <Routes>
            <Route
              path={routes.home()}
              element={<Navigate to={routes.storage()} replace />}
            />
            <Route path="/storage/*" element={<StoragePageWithMe />} />
            <Route
              path="/settings/:section?"
              element={<SettingsPageWithMe />}
            />
          </Routes>
        </PreviewModalProvider>
      </BrowserRouter>
    </MeProvider>
  </AntdApp>
);

const StoragePageWithMe = withMe(StoragePage, LoginForm);
const SettingsPageWithMe = withMe(SettingsPage, LoginForm);
