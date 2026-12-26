use laravel::db::Transaction;

pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .create("villages", |table| {
            table.id();
            table.ulid("ulid").unique();
            table.string("name");
            table.string("name_hi").nullable();
            table.string("tehsil").nullable();
            table.integer("distance_km").default(10);
            table.integer("travel_minutes").default(20);
            table.integer("bigha_sq_ft").default(12000);
            table.boolean("is_verified").default(true);
            table.foreign_id("sarpanch_user_id").nullable().references("users").null_on_delete();
            table.timestamps();
            table.soft_deletes();

            table.index(["name"]);
        })
        .await?;

    tx.schema()
        .create("farmer_groups", |table| {
            table.id();
            table.ulid("ulid").unique();
            table.string("name");
            table.foreign_id("village_id").nullable().constrained().null_on_delete();
            table.foreign_id("leader_user_id").nullable().references("users").null_on_delete();
            table.integer("discount_percent").default(10);
            table.timestamps();
            table.soft_deletes();
        })
        .await?;

    tx.schema()
        .create("farmers", |table| {
            table.id();
            table.ulid("ulid").unique();
            table.foreign_id("user_id").nullable().constrained().null_on_delete();
            table.string("name");
            table.string("phone").length(32).unique();
            table.foreign_id("village_id").nullable().constrained().null_on_delete();
            table.string("custom_village_name").nullable();
            table.foreign_id("group_id").nullable().references("farmer_groups").null_on_delete();
            table.boolean("group_approved").default(false);
            table.big_integer("dues_paise").default(0);
            table.text("notes").nullable();
            table.timestamps();
            table.soft_deletes();

            table.index(["village_id"]);
        })
        .await?;

    tx.schema()
        .create("fields", |table| {
            table.id();
            table.ulid("ulid").unique();
            table.foreign_id("farmer_id").constrained().cascade_on_delete();
            table.string("name");
            table.string("crop").nullable();
            table.double("area_sq_m");
            table.double("original_area_value");
            table.string("original_area_unit").default("bigha");
            table.integer("bigha_sq_ft_used").default(12000);
            table.double("lat").nullable();
            table.double("lng").nullable();
            table.string("pin_source").nullable();
            table.timestamps();
            table.soft_deletes();

            table.index(["farmer_id"]);
        })
        .await?;

    Ok(())
}
