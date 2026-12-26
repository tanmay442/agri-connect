use laravel::db::Json;
use laravel::model::model;
use laravel::str::Ulid;
use laravel::time::{Timestamp, civil::Date};

#[model]
pub struct RentalService {
    pub id: u64,
    pub slug: String,
    pub name_en: String,
    pub name_hi: String,
    #[default]
    pub billing_unit: String,
    pub rate_paise: i64,
    #[default]
    pub deposit_paise: i64,
    #[default]
    pub requires_operator: bool,
    pub machine_category: String,
    #[default]
    pub active: bool,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
}

#[model]
pub struct Machine {
    pub id: u64,
    pub ulid: Ulid,
    pub code: String,
    pub name: String,
    pub category: String,
    #[default]
    pub status: String,
    #[default]
    pub engine_hours: f64,
    #[default]
    pub service_due_hours: f64,
    #[default]
    pub hourly_cost_paise: i64,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
    pub deleted_at: Option<Timestamp>,
}

#[model]
pub struct Operator {
    pub id: u64,
    pub ulid: Ulid,
    pub user_id: Option<u64>,
    pub name: String,
    pub phone: String,
    #[default]
    pub skills: Json<Vec<String>>,
    pub on_leave_until: Option<Date>,
    #[default]
    pub active: bool,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
    pub deleted_at: Option<Timestamp>,
}
