/**
 * Check whether a CSS `transform` transition is running before waiting for
 * `transitionend`: if the transform didn't change, the browser won't start
 * a transition or fire the event.
 */
export const hasRunningTransform = (element: Element): boolean =>
  element
    .getAnimations()
    .some(
      (animation) =>
        animation instanceof CSSTransition &&
        animation.transitionProperty === "transform" &&
        animation.playState !== "finished" &&
        animation.playState !== "idle",
    );
