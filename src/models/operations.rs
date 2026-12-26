use laravel::model::{BelongsTo, HasMany, model};
use laravel::str::Ulid;
use laravel::time::{Timestamp, civil::Date};
use serde_json::Value;

use crate::models::{Assignment, Booking, Farmer, Machine, Operator};

pub const DEFAULT_UPI_ID: &str = "dharti.indore@upi";
pub const DEFAULT_UPI_NAME: &str = "Dharti Agri Rentals";

pub fn build_upi_uri(amount_paise: i64, bill_number: &str) -> String {
    let rupees = (amount_paise.max(0) as f64) / 100.0;
    format!(
        "upi://pay?pa={}&pn={}&am={:.2}&cu=INR&tn={}",
        DEFAULT_UPI_ID,
        DEFAULT_UPI_NAME.replace(' ', "%20"),
        rupees,
        bill_number
    )
}

#[model]
pub struct JumpRequest {
    pub id: u64,
    pub ulid: Ulid,
    pub booking_id: u64,
    pub requested_by_user_id: u64,
    pub requested_score: i32,
    pub reason: String,
    #[default]
    pub status: String,
    pub decided_by_user_id: Option<u64>,
    pub decision_note: Option<String>,
    pub decided_at: Option<Timestamp>,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,

    #[belongs_to]
    pub booking: BelongsTo<Booking>,
}

#[model]
pub struct FieldJob {
    pub id: u64,
    pub ulid: Ulid,
    pub assignment_id: u64,
    pub booking_id: u64,
    pub machine_id: u64,
    pub operator_id: Option<u64>,
    #[default]
    pub status: String,
    pub start_hour_meter: Option<f64>,
    pub end_hour_meter: Option<f64>,
    pub start_photo_url: Option<String>,
    pub end_photo_url: Option<String>,
    pub estimated_acres: Option<f64>,
    pub confirmed_acres: Option<f64>,
    #[default]
    pub farmer_confirmed_area: bool,
    #[default]
    pub operator_confirmed_area: bool,
    #[default]
    pub waiting_minutes: i32,
    pub waiting_reason: Option<String>,
    pub operator_notes: Option<String>,
    pub client_sync_id: Option<String>,
    pub started_at: Option<Timestamp>,
    pub completed_at: Option<Timestamp>,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
    pub deleted_at: Option<Timestamp>,

    #[belongs_to]
    pub assignment: BelongsTo<Assignment>,
    #[belongs_to]
    pub booking: BelongsTo<Booking>,
    #[belongs_to]
    pub machine: BelongsTo<Machine>,
    #[belongs_to]
    pub operator: BelongsTo<Option<Operator>>,
    #[has_many]
    pub fuel_logs: HasMany<FuelLog>,
}

#[model]
pub struct FuelLog {
    pub id: u64,
    pub ulid: Ulid,
    pub machine_id: u64,
    pub field_job_id: Option<u64>,
    pub logged_by_user_id: Option<u64>,
    pub litres: f64,
    #[default]
    pub cost_paise: i64,
    pub hour_meter: Option<f64>,
    #[default]
    pub anomaly_flagged: bool,
    pub anomaly_reason: Option<String>,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,

    #[belongs_to]
    pub machine: BelongsTo<Machine>,
}

#[model]
pub struct Bill {
    pub id: u64,
    pub ulid: Ulid,
    pub bill_number: String,
    pub booking_id: u64,
    pub field_job_id: Option<u64>,
    pub farmer_id: u64,
    #[default]
    pub billed_quantity: f64,
    #[default]
    pub billing_unit: String,
    #[default]
    pub rate_paise: i64,
    #[default]
    pub subtotal_paise: i64,
    #[default]
    pub gst_paise: i64,
    #[default]
    pub adjustments_paise: i64,
    #[default]
    pub total_paise: i64,
    #[default]
    pub paid_paise: i64,
    #[default]
    pub status: String,
    #[default]
    pub payment_mode: String,
    pub promised_pay_date: Option<Date>,
    pub upi_uri: Option<String>,
    pub sent_at: Option<Timestamp>,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
    pub deleted_at: Option<Timestamp>,

    #[belongs_to]
    pub booking: BelongsTo<Booking>,
    #[belongs_to]
    pub farmer: BelongsTo<Farmer>,
    #[has_many]
    pub adjustments: HasMany<BillAdjustment>,
    #[has_many]
    pub payments: HasMany<KhataPayment>,
}

#[model]
pub struct BillAdjustment {
    pub id: u64,
    pub ulid: Ulid,
    pub bill_id: u64,
    pub delta_paise: i64,
    pub reason: String,
    pub created_by_user_id: u64,
    pub created_at: Timestamp,
}

#[model]
pub struct KhataPayment {
    pub id: u64,
    pub ulid: Ulid,
    pub bill_id: u64,
    pub farmer_id: u64,
    pub amount_paise: i64,
    #[default]
    pub method: String,
    pub reference: Option<String>,
    pub recorded_by_user_id: u64,
    pub paid_at: Timestamp,
}

#[model]
pub struct BaarishPlan {
    pub id: u64,
    pub ulid: Ulid,
    #[default]
    pub trigger_type: String,
    #[default]
    pub scope_type: String,
    pub village_id: Option<u64>,
    pub machine_id: Option<u64>,
    #[default]
    pub award_weather_bonus: bool,
    pub trigger_note: Option<String>,
    pub rain_mm: Option<i32>,
    #[default]
    pub shift_hours: i32,
    pub affected_assignments_json: Value,
    pub ai_explanation_hi: Option<String>,
    pub ai_explanation_en: Option<String>,
    pub farmer_notices_json: Value,
    #[default]
    pub status: String,
    pub created_by_user_id: u64,
    pub approved_by_user_id: Option<u64>,
    pub approved_at: Option<Timestamp>,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
}
