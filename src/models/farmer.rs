use laravel::model::{BelongsTo, HasMany, model};
use laravel::str::Ulid;
use laravel::time::Timestamp;

pub const SQ_M_PER_ACRE: f64 = 4_046.86;
pub const SQ_M_PER_HECTARE: f64 = 10_000.0;
pub const SQ_M_PER_SQ_KM: f64 = 1_000_000.0;
pub const SQ_M_PER_SQ_FT: f64 = 0.092_903_04;
pub const DEFAULT_BIGHA_SQ_FT: i32 = 12_000;

pub fn area_to_sq_m(value: f64, unit: &str, bigha_sq_ft: i32) -> f64 {
    match unit {
        "acre" => value * SQ_M_PER_ACRE,
        "hectare" => value * SQ_M_PER_HECTARE,
        "sq_m" => value,
        "sq_km" => value * SQ_M_PER_SQ_KM,
        _ => value * (bigha_sq_ft as f64 * SQ_M_PER_SQ_FT),
    }
}

pub fn sq_m_to_acres(sq_m: f64) -> f64 {
    (sq_m / SQ_M_PER_ACRE * 100.0).round() / 100.0
}

pub fn sq_m_to_bigha(sq_m: f64, bigha_sq_ft: i32) -> f64 {
    let denom = (bigha_sq_ft.max(1) as f64) * SQ_M_PER_SQ_FT;
    (sq_m / denom * 100.0).round() / 100.0
}

#[model]
pub struct Village {
    pub id: u64,
    pub ulid: Ulid,
    pub name: String,
    pub name_hi: Option<String>,
    pub tehsil: Option<String>,
    #[default]
    pub distance_km: i32,
    #[default]
    pub travel_minutes: i32,
    #[default]
    pub bigha_sq_ft: i32,
    #[default]
    pub is_verified: bool,
    pub sarpanch_user_id: Option<u64>,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
    pub deleted_at: Option<Timestamp>,
}

#[model]
pub struct FarmerGroup {
    pub id: u64,
    pub ulid: Ulid,
    pub name: String,
    pub village_id: Option<u64>,
    pub leader_user_id: Option<u64>,
    #[default]
    pub discount_percent: i32,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
    pub deleted_at: Option<Timestamp>,

    #[belongs_to]
    pub village: BelongsTo<Option<Village>>,
}

#[model]
pub struct Farmer {
    pub id: u64,
    pub ulid: Ulid,
    pub user_id: Option<u64>,
    pub name: String,
    pub phone: String,
    pub village_id: Option<u64>,
    pub custom_village_name: Option<String>,
    pub group_id: Option<u64>,
    #[default]
    pub group_approved: bool,
    #[default]
    pub dues_paise: i64,
    pub telegram_chat_id: Option<i64>,
    pub notes: Option<String>,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
    pub deleted_at: Option<Timestamp>,

    #[belongs_to]
    pub village: BelongsTo<Option<Village>>,
    #[belongs_to(foreign_key = "group_id")]
    pub group: BelongsTo<Option<FarmerGroup>>,
    #[has_many]
    pub fields: HasMany<Field>,
}

#[model]
pub struct Field {
    pub id: u64,
    pub ulid: Ulid,
    pub farmer_id: u64,
    pub name: String,
    pub crop: Option<String>,
    pub area_sq_m: f64,
    pub original_area_value: f64,
    #[default]
    pub original_area_unit: String,
    #[default]
    pub bigha_sq_ft_used: i32,
    pub lat: Option<f64>,
    pub lng: Option<f64>,
    pub pin_source: Option<String>,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
    pub deleted_at: Option<Timestamp>,

    #[belongs_to]
    pub farmer: BelongsTo<Farmer>,
}
