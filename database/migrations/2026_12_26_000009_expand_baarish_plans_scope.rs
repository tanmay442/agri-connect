use laravel::db::Transaction;

pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .alter("baarish_plans", |table| {
            table.string("scope_type").length(24).default("all");
            table.big_integer("village_id").nullable();
            table.big_integer("machine_id").nullable();
            table.boolean("award_weather_bonus").default(false);
        })
        .await?;

    Ok(())
}
