use laravel::db::Transaction;

pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .alter("users", |table| {
            table.string("phone").length(32).nullable().unique();
            table.string("role").default("farmer");
            table.string("preferred_lang").length(8).default("hi");
            table.string("otp_code").length(12).nullable();
            table.timestamp("otp_expires_at").nullable();
            table.timestamp("last_seen_at").nullable();
            table.soft_deletes();
        })
        .await?;

    Ok(())
}
