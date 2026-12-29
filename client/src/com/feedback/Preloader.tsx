import { Spin } from "antd";

import { Center } from "../layout/Center";

/**
 * A spinner in the center of its parent, which must have a height. Appears only after
 * {@link DELAY_MS}, so quick loads don't flicker.
 */
export const Preloader = () => (
  <Center>
    <Spin size="large" delay={DELAY_MS} />
  </Center>
);

const DELAY_MS = 300;
