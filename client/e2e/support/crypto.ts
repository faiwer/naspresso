/**
 * A short random id for logins, emails, etc. All the tests share a database, so
 * whatever must be unique there needs one.
 */
export const makeId = (): string => crypto.randomUUID().slice(0, 8);
