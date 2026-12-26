use laravel::db::Transaction;

pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .create("bookings", |table| {
            table.id();
            table.ulid("ulid").unique();
            table.string("booking_code").unique();
            table.foreign_id("farmer_id").constrained().cascade_on_delete();
            table.foreign_id("field_id").nullable().constrained().null_on_delete();
            table.foreign_id("service_id").references("rental_services").restrict_on_delete();
            table.foreign_id("requested_by_user_id").nullable().references("users").null_on_delete();
            table.string("batch_ulid").nullable();
            table.string("crop").nullable();
            table.date("preferred_date");
            table.string("status").default("asked");
            table.string("source").default("app");
            table.integer("wait_days").default(0);
            table.integer("window_closes_in_days").nullable();
            table.boolean("after_rain").default(false);
            table.boolean("crop_at_risk").default(false);
            table.boolean("crop_at_risk_confirmed").default(false);
            table.integer("pushed_back_count").default(0);
            table.integer("priority_score").default(0);
            table.integer("manual_score_override").nullable();
            table.big_integer("quoted_rate_paise").default(0);
            table.boolean("group_discount_applied").default(false);
            table.text("notes").nullable();
            table.timestamps();
            table.soft_deletes();

            table.index(["status", "priority_score"]);
            table.index(["farmer_id", "preferred_date"]);
        })
        .await?;

    tx.schema()
        .create("assignments", |table| {
            table.id();
            table.ulid("ulid").unique();
            table.foreign_id("booking_id").constrained().cascade_on_delete();
            table.foreign_id("machine_id").constrained().cascade_on_delete();
            table.foreign_id("operator_id").nullable().constrained().null_on_delete();
            table.big_integer("attachment_machine_id").nullable();
            table.timestamp("starts_at");
            table.timestamp("ends_at");
            table.integer("travel_minutes").default(20);
            table.string("status").default("scheduled");
            table.text("override_reason").nullable();
            table.foreign_id("assigned_by").nullable().references("users").null_on_delete();
            table.timestamps();
            table.soft_deletes();

            table.index(["machine_id", "starts_at", "ends_at"]);
            table.index(["operator_id", "starts_at", "ends_at"]);
        })
        .await?;

    tx.schema()
        .create("audit_logs", |table| {
            table.id();
            table.ulid("ulid").unique();
            table.foreign_id("actor_id").nullable().references("users").null_on_delete();
            table.string("actor_type").default("user");
            table.string("event");
            table.string("subject_type");
            table.string("subject_id");
            table.string("summary");
            table.text("reason").nullable();
            table.jsonb("old_value").nullable();
            table.jsonb("new_value").nullable();
            table.timestamp("created_at").use_current();

            table.index(["subject_type", "subject_id"]);
            table.index(["event", "created_at"]);
        })
        .await?;

    Ok(())
}
