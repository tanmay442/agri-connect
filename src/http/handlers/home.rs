use laravel::inertia::{self, Page, props};
use laravel::prelude::*;
use serde_json::json;

use crate::actions::dharti;
use crate::models::{
    Assignment, AuditLog, Booking, Farmer, Machine, MaintenanceTicket, RentalService, SparePart, User, Village,
};

pub async fn show(Authenticated(user): Authenticated<User>) -> laravel::Result<Page> {
    dharti::ensure_seed_data().await?;

    let services = RentalService::query()
        .filter(RentalService::active.eq(true))
        .order_by(RentalService::id.asc())
        .get()
        .await?;

    let my_farmer = Farmer::query()
        .filter(Farmer::user_id.eq(user.id) & Farmer::deleted_at.is_null())
        .with((Farmer::village, Farmer::fields))
        .first()
        .await?;

    let my_bookings = if let Some(ref farmer) = my_farmer {
        Booking::query()
            .filter(Booking::farmer_id.eq(farmer.id) & Booking::deleted_at.is_null())
            .with((Booking::service, Booking::field, Booking::assignments))
            .order_by(Booking::created_at.desc())
            .limit(10)
            .get()
            .await?
    } else {
        Vec::new()
    };

    let sarpanch_vid = dharti::sarpanch_village_id(&user).await?;

    let waiting_bookings = if let Some(vid) = sarpanch_vid {
        let village_farmer_ids: Vec<u64> = Farmer::query()
            .filter(Farmer::village_id.eq(Some(vid)) & Farmer::deleted_at.is_null())
            .get()
            .await?
            .into_iter()
            .map(|f| f.id)
            .collect();
        Booking::query()
            .filter(Booking::status.eq("asked") & Booking::deleted_at.is_null())
            .with((Booking::farmer, Booking::field, Booking::service))
            .order_by(Booking::priority_score.desc())
            .order_by(Booking::created_at.asc())
            .get()
            .await?
            .into_iter()
            .filter(|b| village_farmer_ids.contains(&b.farmer_id))
            .take(10)
            .collect()
    } else {
        Booking::query()
            .filter(Booking::status.eq("asked") & Booking::deleted_at.is_null())
            .with((Booking::farmer, Booking::field, Booking::service))
            .order_by(Booking::priority_score.desc())
            .order_by(Booking::created_at.asc())
            .limit(10)
            .get()
            .await?
    };

    let active_assignments = Assignment::query()
        .filter(Assignment::deleted_at.is_null())
        .with((Assignment::booking, Assignment::machine, Assignment::operator))
        .order_by(Assignment::starts_at.asc())
        .limit(10)
        .get()
        .await?;

    let machines_count = Machine::query().filter(Machine::deleted_at.is_null()).count().await?;
    let farmers_count = if let Some(vid) = sarpanch_vid {
        Farmer::query()
            .filter(Farmer::village_id.eq(Some(vid)) & Farmer::deleted_at.is_null())
            .count()
            .await?
    } else {
        Farmer::query().filter(Farmer::deleted_at.is_null()).count().await?
    };
    let unverified_villages = Village::query()
        .filter(Village::is_verified.eq(false) & Village::deleted_at.is_null())
        .count()
        .await?;

    let open_tickets = MaintenanceTicket::query()
        .filter(MaintenanceTicket::status.eq("open"))
        .count()
        .await?;
    let low_stock_parts = SparePart::query()
        .get()
        .await?
        .iter()
        .filter(|part| part.quantity_on_hand <= part.reorder_level)
        .count();

    let recent_audit = AuditLog::query()
        .order_by(AuditLog::created_at.desc())
        .limit(10)
        .get()
        .await?;

    Ok(inertia::render(
        "Home",
        props! {
            services,
            my_farmer,
            my_bookings,
            waiting_bookings,
            active_assignments,
            recent_audit,
            stats => json!({
                "machines_count": machines_count,
                "farmers_count": farmers_count,
                "waiting_count": waiting_bookings.len(),
                "unverified_villages": unverified_villages,
                "open_tickets": open_tickets,
                "low_stock_parts": low_stock_parts,
            }),
        },
    ))
}
