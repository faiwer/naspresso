use sqlx::{Postgres, QueryBuilder};

use super::binds::BindOne;

pub(super) struct WherePart<'a> {
    pub(super) fragment: &'a str,
    pub(super) binds: Vec<Box<dyn BindOne<'a> + 'a>>,
}

/// Joins the fragments with `AND`. Each one is wrapped in parentheses, so an
/// `OR` inside can't leak out of it.
pub(super) fn push_wheres<'a>(query: &mut QueryBuilder<'a, Postgres>, wheres: Vec<WherePart<'a>>) {
    for (index, WherePart { fragment, binds }) in wheres.into_iter().enumerate() {
        let mut parts = fragment.split('$');
        assert_eq!(
            parts.clone().count() - 1,
            binds.len(),
            "the number of `$` and of bound values differ: {fragment:?}",
        );

        query.push(if index == 0 { " WHERE (" } else { " AND (" });
        query.push(parts.next().unwrap_or_default());
        for (part, bind) in parts.zip(binds) {
            bind.push(query);
            query.push(part);
        }
        query.push(")");
    }
}
