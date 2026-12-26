use laravel::db::Transaction;

pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .alter("voice_sessions", |table| {
            table.string("agent_conversation_id").length(64).nullable();
            table.integer("confirm_count").default(0);
        })
        .await?;

    Ok(())
}
