use laravel::model::{BelongsTo, model};
use laravel::str::Ulid;
use laravel::time::{Timestamp, civil::Date};
use serde_json::Value;

use crate::models::{Booking, Farmer, Field, Machine, Operator};

#[model]
pub struct VoiceSession {
    pub id: u64,
    pub ulid: Ulid,
    pub user_id: Option<u64>,
    pub farmer_id: Option<u64>,
    #[default]
    pub channel: String,
    pub external_chat_id: Option<i64>,
    pub service_slug: Option<String>,
    pub field_id: Option<u64>,
    pub preferred_date: Option<Date>,
    pub crop: Option<String>,
    #[default]
    pub unclear_count: i32,
    #[default]
    pub awaiting_confirm: bool,
    #[default]
    pub confirm_count: i32,
    pub agent_conversation_id: Option<String>,
    #[default]
    pub status: String,
    pub transcript_json: Value,
    pub booking_id: Option<u64>,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,

    #[belongs_to]
    pub farmer: BelongsTo<Option<Farmer>>,
    #[belongs_to]
    pub field: BelongsTo<Option<Field>>,
    #[belongs_to]
    pub booking: BelongsTo<Option<Booking>>,
}

#[model]
pub struct IntakeItem {
    pub id: u64,
    pub ulid: Ulid,
    #[default]
    pub channel: String,
    pub farmer_id: Option<u64>,
    pub phone: Option<String>,
    pub sender_name: Option<String>,
    pub telegram_chat_id: Option<i64>,
    pub summary: String,
    pub transcript: Option<String>,
    #[default]
    pub status: String,
    pub handled_by_user_id: Option<u64>,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,

    #[belongs_to]
    pub farmer: BelongsTo<Option<Farmer>>,
}

#[model]
pub struct FinancialEntry {
    pub id: u64,
    pub ulid: Ulid,
    pub entry_type: String,
    pub machine_id: Option<u64>,
    pub operator_id: Option<u64>,
    pub title: String,
    pub amount_paise: i64,
    pub subsidy_percent: Option<i32>,
    #[default]
    pub claim_status: String,
    pub entry_date: Date,
    pub notes: Option<String>,
    pub recorded_by_user_id: u64,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,

    #[belongs_to]
    pub machine: BelongsTo<Option<Machine>>,
    #[belongs_to]
    pub operator: BelongsTo<Option<Operator>>,
}
