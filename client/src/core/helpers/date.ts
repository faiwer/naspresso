import { useEffect, useState } from "react";

/** Medium date and short time in the user's locale, e.g. `Oct 28, 2026, 7:00 PM`. */
export const formatDateTime = (timestamp: number): string =>
  dateTimeFormat.format(timestamp);

/**
 * {@link formatDateTime} for a date without a time zone, e.g.
 * `2026-10-28T19:00:00`. The clock time is shown as is.
 */
export const formatLocalDateTime = (dateTime: string): string =>
  // UTC on both sides, since the user's zone may skip this hour.
  localDateTimeFormat.format(new Date(`${dateTime}Z`));

/** Medium date in the user's locale, e.g. `Oct 28, 2026`. */
export const formatDate = (timestamp: number): string =>
  dateFormat.format(timestamp);

/** `remainingMs` as whole minutes, or seconds once under a minute. */
export const formatLockRemaining = (remainingMs: number): string => {
  const seconds = Math.max(0, Math.ceil(remainingMs / 1000));
  if (seconds >= 60) {
    return `${Math.floor(seconds / 60)} min`;
  }
  return `${seconds} sec`;
};

/** Milliseconds until `deadline`, refreshed once a second. */
export const useCountdown = (deadline: number): number => {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  return deadline - now;
};

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });

const dateTimeFormat = new Intl.DateTimeFormat(undefined, {
  dateStyle: "medium",
  timeStyle: "short",
});

const localDateTimeFormat = new Intl.DateTimeFormat(undefined, {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "UTC",
});
