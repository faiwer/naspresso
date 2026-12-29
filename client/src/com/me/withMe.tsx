import type { ComponentType } from "react";

import { ErrorToast } from "../feedback/ErrorToast";
import { Preloader } from "../feedback/Preloader";
import { Center } from "../layout/Center";
import { Frame } from "../layout/Frame";
import { useMeContextX } from "./context";

/**
 * Shows `Page` to a signed-in user and `LoginForm` to anybody else. Shows a preloader
 * until the user is known, so the form doesn't flash on every page load.
 */
export const withMe = (Page: ComponentType, LoginForm: ComponentType) =>
  function WithMe() {
    const { me, isLoading, error, retry } = useMeContextX();

    if (isLoading) {
      return (
        <Frame>
          <Preloader />
        </Frame>
      );
    }

    if (error) {
      return (
        <Frame>
          <Center>
            <ErrorToast error={error} onRetry={retry} />
          </Center>
        </Frame>
      );
    }

    return me ? <Page /> : <LoginForm />;
  };
