import { App as AntdApp } from "antd";
import { BrowserRouter, Route, Routes } from "react-router";

import { LoginForm } from "./com/me/LoginForm";
import { MeProvider } from "./com/me/MeProvider";
import { withMe } from "./com/me/withMe";
import { PreviewModalProvider } from "./com/previewModal/PreviewModalProvider";
import { HomePage } from "./pages/HomePage";
import { StoragePage } from "./pages/StoragePage";

export const App = () => (
  <AntdApp>
    <MeProvider>
      <BrowserRouter>
        <PreviewModalProvider>
          <Routes>
            <Route path="/" element={<HomePageWithMe />} />
            <Route path="/storage/*" element={<StoragePageWithMe />} />
          </Routes>
        </PreviewModalProvider>
      </BrowserRouter>
    </MeProvider>
  </AntdApp>
);

const HomePageWithMe = withMe(HomePage, LoginForm);
const StoragePageWithMe = withMe(StoragePage, LoginForm);
