//! HTTP handlers, one module per area.

mod admin;
mod auth;
mod cookie;
mod crypto;
mod detach;
mod geo;
mod health;
mod media;
mod oauth;
mod router;
mod storage;
mod stream;

pub use router::router;
