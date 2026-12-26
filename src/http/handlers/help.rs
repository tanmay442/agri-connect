use laravel::inertia::{self, Page, props};
use laravel::model::create;
use laravel::prelude::*;
use laravel::str;
use serde_json::json;

use crate::actions::dharti;
use crate::models::{
    Bill, Booking, Farmer, FieldJob, IntakeItem, MaintenanceTicket, SparePart, ToolLoan, User, UserRole,
};

#[laravel::input]
#[validate(authenticated)]
pub struct HelpCallbackInput {
    #[validate(required, max_length(240))]
    pub message: String,
    pub urgency: Option<String>,
}

pub async fn show(Authenticated(user): Authenticated<User>) -> laravel::Result<Page> {
    dharti::ensure_seed_data().await?;

    let mut summary = json!({});

    match user.role {
        UserRole::Farmer => {
            if let Some(farmer) = Farmer::query()
                .filter(Farmer::user_id.eq(user.id) & Farmer::deleted_at.is_null())
                .with((Farmer::village, Farmer::fields))
                .first()
                .await?
            {
                let bills = Bill::query()
                    .filter(Bill::farmer_id.eq(farmer.id) & Bill::deleted_at.is_null())
                    .get()
                    .await?;
                let due_paise: i64 = bills.iter().map(|b| (b.total_paise - b.paid_paise).max(0)).sum();
                let open_bookings = Booking::query()
                    .filter(
                        Booking::farmer_id.eq(farmer.id)
                            & Booking::deleted_at.is_null()
                            & Booking::status.ne("done")
                            & Booking::status.ne("cancelled"),
                    )
                    .count()
                    .await?;
                summary = json!({
                    "village": farmer.village.as_ref().map(|v| v.name.as_str()).or(farmer.custom_village_name.as_deref()).unwrap_or("Indore"),
                    "fields_count": farmer.fields.iter().filter(|f| f.deleted_at.is_none()).count(),
                    "due_rupees": due_paise / 100,
                    "open_bookings": open_bookings,
                });
            }
        }
        UserRole::Operator => {
            let active_jobs = FieldJob::query()
                .filter(FieldJob::deleted_at.is_null() & FieldJob::status.ne("completed"))
                .count()
                .await?;
            let open_breakdowns = MaintenanceTicket::query()
                .filter(MaintenanceTicket::status.ne("repaired"))
                .count()
                .await?;
            summary = json!({
                "active_jobs": active_jobs,
                "open_breakdowns": open_breakdowns,
            });
        }
        UserRole::Mechanic => {
            let open_tickets = MaintenanceTicket::query()
                .filter(MaintenanceTicket::status.ne("repaired"))
                .count()
                .await?;
            let all_parts = SparePart::query().get().await?;
            let low_stock = all_parts.iter().filter(|p| p.quantity_on_hand <= p.reorder_level).count();
            let active_loans = ToolLoan::query()
                .filter(ToolLoan::status.eq("checked_out"))
                .count()
                .await?;
            summary = json!({
                "open_tickets": open_tickets,
                "low_stock_parts": low_stock,
                "active_tool_loans": active_loans,
            });
        }
        UserRole::Sarpanch | UserRole::Manager | UserRole::Owner => {
            let waiting_queue = Booking::query()
                .filter(Booking::status.eq("asked") & Booking::deleted_at.is_null())
                .count()
                .await?;
            let open_inbox = IntakeItem::query().filter(IntakeItem::status.eq("open")).count().await?;
            summary = json!({
                "waiting_queue": waiting_queue,
                "open_inbox": open_inbox,
            });
        }
    }

    Ok(inertia::render(
        "Help/Index",
        props! {
            summary,
            hub_phone => "+91 731 400 8820",
            telegram_handle => "t.me/destr1bot",
        },
    ))
}

pub async fn request_callback(
    Authenticated(user): Authenticated<User>,
    Valid(input): Valid<HelpCallbackInput>,
) -> laravel::Result<Redirect> {
    let farmer = Farmer::first_where(Farmer::user_id.eq(user.id) & Farmer::deleted_at.is_null()).await?;
    let urgency = input.urgency.as_deref().unwrap_or("normal");
    let role_str = format!("{:?}", user.role).to_lowercase();
    let role_tag = role_str.to_uppercase();

    let summary_text = format!(
        "[{} HELP · {}] {}: {}",
        role_tag,
        urgency.to_uppercase(),
        user.name,
        input.message.trim()
    );

    let item = create!(IntakeItem {
        ulid: str::ulid(),
        channel: "missed_call",
        farmer_id: farmer.as_ref().map(|f| f.id),
        phone: user.phone.as_deref().or(farmer.as_ref().map(|f| f.phone.as_str())),
        sender_name: Some(user.name.as_str()),
        summary: &summary_text,
        transcript: Some(input.message.trim()),
        status: "open",
    })
    .await?;

    dharti::record_audit(
        Some(user.id),
        "user",
        "help.callback_requested",
        "intake_item",
        item.id.to_string(),
        summary_text,
        None,
        None,
        Some(json!({ "role": role_str, "urgency": urgency })),
    )
    .await?;

    let _ = inertia::flash(
        "toast",
        "Help request sent to the Indore Hub manager. They will call you shortly.",
    );
    Ok(redirect!(show))
}
