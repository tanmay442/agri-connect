use laravel::inertia::{self, Page, props};
use laravel::model::{create, update};
use laravel::prelude::*;
use laravel::str;
use serde_json::json;

use crate::actions::dharti;
use crate::models::{DEFAULT_BIGHA_SQ_FT, Farmer, FarmerGroup, Field, User, UserRole, Village, area_to_sq_m};

#[laravel::input]
#[validate(authenticated)]
pub struct StoreFarmerInput {
    #[validate(required, max_length(120))]
    pub name: String,
    #[validate(required, max_length(20))]
    pub phone: String,
    pub village_id: Option<u64>,
    pub other_village_name: Option<String>,
    pub group_id: Option<u64>,
    pub notes: Option<String>,
}

#[laravel::input]
#[validate(authenticated)]
pub struct StoreFieldInput {
    pub farmer_id: u64,
    #[validate(required, max_length(120))]
    pub name: String,
    pub crop: Option<String>,
    pub area_value: f64,
    #[validate(required, one_of(["bigha", "acre", "hectare", "sq_m", "sq_km"]))]
    pub area_unit: String,
    pub lat: Option<f64>,
    pub lng: Option<f64>,
    pub pin_source: Option<String>,
}

#[laravel::input]
#[validate(authenticated)]
pub struct UpdateVillageInput {
    pub bigha_sq_ft: i32,
    pub travel_minutes: i32,
    pub is_verified: bool,
    #[validate(required, max_length(255))]
    pub reason: String,
}

pub async fn index(Authenticated(user): Authenticated<User>) -> laravel::Result<Page> {
    dharti::ensure_seed_data().await?;

    let sarpanch_vid = dharti::sarpanch_village_id(&user).await?;

    let farmers = if user.role == UserRole::Farmer {
        Farmer::query()
            .filter(Farmer::user_id.eq(user.id) & Farmer::deleted_at.is_null())
            .with((Farmer::village, Farmer::group, Farmer::fields))
            .get()
            .await?
    } else if let Some(vid) = sarpanch_vid {
        Farmer::query()
            .filter(Farmer::village_id.eq(Some(vid)) & Farmer::deleted_at.is_null())
            .with((Farmer::village, Farmer::group, Farmer::fields))
            .order_by(Farmer::name.asc())
            .get()
            .await?
    } else {
        Farmer::query()
            .filter(Farmer::deleted_at.is_null())
            .with((Farmer::village, Farmer::group, Farmer::fields))
            .order_by(Farmer::name.asc())
            .get()
            .await?
    };

    let villages = if let Some(vid) = sarpanch_vid {
        Village::query()
            .filter(Village::id.eq(vid) & Village::deleted_at.is_null())
            .get()
            .await?
    } else {
        Village::query()
            .filter(Village::deleted_at.is_null())
            .order_by(Village::name.asc())
            .get()
            .await?
    };

    let groups = if let Some(vid) = sarpanch_vid {
        FarmerGroup::query()
            .filter(FarmerGroup::village_id.eq(Some(vid)) & FarmerGroup::deleted_at.is_null())
            .order_by(FarmerGroup::name.asc())
            .get()
            .await?
    } else {
        FarmerGroup::query()
            .filter(FarmerGroup::deleted_at.is_null())
            .order_by(FarmerGroup::name.asc())
            .get()
            .await?
    };

    Ok(inertia::render(
        "Farmers/Index",
        props! {
            farmers,
            villages,
            groups,
        },
    ))
}

pub async fn store(
    Authenticated(user): Authenticated<User>,
    Valid(input): Valid<StoreFarmerInput>,
) -> laravel::Result<Redirect> {
    if user.role == UserRole::Farmer {
        return Err(laravel::abort(403));
    }
    let digits: String = input.phone.chars().filter(char::is_ascii_digit).collect();
    let phone = if digits.len() > 10 {
        digits[digits.len() - 10..].to_string()
    } else {
        digits
    };

    let mut village_id = input.village_id;
    let mut custom_village_name = None;
    if village_id.is_none()
        && let Some(other) = input
            .other_village_name
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
    {
        let v = create!(Village {
            ulid: str::ulid(),
            name: other,
            distance_km: 15,
            travel_minutes: 30,
            bigha_sq_ft: DEFAULT_BIGHA_SQ_FT,
            is_verified: false,
        })
        .await?;
        village_id = Some(v.id);
        custom_village_name = Some(other.to_string());
    }

    let farmer = create!(Farmer {
        ulid: str::ulid(),
        name: &input.name,
        phone: &phone,
        village_id,
        custom_village_name: custom_village_name.as_deref(),
        group_id: input.group_id,
        group_approved: user.role.can_schedule(),
        notes: input.notes.as_deref(),
    })
    .await?;

    dharti::record_audit(
        Some(user.id),
        "user",
        "farmer.created",
        "farmer",
        farmer.id.to_string(),
        format!("Registered farmer {} ({})", farmer.name, farmer.phone),
        None,
        None,
        Some(json!({ "phone": farmer.phone })),
    )
    .await?;

    let _ = inertia::flash("toast", format!("Added farmer {}", farmer.name));

    Ok(redirect!(index))
}

pub async fn store_field(
    Authenticated(user): Authenticated<User>,
    Valid(input): Valid<StoreFieldInput>,
) -> laravel::Result<Redirect> {
    if !input.area_value.is_finite() || input.area_value <= 0.0 {
        return Err(laravel::abort(422));
    }
    let farmer = Farmer::find_or_fail(input.farmer_id).await?;
    if user.role == UserRole::Farmer && farmer.user_id != Some(user.id) {
        return Err(laravel::abort(403));
    }
    let bigha_sq_ft = match farmer.village_id {
        Some(vid) => Village::find(vid)
            .await?
            .map(|v| v.bigha_sq_ft)
            .unwrap_or(DEFAULT_BIGHA_SQ_FT),
        None => DEFAULT_BIGHA_SQ_FT,
    };

    let area_sq_m = area_to_sq_m(input.area_value.max(0.01), &input.area_unit, bigha_sq_ft);

    let field = create!(Field {
        ulid: str::ulid(),
        farmer_id: farmer.id,
        name: &input.name,
        crop: input.crop.as_deref(),
        area_sq_m,
        original_area_value: input.area_value,
        original_area_unit: &input.area_unit,
        bigha_sq_ft_used: bigha_sq_ft,
        lat: input.lat,
        lng: input.lng,
        pin_source: input.pin_source.as_deref(),
    })
    .await?;

    dharti::record_audit(
        Some(user.id),
        "user",
        "field.created",
        "field",
        field.id.to_string(),
        format!(
            "Saved field '{}' for {} ({} {})",
            field.name, farmer.name, field.original_area_value, field.original_area_unit
        ),
        None,
        None,
        Some(json!({ "area_sq_m": field.area_sq_m, "lat": field.lat, "lng": field.lng })),
    )
    .await?;

    let _ = inertia::flash("toast", format!("Saved field {}", field.name));

    Ok(redirect!(index))
}

pub async fn update_village(
    Authenticated(user): Authenticated<User>,
    mut village: Village,
    Valid(input): Valid<UpdateVillageInput>,
) -> laravel::Result<Redirect> {
    if !user.role.can_schedule() {
        return Err(laravel::abort(403));
    }

    let next_bigha = input.bigha_sq_ft.clamp(5_000, 30_000);
    let next_travel = input.travel_minutes.clamp(5, 180);
    if village.bigha_sq_ft == next_bigha
        && village.travel_minutes == next_travel
        && village.is_verified == input.is_verified
    {
        return Ok(redirect!(index));
    }

    let old = json!({
        "bigha_sq_ft": village.bigha_sq_ft,
        "travel_minutes": village.travel_minutes,
        "is_verified": village.is_verified,
    });

    update!(village {
        bigha_sq_ft: next_bigha,
        travel_minutes: next_travel,
        is_verified: input.is_verified,
    })
    .await?;

    dharti::record_audit(
        Some(user.id),
        "user",
        "village.updated",
        "village",
        village.id.to_string(),
        format!("Updated village {} settings", village.name),
        Some(input.reason),
        Some(old),
        Some(json!({
            "bigha_sq_ft": village.bigha_sq_ft,
            "travel_minutes": village.travel_minutes,
            "is_verified": village.is_verified,
        })),
    )
    .await?;

    let _ = inertia::flash("toast", format!("Updated {}", village.name));

    Ok(redirect!(index))
}
