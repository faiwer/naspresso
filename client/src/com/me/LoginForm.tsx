import { Button, Form, Input } from "antd";

import { login } from "../../api/auth";
import { HttpError } from "../../api/core";
import { useAsync } from "../../core/hooks/useAsync";
import { useErrorToast } from "../../core/hooks/useErrorToast";
import { Center } from "../layout/Center";
import { Frame } from "../layout/Frame";
import { PageTitle } from "../layout/PageTitle";
import { useMeContextX } from "./context";
import { OAuthLogin } from "./OAuthLogin";

import styles from "./LoginForm.module.css";

/** Full-page sign-in. A success only updates `me`, so the URL stays the same. */
export const LoginForm = () => {
  const { setMe } = useMeContextX();
  const [form] = Form.useForm<LoginFormValues>();

  const [submit, isLoading, error] = useAsync(
    async ({ identifier, password }: LoginFormValues) => {
      try {
        setMe(await login(identifier, password));
      } catch (error: unknown) {
        const fieldError = getFieldError(error);
        if (!fieldError) throw error;

        form.setFields([fieldError]);
      }
    },
  );

  useErrorToast(error, { title: "Couldn't sign in" });

  return (
    <Frame>
      <PageTitle title="Sign in" />
      <Center>
        <Form<LoginFormValues>
          form={form}
          className={styles.form}
          layout="vertical"
          onFinish={submit}
          requiredMark={false}
          disabled={isLoading}
        >
          <img className={styles.logo} src="/favicon.svg" alt="" />

          <Form.Item
            label="Login or email"
            name="identifier"
            rules={[{ required: true, message: "Required" }]}
          >
            <Input autoComplete="username" autoFocus />
          </Form.Item>

          <Form.Item
            label="Password"
            name="password"
            // Editing the login clears "Wrong login or password" too.
            dependencies={["identifier"]}
            rules={[{ required: true, message: "Required" }]}
          >
            <Input.Password autoComplete="current-password" />
          </Form.Item>

          <Button
            className={styles.submit}
            type="primary"
            htmlType="submit"
            loading={isLoading}
            block
          >
            Sign in
          </Button>

          <OAuthLogin />
        </Form>
      </Center>
    </Frame>
  );
};

type LoginFormValues = {
  identifier: string;
  password: string;
};

type LoginFieldError = {
  name: keyof LoginFormValues;
  errors: string[];
};

/** `null` when the failure isn't about what the user typed. */
const getFieldError = (error: unknown): LoginFieldError | null => {
  if (!(error instanceof HttpError)) return null;

  switch (error.code) {
    case "WrongCredentials":
      return { name: "password", errors: ["Wrong login or password."] };
    case "AccountDisabled":
      return {
        name: "identifier",
        errors: [
          "This account is disabled. Contact the administrator if you think that's a mistake.",
        ],
      };
    default:
      return null;
  }
};
