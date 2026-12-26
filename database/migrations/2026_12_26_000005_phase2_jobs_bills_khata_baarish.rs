use laravel::db::Transaction;

pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    // Enforce no double-booking of machines or operators directly in PostgreSQL.
    tx.query("CREATE EXTENSION IF NOT EXISTS btree_gist").statement().await?;
    tx.query(
        "ALTER TABLE assignments \
         ADD CONSTRAINT assignments_no_machine_overlap \
         EXCLUDE USING gist ( \
             machine_id WITH =, \
             tsrange(starts_at, ends_at, '[)') WITH && \
         ) WHERE (deleted_at IS NULL AND status IN ('scheduled', 'in_progress'))",
    )
    .statement()
    .await?;
    tx.query(
        "ALTER TABLE assignments \
         ADD CONSTRAINT assignments_no_operator_overlap \
         EXCLUDE USING gist ( \
             operator_id WITH =, \
             tsrange(starts_at, ends_at, '[)') WITH && \
         ) WHERE (deleted_at IS NULL AND operator_id IS NOT NULL AND status IN ('scheduled', 'in_progress'))",
    )
    .statement()
    .await?;

    // Manager jump requests -> only Owner can approve/override.
    tx.schema()
        .create("jump_requests", |table| {
            table.id();
            table.ulid("ulid").unique();
            table.foreign_id("booking_id").constrained().cascade_on_delete();
            table.foreign_id("requested_by_user_id").references("users").cascade_on_delete();
            table.integer("requested_score");
            table.text("reason");
            table.string("status").default("pending");
            table.foreign_id("decided_by_user_id").nullable().references("users").null_on_delete();
            table.text("decision_note").nullable();
            table.timestamp("decided_at").nullable();
            table.timestamps();
        })
        .await?;

    // Operator field jobs (start/end hour meter + photos, confirmed acres, waiting time, offline idempotency).
    tx.schema()
        .create("field_jobs", |table| {
            table.id();
            table.ulid("ulid").unique();
            table.foreign_id("assignment_id").constrained().cascade_on_delete();
            table.foreign_id("booking_id").constrained().cascade_on_delete();
            table.foreign_id("machine_id").constrained().cascade_on_delete();
            table.foreign_id("operator_id").nullable().constrained().null_on_delete();
            table.string("status").default("assigned");
            table.double("start_hour_meter").nullable();
            table.double("end_hour_meter").nullable();
            table.string("start_photo_url").nullable();
            table.string("end_photo_url").nullable();
            table.double("estimated_acres").nullable();
            table.double("confirmed_acres").nullable();
            table.boolean("farmer_confirmed_area").default(false);
            table.boolean("operator_confirmed_area").default(false);
            table.integer("waiting_minutes").default(0);
            table.text("waiting_reason").nullable();
            table.text("operator_notes").nullable();
            table.string("client_sync_id").nullable().unique();
            table.timestamp("started_at").nullable();
            table.timestamp("completed_at").nullable();
            table.timestamps();
            table.soft_deletes();
        })
        .await?;

    // Diesel fills & anomaly detection against machine fuel norm.
    tx.schema()
        .create("fuel_logs", |table| {
            table.id();
            table.ulid("ulid").unique();
            table.foreign_id("machine_id").constrained().cascade_on_delete();
            table.foreign_id("field_job_id").nullable().constrained().null_on_delete();
            table.foreign_id("logged_by_user_id").nullable().references("users").null_on_delete();
            table.double("litres");
            table.big_integer("cost_paise").default(0);
            table.double("hour_meter").nullable();
            table.boolean("anomaly_flagged").default(false);
            table.text("anomaly_reason").nullable();
            table.timestamps();
        })
        .await?;

    // Khata bills (0% GST on machine hire, cash/UPI/pay-after-harvest, UPI QR).
    tx.schema()
        .create("bills", |table| {
            table.id();
            table.ulid("ulid").unique();
            table.string("bill_number").unique();
            table.foreign_id("booking_id").constrained().cascade_on_delete();
            table.foreign_id("field_job_id").nullable().constrained().null_on_delete();
            table.foreign_id("farmer_id").constrained().cascade_on_delete();
            table.double("billed_quantity").default(1.0);
            table.string("billing_unit").default("hour");
            table.big_integer("rate_paise").default(0);
            table.big_integer("subtotal_paise").default(0);
            table.big_integer("gst_paise").default(0);
            table.big_integer("adjustments_paise").default(0);
            table.big_integer("total_paise").default(0);
            table.big_integer("paid_paise").default(0);
            table.string("status").default("draft");
            table.string("payment_mode").default("khata");
            table.date("promised_pay_date").nullable();
            table.text("upi_uri").nullable();
            table.timestamp("sent_at").nullable();
            table.timestamps();
            table.soft_deletes();

            table.index(["farmer_id", "status"]);
        })
        .await?;

    // Immutable adjustment lines for sent bills (sent bills are never mutated directly).
    tx.schema()
        .create("bill_adjustments", |table| {
            table.id();
            table.ulid("ulid").unique();
            table.foreign_id("bill_id").constrained().cascade_on_delete();
            table.big_integer("delta_paise");
            table.text("reason");
            table.foreign_id("created_by_user_id").references("users").cascade_on_delete();
            table.timestamp("created_at").use_current();
        })
        .await?;

    // Manual cash / UPI part or full payment entries.
    tx.schema()
        .create("khata_payments", |table| {
            table.id();
            table.ulid("ulid").unique();
            table.foreign_id("bill_id").constrained().cascade_on_delete();
            table.foreign_id("farmer_id").constrained().cascade_on_delete();
            table.big_integer("amount_paise");
            table.string("method").default("cash");
            table.string("reference").nullable();
            table.foreign_id("recorded_by_user_id").references("users").cascade_on_delete();
            table.timestamp("paid_at").use_current();
        })
        .await?;

    // Baarish mode replan proposals (scheduler computes, AI only explains, human approves).
    tx.schema()
        .create("baarish_plans", |table| {
            table.id();
            table.ulid("ulid").unique();
            table.string("trigger_type").default("rain");
            table.text("trigger_note").nullable();
            table.integer("rain_mm").nullable();
            table.integer("shift_hours").default(24);
            table.jsonb("affected_assignments_json");
            table.text("ai_explanation_hi").nullable();
            table.text("ai_explanation_en").nullable();
            table.jsonb("farmer_notices_json");
            table.string("status").default("proposed");
            table.foreign_id("created_by_user_id").references("users").cascade_on_delete();
            table.foreign_id("approved_by_user_id").nullable().references("users").null_on_delete();
            table.timestamp("approved_at").nullable();
            table.timestamps();
        })
        .await?;

    Ok(())
}
