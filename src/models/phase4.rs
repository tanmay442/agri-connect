use laravel::model::{BelongsTo, model};
use laravel::str::Ulid;
use laravel::time::{Timestamp, civil::Date};

use crate::models::{Farmer, Machine};

/// Computes approximate planar geodesic polygon area in square meters using the Shoelace formula
/// projected at the polygon's mean latitude. Always presented as an estimate only!
pub fn polygon_area_sq_m(points: &[(f64, f64)]) -> f64 {
    if points.len() < 3 {
        return 0.0;
    }
    let mean_lat_rad = (points.iter().map(|(lat, _)| *lat).sum::<f64>() / points.len() as f64).to_radians();
    let meters_per_deg_lat = 111_132.92;
    let meters_per_deg_lng = 111_412.84 * mean_lat_rad.cos();

    let mut sum = 0.0;
    for i in 0..points.len() {
        let (lat1, lng1) = points[i];
        let (lat2, lng2) = points[(i + 1) % points.len()];
        let x1 = lng1 * meters_per_deg_lng;
        let y1 = lat1 * meters_per_deg_lat;
        let x2 = lng2 * meters_per_deg_lng;
        let y2 = lat2 * meters_per_deg_lat;
        sum += x1 * y2 - x2 * y1;
    }
    (sum.abs() * 0.5).round()
}

#[model]
pub struct ToolLoan {
    pub id: u64,
    pub ulid: Ulid,
    pub machine_id: u64,
    pub farmer_id: u64,
    #[default]
    pub daily_rate_paise: i64,
    #[default]
    pub deposit_paise: i64,
    pub due_date: Date,
    pub checkout_photo_url: Option<String>,
    pub checkin_photo_url: Option<String>,
    #[default]
    pub condition_out: String,
    pub condition_in: Option<String>,
    #[default]
    pub late_days: i32,
    #[default]
    pub late_fee_paise: i64,
    #[default]
    pub damage_deduction_paise: i64,
    #[default]
    pub refund_paise: i64,
    #[default]
    pub status: String,
    pub checked_out_by: u64,
    pub checked_in_by: Option<u64>,
    pub checked_out_at: Timestamp,
    pub checked_in_at: Option<Timestamp>,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,

    #[belongs_to]
    pub machine: BelongsTo<Machine>,
    #[belongs_to]
    pub farmer: BelongsTo<Farmer>,
}

#[model]
pub struct SparePart {
    pub id: u64,
    pub ulid: Ulid,
    pub sku: String,
    pub name: String,
    #[default]
    pub quantity_on_hand: i32,
    #[default]
    pub reorder_level: i32,
    #[default]
    pub unit_cost_paise: i64,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
}

#[model]
pub struct MaintenanceTicket {
    pub id: u64,
    pub ulid: Ulid,
    pub machine_id: u64,
    #[default]
    pub ticket_type: String,
    pub issue: String,
    #[default]
    pub status: String,
    #[default]
    pub affected_bookings_count: i32,
    pub farmer_alert_hi: Option<String>,
    pub resolution_notes: Option<String>,
    pub reported_by: u64,
    pub repaired_by: Option<u64>,
    pub repaired_at: Option<Timestamp>,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,

    #[belongs_to]
    pub machine: BelongsTo<Machine>,
}

#[model]
pub struct AppNotification {
    pub id: u64,
    pub ulid: Ulid,
    pub user_id: Option<u64>,
    pub role_target: Option<String>,
    pub title: String,
    pub body: String,
    #[default]
    pub category: String,
    pub action_url: Option<String>,
    pub read_at: Option<Timestamp>,
    pub created_at: Timestamp,
}
