use laravel::db::Transaction;

pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    // Link Telegram chats to farmers via share-contact button (no WhatsApp/SMS).
    tx.query("ALTER TABLE farmers ADD COLUMN IF NOT EXISTS telegram_chat_id BIGINT")
        .statement()
        .await?;
    tx.query("CREATE UNIQUE INDEX IF NOT EXISTS farmers_telegram_chat_id_unique ON farmers (telegram_chat_id) WHERE telegram_chat_id IS NOT NULL")
        .statement()
        .await?;

    // Stateful 5-blank voice/chat booking sessions (who, service, field, date, crop).
    tx.schema()
        .create("voice_sessions", |table| {
            table.id();
            table.ulid("ulid").unique();
            table.foreign_id("user_id").nullable().references("users").null_on_delete();
            table.foreign_id("farmer_id").nullable().constrained().null_on_delete();
            table.string("channel").default("web_mic");
            table.big_integer("external_chat_id").nullable();
            table.string("service_slug").nullable();
            table.foreign_id("field_id").nullable().constrained().null_on_delete();
            table.date("preferred_date").nullable();
            table.string("crop").nullable();
            table.integer("unclear_count").default(0);
            table.boolean("awaiting_confirm").default(false);
            table.string("status").default("active");
            table.jsonb("transcript_json");
            table.foreign_id("booking_id").nullable().constrained().null_on_delete();
            table.timestamps();
        })
        .await?;

    // Unified Intake Inbox (Web Mic escalations, Telegram messages/voice notes, simulated missed calls).
    tx.schema()
        .create("intake_items", |table| {
            table.id();
            table.ulid("ulid").unique();
            table.string("channel").default("missed_call");
            table.foreign_id("farmer_id").nullable().constrained().null_on_delete();
            table.string("phone").nullable();
            table.string("sender_name").nullable();
            table.big_integer("telegram_chat_id").nullable();
            table.string("summary");
            table.text("transcript").nullable();
            table.string("status").default("open");
            table.foreign_id("handled_by_user_id").nullable().references("users").null_on_delete();
            table.timestamps();

            table.index(["status", "created_at"]);
        })
        .await?;

    // Owner financial entries: operator pay, tractor EMIs, 40% harvester subsidy claims, misc expenses.
    tx.schema()
        .create("financial_entries", |table| {
            table.id();
            table.ulid("ulid").unique();
            table.string("entry_type");
            table.foreign_id("machine_id").nullable().constrained().null_on_delete();
            table.foreign_id("operator_id").nullable().constrained().null_on_delete();
            table.string("title");
            table.big_integer("amount_paise");
            table.integer("subsidy_percent").nullable();
            table.string("claim_status").default("recorded");
            table.date("entry_date");
            table.text("notes").nullable();
            table.foreign_id("recorded_by_user_id").references("users").cascade_on_delete();
            table.timestamps();

            table.index(["entry_type", "entry_date"]);
        })
        .await?;

    Ok(())
}
