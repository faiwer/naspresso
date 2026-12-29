use sqlx::{Encode, FromRow, PgPool, Postgres, QueryBuilder, Type, postgres::PgRow};

use super::{
    binds::{BindOne, IntoBinds},
    where_clause::{WherePart, push_wheres},
};

/// `UPDATE … SET … WHERE … RETURNING …` whose columns are picked at run time.
///
/// ```ignore
/// let mut query = Update::new("users");
/// if let Some(name) = name {
///     query.set("name", name);
/// }
/// query.and_where("id = $", (user_id,)).returning("id, name");
/// let user: Option<User> = query.fetch_optional(pool).await?;
/// ```
///
/// Table, columns and fragments go into the SQL as is, so they must never come
/// from a request.
pub struct Update<'a> {
    table: &'a str,
    sets: Vec<SetPart<'a>>,
    wheres: Vec<WherePart<'a>>,
    returning: Option<&'a str>,
}

struct SetPart<'a> {
    column: &'a str,
    bind: Box<dyn BindOne<'a> + 'a>,
}

impl<'a> Update<'a> {
    pub fn new(table: &'a str) -> Self {
        Self {
            table,
            sets: Vec::new(),
            wheres: Vec::new(),
            returning: None,
        }
    }

    pub fn set<T>(&mut self, column: &'a str, value: T) -> &mut Self
    where
        T: 'a + Send + Type<Postgres> + Encode<'a, Postgres>,
    {
        self.sets.push(SetPart {
            column,
            bind: Box::new(value),
        });
        self
    }

    /// Each `$` in `fragment` takes the next value of `binds`. Several calls
    /// are joined with `AND`.
    pub fn and_where(&mut self, fragment: &'a str, binds: impl IntoBinds<'a>) -> &mut Self {
        self.wheres.push(WherePart {
            fragment,
            binds: binds.into_binds(),
        });
        self
    }

    pub fn returning(&mut self, columns: &'a str) -> &mut Self {
        self.returning = Some(columns);
        self
    }

    /// Needs [`returning`](Self::returning).
    ///
    /// # Panics
    ///
    /// When nothing was [`set`](Self::set).
    pub async fn fetch_optional<T>(self, pool: &PgPool) -> Result<Option<T>, sqlx::Error>
    where
        T: for<'r> FromRow<'r, PgRow> + Send + Unpin,
    {
        self.into_query_builder()
            .build_query_as()
            .fetch_optional(pool)
            .await
    }

    fn into_query_builder(self) -> QueryBuilder<'a, Postgres> {
        assert!(
            !self.sets.is_empty(),
            "nothing to set in an update of {}",
            self.table
        );

        let mut query = QueryBuilder::new("UPDATE ");
        query.push(self.table);
        for (index, SetPart { column, bind }) in self.sets.into_iter().enumerate() {
            query.push(if index == 0 { " SET " } else { ", " });
            query.push(column).push(" = ");
            bind.push(&mut query);
        }

        push_wheres(&mut query, self.wheres);

        if let Some(columns) = self.returning {
            query.push(" RETURNING ").push(columns);
        }
        query
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn numbers_placeholders_across_all_clauses() {
        let mut query = Update::new("users");
        query
            .set("name", "Bob")
            .set("email", None::<String>)
            .and_where("id = $", (1,))
            .and_where("login = $ OR login = $", ("bob", "ann"))
            .returning("id, name");
        assert_eq!(
            query.into_query_builder().into_sql(),
            "UPDATE users SET name = $1, email = $2 \
             WHERE (id = $3) AND (login = $4 OR login = $5) \
             RETURNING id, name"
        );
    }

    #[test]
    #[should_panic(expected = "nothing to set")]
    fn refuses_an_empty_update() {
        let mut query = Update::new("users");
        query.and_where("id = $", (1,));
        query.into_query_builder();
    }

    #[test]
    #[should_panic(expected = "bound values differ")]
    fn refuses_a_missing_value() {
        let mut query = Update::new("users");
        query.set("name", "Bob").and_where("id = $ OR id = $", (1,));
        query.into_query_builder();
    }
}
