//! Tiny SQL builders on top of `sqlx::QueryBuilder`, for queries whose shape
//! depends on the input.

mod binds;
mod update;
mod where_clause;

pub use update::Update;
