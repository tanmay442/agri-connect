use laravel::db::Transaction;

pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .create("app_notifications", |table| {
            table.id();
            table.ulid("ulid").unique();
            table.big_integer("user_id").nullable();
            table.string("role_target").length(24).nullable();
            table.string("title").length(160);
            table.text("body");
            table.string("category").length(32).default("info");
            table.string("action_url").length(200).nullable();
            table.timestamp("read_at").nullable();
            table.timestamp("created_at").use_current();
        })
        .await?;

    Ok(())
}
