use sqlx::{Encode, Postgres, QueryBuilder, Type};

/// Object-safe shim around `Encode + Type`, so that values of different types
/// can wait in one `Vec` until the query is rendered.
pub trait BindOne<'a>: Send {
    fn push(self: Box<Self>, query: &mut QueryBuilder<'a, Postgres>);
}

impl<'a, T> BindOne<'a> for T
where
    T: 'a + Send + Type<Postgres> + Encode<'a, Postgres>,
{
    fn push(self: Box<Self>, query: &mut QueryBuilder<'a, Postgres>) {
        query.push_bind(*self);
    }
}

/// A tuple of values for the `$` placeholders of a fragment, in their order.
pub trait IntoBinds<'a> {
    fn into_binds(self) -> Vec<Box<dyn BindOne<'a> + 'a>>;
}

macro_rules! impl_into_binds {
    ($($T:ident),+) => {
        impl<'a, $($T,)+> IntoBinds<'a> for ($($T,)+)
        where
            $($T: 'a + Send + Type<Postgres> + Encode<'a, Postgres>,)+
        {
            fn into_binds(self) -> Vec<Box<dyn BindOne<'a> + 'a>> {
                #[allow(non_snake_case)]
                let ($($T,)+) = self;
                vec![$(Box::new($T),)+]
            }
        }
    };
}

impl_into_binds!(T1);
impl_into_binds!(T1, T2);
impl_into_binds!(T1, T2, T3);
impl_into_binds!(T1, T2, T3, T4);
