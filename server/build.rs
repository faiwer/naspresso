// `sqlx::migrate!` embeds the migrations at compile time, but doesn't notice new files.
fn main() {
    println!("cargo:rerun-if-changed=migrations");
}
