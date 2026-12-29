# NASpresso

- `server/` — Rust server on axum (`cargo run`, listens on `HOST`:`PORT` and serves the `STORAGE` directory; `API_PREFIX`, `NPE_SEAL_KEY`, `JWT_SECRET`, `HTTPS` and `PUBLIC_URL` are required too, e.g. in `server/.env`)
- `client/` — Vite + TypeScript (`npm run dev -w client`)
- [Storage](doc/storage.md) — how `GET /storage/ls` builds a page, and how preview bundles are cached
- [Platforms](doc/platforms.md) — macOS and Linux today; what FreeBSD and Windows still need

## Setup

### Server

- `brew install pkgconf libde265 dav1d cmake`
- `docker compose up -d` starts Postgres; `server/.env` needs `DATABASE_URL` and `DATABASE_MAX_CONNECTIONS`
- `openssl rand -base64 32` makes a value for `NPE_SEAL_KEY` or `JWT_SECRET`; `HTTPS` is `true` when browsers open the site over HTTPS, else `false`
- `PUBLIC_URL` is the site's origin as browsers see it: `http://localhost:5173` in dev. Each OAuth provider needs the callback `{PUBLIC_URL}{API_PREFIX}/oauth/{provider}/callback` registered, where `provider` is `google`, `facebook`, `x`, `microsoft` or `github`
- `cargo run`
- `cargo run -- user create-admin` creates an admin; `cargo run -- user set-password <login>` resets a password

### Client

- Run `npm install` from the repo root (not from the client)
- `npm run dev`

If your npm config has `ignore-scripts=true`, run `npm run postinstall && npm run prepare` afterwards: the first applies `client/patches` (antd needs a fix for `@faiwer/react`), the second installs the hooks.

### Hooks

The pre-commit hook runs on staged files only:

- client: `oxfmt`, `oxlint`
- server: `cargo fmt`

The pre-push hook runs `cargo clippy -D warnings` when the pushed commits touch Rust files.

Whole-project checks also run on demand, since partially staged commits may not compile:

- `npm run typecheck` — `tsrs --noEmit --fast` for the client
- `npm run clippy` — `cargo clippy -D warnings` for the server

Run all hooks on the whole repo with `npm run lint`.

## Credits

Country borders are © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, available under the [Open Database License](https://opendatacommons.org/licenses/odbl/). They come with the [`country-boundaries`](https://crates.io/crates/country-boundaries) crate.
