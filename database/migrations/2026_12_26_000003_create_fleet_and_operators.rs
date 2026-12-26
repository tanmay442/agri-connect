use laravel::db::Transaction;

pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .create("rental_services", |table| {
            table.id();
            table.string("slug").unique();
            table.string("name_en");
            table.string("name_hi");
            table.string("billing_unit").default("acre");
            table.big_integer("rate_paise");
            table.big_integer("deposit_paise").default(0);
            table.boolean("requires_operator").default(true);
            table.string("machine_category");
            table.boolean("active").default(true);
            table.timestamps();
        })
        .await?;

    tx.schema()
        .create("machines", |table| {
            table.id();
            table.ulid("ulid").unique();
            table.string("code").unique();
            table.string("name");
            table.string("category");
            table.string("status").default("available");
            table.double("engine_hours").default(0.0);
            table.double("service_due_hours").default(250.0);
            table.big_integer("hourly_cost_paise").default(35000);
            table.timestamps();
            table.soft_deletes();

            table.index(["category", "status"]);
        })
        .await?;

    tx.schema()
        .create("operators", |table| {
            table.id();
            table.ulid("ulid").unique();
            table.foreign_id("user_id").nullable().constrained().null_on_delete();
            table.string("name");
            table.string("phone").length(32);
            table.jsonb("skills").default("[\"tractor\"]");
            table.date("on_leave_until").nullable();
            table.boolean("active").default(true);
            table.timestamps();
            table.soft_deletes();
        })
        .await?;

    Ok(())
}
