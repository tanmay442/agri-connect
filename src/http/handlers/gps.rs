use laravel::db;
use laravel::inertia::{self, Page, props};
use laravel::model::create;
use laravel::prelude::*;
use laravel::str;
use serde_json::json;

use crate::actions::dharti;
use crate::models::{DEFAULT_BIGHA_SQ_FT, Farmer, Field, User, UserRole, Village, area_to_sq_m, polygon_area_sq_m};

#[laravel::input]
pub struct PolygonPoint {
    pub lat: f64,
    pub lng: f64,
}

#[laravel::input]
#[validate(authenticated)]
pub struct SaveGpsFieldInput {
    pub farmer_id: u64,
    #[validate(required, max_length(120))]
    pub name: String,
    pub crop: Option<String>,
    /// Confirmed acres agreed by farmer and operator (GPS polygon is estimate only!).
    pub confirmed_acres: f64,
    pub points: Vec<PolygonPoint>,
}

pub async fn index(Authenticated(user): Authenticated<User>) -> laravel::Result<Page> {
    dharti::ensure_seed_data().await?;

    let farmers = if user.role == UserRole::Farmer {
        Farmer::query()
            .filter(Farmer::user_id.eq(user.id) & Farmer::deleted_at.is_null())
            .with((Farmer::village, Farmer::fields))
            .get()
            .await?
    } else {
        Farmer::query()
            .filter(Farmer::deleted_at.is_null())
            .with((Farmer::village, Farmer::fields))
            .order_by(Farmer::name.asc())
            .get()
            .await?
    };

    Ok(inertia::render("Gps/WalkField", props! { farmers }))
}

pub async fn save_field(
    Authenticated(user): Authenticated<User>,
    Valid(input): Valid<SaveGpsFieldInput>,
) -> laravel::Result<Redirect> {
    if !input.confirmed_acres.is_finite() || input.confirmed_acres <= 0.0 {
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

    let coords: Vec<(f64, f64)> = input.points.iter().map(|p| (p.lat, p.lng)).collect();
    let est_sq_m = polygon_area_sq_m(&coords);
    let confirmed_sq_m = area_to_sq_m(input.confirmed_acres.max(0.05), "acre", bigha_sq_ft);
    let center_lat = (!coords.is_empty()).then(|| coords.iter().map(|(la, _)| *la).sum::<f64>() / coords.len() as f64);
    let center_lng = (!coords.is_empty()).then(|| coords.iter().map(|(_, ln)| *ln).sum::<f64>() / coords.len() as f64);

    let field = create!(Field {
        ulid: str::ulid(),
        farmer_id: farmer.id,
        name: &input.name,
        crop: input.crop.as_deref(),
        area_sq_m: confirmed_sq_m,
        original_area_value: input.confirmed_acres,
        original_area_unit: "acre",
        bigha_sq_ft_used: bigha_sq_ft,
        lat: center_lat,
        lng: center_lng,
        pin_source: Some("gps_walk_confirmed"),
    })
    .await?;

    let poly_json = json!(
        coords
            .iter()
            .map(|(la, ln)| json!({ "lat": la, "lng": ln }))
            .collect::<Vec<_>>()
    );
    let fid = field.id as i64;
    db::query!("UPDATE fields SET polygon_json = {poly_json} WHERE id = {fid}")
        .statement()
        .await?;

    dharti::record_audit(
        Some(user.id),
        "user",
        "field.gps_walk_saved",
        "field",
        field.id.to_string(),
        format!(
            "Saved GPS-walked field '{}' (GPS est {:.0} m², confirmed {:.2} ac)",
            field.name, est_sq_m, input.confirmed_acres
        ),
        None,
        None,
        Some(json!({ "estimated_sq_m": est_sq_m, "confirmed_acres": input.confirmed_acres })),
    )
    .await?;

    let _ = inertia::flash(
        "toast",
        format!(
            "GPS field '{}' saved ({:.2} acres confirmed)",
            field.name, input.confirmed_acres
        ),
    );
    Ok(redirect!(index))
}
