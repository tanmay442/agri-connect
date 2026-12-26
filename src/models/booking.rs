use laravel::model::{BelongsTo, HasMany, model};
use laravel::str::Ulid;
use laravel::time::{Timestamp, civil::Date};
use serde::Serialize;
use serde_json::Value;

use crate::models::{Farmer, Field, Machine, Operator, RentalService};

#[derive(Clone, Debug, Serialize)]
pub struct ScoreBreakdown {
    pub wait_points: i32,
    pub window_points: i32,
    pub rain_points: i32,
    pub crop_risk_points: i32,
    pub pushed_back_points: i32,
    pub computed_total: i32,
    pub effective_score: i32,
}

pub fn compute_priority_score(
    wait_days: i32,
    window_closes_in_days: Option<i32>,
    after_rain: bool,
    crop_at_risk: bool,
    crop_at_risk_confirmed: bool,
    pushed_back_count: i32,
    manual_score_override: Option<i32>,
) -> ScoreBreakdown {
    let wait_points = wait_days.clamp(0, 10);
    let window_points = match window_closes_in_days {
        Some(d) if d <= 2 => 8,
        Some(d) if d <= 5 => 5,
        _ => 0,
    };
    let rain_points = if after_rain { 4 } else { 0 };
    let crop_risk_points = if crop_at_risk && crop_at_risk_confirmed { 6 } else { 0 };
    let pushed_back_points = pushed_back_count.max(0) * 3;
    let computed_total = wait_points + window_points + rain_points + crop_risk_points + pushed_back_points;
    let effective_score = manual_score_override.unwrap_or(computed_total);

    ScoreBreakdown {
        wait_points,
        window_points,
        rain_points,
        crop_risk_points,
        pushed_back_points,
        computed_total,
        effective_score,
    }
}

#[model]
pub struct Booking {
    pub id: u64,
    pub ulid: Ulid,
    pub booking_code: String,
    pub farmer_id: u64,
    pub field_id: Option<u64>,
    pub service_id: u64,
    pub requested_by_user_id: Option<u64>,
    pub batch_ulid: Option<String>,
    pub crop: Option<String>,
    pub preferred_date: Date,
    #[default]
    pub status: String,
    #[default]
    pub source: String,
    #[default]
    pub wait_days: i32,
    pub window_closes_in_days: Option<i32>,
    #[default]
    pub after_rain: bool,
    #[default]
    pub crop_at_risk: bool,
    #[default]
    pub crop_at_risk_confirmed: bool,
    #[default]
    pub pushed_back_count: i32,
    #[default]
    pub priority_score: i32,
    pub manual_score_override: Option<i32>,
    #[default]
    pub quoted_rate_paise: i64,
    #[default]
    pub group_discount_applied: bool,
    pub notes: Option<String>,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
    pub deleted_at: Option<Timestamp>,

    #[belongs_to]
    pub farmer: BelongsTo<Farmer>,
    #[belongs_to]
    pub field: BelongsTo<Option<Field>>,
    #[belongs_to(foreign_key = "service_id")]
    pub service: BelongsTo<RentalService>,
    #[has_many]
    pub assignments: HasMany<Assignment>,
}

impl Booking {
    pub fn score_breakdown(&self) -> ScoreBreakdown {
        compute_priority_score(
            self.wait_days,
            self.window_closes_in_days,
            self.after_rain,
            self.crop_at_risk,
            self.crop_at_risk_confirmed,
            self.pushed_back_count,
            self.manual_score_override,
        )
    }
}

#[model]
pub struct Assignment {
    pub id: u64,
    pub ulid: Ulid,
    pub booking_id: u64,
    pub machine_id: u64,
    pub operator_id: Option<u64>,
    pub attachment_machine_id: Option<i64>,
    pub starts_at: Timestamp,
    pub ends_at: Timestamp,
    #[default]
    pub travel_minutes: i32,
    #[default]
    pub status: String,
    pub override_reason: Option<String>,
    pub assigned_by: Option<u64>,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
    pub deleted_at: Option<Timestamp>,

    #[belongs_to]
    pub booking: BelongsTo<Booking>,
    #[belongs_to]
    pub machine: BelongsTo<Machine>,
    #[belongs_to]
    pub operator: BelongsTo<Option<Operator>>,
}

#[model]
pub struct AuditLog {
    pub id: u64,
    pub ulid: Ulid,
    pub actor_id: Option<u64>,
    #[default]
    pub actor_type: String,
    pub event: String,
    pub subject_type: String,
    pub subject_id: String,
    pub summary: String,
    pub reason: Option<String>,
    pub old_value: Option<Value>,
    pub new_value: Option<Value>,
    #[default]
    pub created_at: Timestamp,
}
