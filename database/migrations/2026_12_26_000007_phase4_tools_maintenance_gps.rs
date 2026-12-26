use laravel::db::Transaction;

pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    // Store optional walked GPS polygon coordinates on fields (estimate only; human confirms acres).
    tx.query("ALTER TABLE fields ADD COLUMN IF NOT EXISTS polygon_json JSONB")
        .statement()
        .await?;

    // Small tools checkout / checkin (₹300/day, ₹1,000 deposit, auto late fees, damage deduction).
    tx.schema()
        .create("tool_loans", |table| {
            table.id();
            table.ulid("ulid").unique();
            table.foreign_id("machine_id").constrained().cascade_on_delete();
            table.foreign_id("farmer_id").constrained().cascade_on_delete();
            table.big_integer("daily_rate_paise").default(30_000);
            table.big_integer("deposit_paise").default(100_000);
            table.date("due_date");
            table.string("checkout_photo_url").nullable();
            table.string("checkin_photo_url").nullable();
            table.string("condition_out").default("good");
            table.string("condition_in").nullable();
            table.integer("late_days").default(0);
            table.big_integer("late_fee_paise").default(0);
            table.big_integer("damage_deduction_paise").default(0);
            table.big_integer("refund_paise").default(0);
            table.string("status").default("active");
            table.foreign_id("checked_out_by").references("users").cascade_on_delete();
            table.foreign_id("checked_in_by").nullable().references("users").null_on_delete();
            table.timestamp("checked_out_at").use_current();
            table.timestamp("checked_in_at").nullable();
            table.timestamps();
        })
        .await?;

    // Spare parts inventory for the Mechanic.
    tx.schema()
        .create("spare_parts", |table| {
            table.id();
            table.ulid("ulid").unique();
            table.string("sku").unique();
            table.string("name");
            table.integer("quantity_on_hand").default(0);
            table.integer("reorder_level").default(3);
            table.big_integer("unit_cost_paise").default(0);
            table.timestamps();
        })
        .await?;

    // Maintenance & 1-tap Breakdown tickets routed to Mechanic with affected farmer alerts.
    tx.schema()
        .create("maintenance_tickets", |table| {
            table.id();
            table.ulid("ulid").unique();
            table.foreign_id("machine_id").constrained().cascade_on_delete();
            table.string("ticket_type").default("breakdown");
            table.text("issue");
            table.string("status").default("open");
            table.integer("affected_bookings_count").default(0);
            table.text("farmer_alert_hi").nullable();
            table.text("resolution_notes").nullable();
            table.foreign_id("reported_by").references("users").cascade_on_delete();
            table.foreign_id("repaired_by").nullable().references("users").null_on_delete();
            table.timestamp("repaired_at").nullable();
            table.timestamps();
        })
        .await?;

    Ok(())
}
