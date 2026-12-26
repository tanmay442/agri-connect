use laravel::inertia::{self, Page, props};
use laravel::model::{create, update};
use laravel::prelude::*;
use laravel::str;
use laravel::time::civil::Date;
use serde_json::json;

use crate::actions::dharti;
use crate::models::{Booking, Farmer, FarmerGroup, RentalService, User, UserRole, compute_priority_score};

#[laravel::input]
#[validate(authenticated)]
pub struct StoreBookingInput {
    pub farmer_id: u64,
    pub field_id: Option<u64>,
    pub service_id: u64,
    pub preferred_date: Date,
    pub crop: Option<String>,
    pub window_closes_in_days: Option<i32>,
    pub after_rain: Option<bool>,
    pub crop_at_risk: Option<bool>,
    pub notes: Option<String>,
}

#[laravel::input]
pub struct GroupBookingEntry {
    pub farmer_id: u64,
    pub field_id: Option<u64>,
    pub crop: Option<String>,
}

#[laravel::input]
#[validate(authenticated)]
pub struct StoreGroupBookingInput {
    pub service_id: u64,
    pub preferred_date: Date,
    pub entries: Vec<GroupBookingEntry>,
}

#[laravel::input]
#[validate(authenticated)]
pub struct OverrideBookingInput {
    pub manual_score_override: Option<i32>,
    pub crop_at_risk_confirmed: Option<bool>,
    pub quoted_rate_paise: Option<i64>,
    #[validate(required, max_length(300))]
    pub reason: String,
}

pub async fn index(Authenticated(user): Authenticated<User>) -> laravel::Result<Page> {
    dharti::ensure_seed_data().await?;

    let services = RentalService::query()
        .filter(RentalService::active.eq(true))
        .order_by(RentalService::id.asc())
        .get()
        .await?;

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

    let recent_bookings = if user.role == UserRole::Farmer || sarpanch_vid.is_some() {
        let my_ids: Vec<u64> = farmers.iter().map(|f| f.id).collect();
        Booking::query()
            .filter(Booking::deleted_at.is_null())
            .with((Booking::farmer, Booking::field, Booking::service))
            .order_by(Booking::created_at.desc())
            .get()
            .await?
            .into_iter()
            .filter(|b| my_ids.contains(&b.farmer_id))
            .take(15)
            .collect()
    } else {
        Booking::query()
            .filter(Booking::deleted_at.is_null())
            .with((Booking::farmer, Booking::field, Booking::service))
            .order_by(Booking::created_at.desc())
            .limit(15)
            .get()
            .await?
    };

    Ok(inertia::render(
        "Bookings/Create",
        props! {
            services,
            farmers,
            recent_bookings,
        },
    ))
}

pub async fn store(
    Authenticated(user): Authenticated<User>,
    Valid(input): Valid<StoreBookingInput>,
) -> laravel::Result<Redirect> {
    let farmer = Farmer::find_or_fail(input.farmer_id).await?;
    if user.role == UserRole::Farmer && farmer.user_id != Some(user.id) {
        return Err(laravel::abort(403));
    }
    let service = RentalService::find_or_fail(input.service_id).await?;

    let (quoted_rate_paise, group_discount_applied) = compute_rate(&farmer, &service).await?;
    let after_rain = input.after_rain.unwrap_or(false);
    let crop_at_risk = input.crop_at_risk.unwrap_or(false);
    let crop_at_risk_confirmed = crop_at_risk && user.role.can_schedule();
    let window_closes_in_days = input.window_closes_in_days.map(|d| d.max(0));

    let breakdown = compute_priority_score(
        0,
        window_closes_in_days,
        after_rain,
        crop_at_risk,
        crop_at_risk_confirmed,
        0,
        None,
    );

    let code = format!("DH-{}", &str::ulid().to_string()[18..26]);
    let booking = create!(Booking {
        ulid: str::ulid(),
        booking_code: &code,
        farmer_id: farmer.id,
        field_id: input.field_id,
        service_id: service.id,
        requested_by_user_id: Some(user.id),
        crop: input.crop.as_deref(),
        preferred_date: input.preferred_date,
        status: "asked",
        source: if user.role == UserRole::Sarpanch {
            "sarpanch"
        } else {
            "app"
        },
        window_closes_in_days,
        after_rain,
        crop_at_risk,
        crop_at_risk_confirmed,
        priority_score: breakdown.effective_score,
        quoted_rate_paise,
        group_discount_applied,
        notes: input.notes.as_deref(),
    })
    .await?;

    dharti::record_audit(
        Some(user.id),
        "user",
        "booking.created",
        "booking",
        booking.id.to_string(),
        format!(
            "Booked {} for {} ({})",
            service.name_en, farmer.name, booking.booking_code
        ),
        None,
        None,
        Some(json!({ "priority_score": booking.priority_score, "rate_paise": booking.quoted_rate_paise })),
    )
    .await?;

    let _ = inertia::flash(
        "toast",
        format!(
            "Booking {} created for {} — {} ({} priority pts)",
            booking.booking_code, farmer.name, service.name_en, booking.priority_score
        ),
    );

    Ok(redirect!(index))
}

pub async fn store_group(
    Authenticated(user): Authenticated<User>,
    Valid(input): Valid<StoreGroupBookingInput>,
) -> laravel::Result<Redirect> {
    if !matches!(user.role, UserRole::Sarpanch | UserRole::Manager | UserRole::Owner) {
        return Err(laravel::abort(403));
    }

    let sarpanch_vid = dharti::sarpanch_village_id(&user).await?;
    let service = RentalService::find_or_fail(input.service_id).await?;
    let batch = str::ulid().to_string();
    let mut created_count = 0usize;

    for entry in &input.entries {
        let Ok(farmer) = Farmer::find_or_fail(entry.farmer_id).await else {
            continue;
        };
        if let Some(vid) = sarpanch_vid
            && farmer.village_id != Some(vid)
        {
            return Err(laravel::abort_with(
                403,
                "A Sarpanch can only book for families in their assigned village.",
            ));
        }
        let (quoted_rate_paise, group_discount_applied) = compute_rate(&farmer, &service).await?;
        let today = laravel::time::today();
        let days_until = (input.preferred_date - today).get_days();
        let window_closes = Some(days_until.clamp(1, 7));
        let score = compute_priority_score(1, window_closes, false, false, false, 0, None);
        let code = format!("DH-{}", &str::ulid().to_string()[18..26]);
        create!(Booking {
            ulid: str::ulid(),
            booking_code: &code,
            farmer_id: farmer.id,
            field_id: entry.field_id,
            service_id: service.id,
            requested_by_user_id: Some(user.id),
            batch_ulid: Some(&batch),
            crop: entry.crop.as_deref(),
            preferred_date: input.preferred_date,
            status: "asked",
            source: "sarpanch",
            wait_days: 1,
            window_closes_in_days: window_closes,
            priority_score: score.effective_score,
            quoted_rate_paise,
            group_discount_applied,
        })
        .await?;
        created_count += 1;
    }

    if created_count > 0 {
        dharti::record_audit(
            Some(user.id),
            "user",
            "booking.group_created",
            "booking_batch",
            batch,
            format!(
                "Booked {created_count} families in one group batch ({})",
                service.name_en
            ),
            None,
            None,
            Some(json!({ "service_id": service.id, "count": created_count })),
        )
        .await?;
    }

    let _ = inertia::flash("toast", format!("Booked {created_count} families in one group batch"));

    Ok(redirect!(index))
}

pub async fn override_booking(
    Authenticated(user): Authenticated<User>,
    mut booking: Booking,
    Valid(input): Valid<OverrideBookingInput>,
) -> laravel::Result<Redirect> {
    if !user.role.can_schedule() {
        return Err(laravel::abort(403));
    }
    if input.manual_score_override.is_some() && !user.role.can_override_queue() {
        return Err(laravel::abort(403));
    }

    if input.quoted_rate_paise.is_some_and(|r| r < 0) {
        return Err(laravel::abort(422));
    }

    let old = json!({
        "priority_score": booking.priority_score,
        "manual_score_override": booking.manual_score_override,
        "crop_at_risk_confirmed": booking.crop_at_risk_confirmed,
        "quoted_rate_paise": booking.quoted_rate_paise,
    });

    let crop_at_risk_confirmed = input.crop_at_risk_confirmed.unwrap_or(booking.crop_at_risk_confirmed);
    let manual_score_override = input
        .manual_score_override
        .map(|s| s.clamp(0, 100))
        .or(booking.manual_score_override);
    let quoted_rate_paise = input.quoted_rate_paise.unwrap_or(booking.quoted_rate_paise);

    let breakdown = compute_priority_score(
        booking.wait_days,
        booking.window_closes_in_days,
        booking.after_rain,
        booking.crop_at_risk,
        crop_at_risk_confirmed,
        booking.pushed_back_count,
        manual_score_override,
    );

    if booking.crop_at_risk_confirmed == crop_at_risk_confirmed
        && booking.manual_score_override == manual_score_override
        && booking.priority_score == breakdown.effective_score
        && booking.quoted_rate_paise == quoted_rate_paise
    {
        return Ok(Redirect::to("/schedule"));
    }

    update!(booking {
        crop_at_risk_confirmed,
        manual_score_override,
        priority_score: breakdown.effective_score,
        quoted_rate_paise,
    })
    .await?;

    dharti::record_audit(
        Some(user.id),
        "user",
        "booking.manual_override",
        "booking",
        booking.id.to_string(),
        format!("Manual override on {}", booking.booking_code),
        Some(input.reason),
        Some(old),
        Some(json!({
            "priority_score": booking.priority_score,
            "manual_score_override": booking.manual_score_override,
            "crop_at_risk_confirmed": booking.crop_at_risk_confirmed,
            "quoted_rate_paise": booking.quoted_rate_paise,
        })),
    )
    .await?;

    let _ = inertia::flash("toast", format!("Updated {} with logged reason", booking.booking_code));

    Ok(Redirect::to("/schedule"))
}

async fn compute_rate(farmer: &Farmer, service: &RentalService) -> laravel::Result<(i64, bool)> {
    if farmer.group_approved
        && let Some(gid) = farmer.group_id
        && let Some(group) = FarmerGroup::find(gid).await?
    {
        let discounted = service.rate_paise * (100 - group.discount_percent as i64) / 100;
        return Ok((discounted, true));
    }

    Ok((service.rate_paise, false))
}
