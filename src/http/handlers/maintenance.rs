use laravel::inertia::{self, Page, props};
use laravel::model::{create, update};
use laravel::prelude::*;
use laravel::str;
use serde_json::json;

use crate::actions::dharti;
use crate::models::{Assignment, Machine, MaintenanceTicket, SparePart, User};

#[laravel::input]
#[validate(authenticated)]
pub struct ReportBreakdownInput {
    pub machine_id: u64,
    #[validate(required, one_of(["breakdown", "service"]))]
    pub ticket_type: String,
    #[validate(required, max_length(300))]
    pub issue: String,
}

#[laravel::input]
#[validate(authenticated)]
pub struct RepairTicketInput {
    pub resolution_notes: Option<String>,
    pub service_interval_hours: Option<f64>,
}

#[laravel::input]
#[validate(authenticated)]
pub struct StoreSparePartInput {
    #[validate(required, max_length(40))]
    pub sku: String,
    #[validate(required, max_length(120))]
    pub name: String,
    pub quantity_on_hand: i32,
    pub reorder_level: Option<i32>,
    pub unit_cost_paise: i64,
}

pub async fn index(Authenticated(user): Authenticated<User>) -> laravel::Result<Page> {
    if !user.role.is_staff() {
        return Err(laravel::abort(403));
    }
    dharti::ensure_seed_data().await?;
    ensure_seed_spare_parts().await?;

    let machines = Machine::query()
        .filter(Machine::deleted_at.is_null())
        .order_by(Machine::code.asc())
        .get()
        .await?;

    let tickets = MaintenanceTicket::query()
        .with(MaintenanceTicket::machine)
        .order_by(MaintenanceTicket::created_at.desc())
        .limit(30)
        .get()
        .await?;

    let spare_parts = SparePart::query().order_by(SparePart::name.asc()).get().await?;

    Ok(inertia::render(
        "Maintenance/Index",
        props! {
            machines,
            tickets,
            spare_parts,
        },
    ))
}

/// 1-tap Breakdown report routed to the Mechanic with affected farmer alert preview.
pub async fn report_breakdown(
    Authenticated(user): Authenticated<User>,
    Valid(input): Valid<ReportBreakdownInput>,
) -> laravel::Result<Redirect> {
    if !user.role.is_staff() {
        return Err(laravel::abort(403));
    }

    let mut machine = Machine::find_or_fail(input.machine_id).await?;

    // Idempotent guard: ignore duplicate open ticket for the exact same machine & issue.
    if MaintenanceTicket::first_where(
        MaintenanceTicket::machine_id.eq(machine.id)
            & MaintenanceTicket::ticket_type.eq(&input.ticket_type)
            & MaintenanceTicket::issue.eq(&input.issue)
            & MaintenanceTicket::status.eq("open"),
    )
    .await?
    .is_some()
    {
        return Ok(redirect!(index));
    }
    let affected = Assignment::query()
        .filter(
            Assignment::machine_id.eq(machine.id)
                & Assignment::status.eq("scheduled")
                & Assignment::deleted_at.is_null(),
        )
        .count()
        .await? as i32;

    let alert_hi = format!(
        "सूचना: मशीन {} ({}) में खराबी ({}) आने के कारण मिस्त्री को भेजा गया है। प्रभावित {} बुकिंग को बारिश मोड से पुनः निर्धारित किया जा रहा है।",
        machine.code, machine.name, input.issue, affected
    );

    let ticket = create!(MaintenanceTicket {
        ulid: str::ulid(),
        machine_id: machine.id,
        ticket_type: &input.ticket_type,
        issue: &input.issue,
        status: "open",
        affected_bookings_count: affected,
        farmer_alert_hi: Some(&alert_hi),
        reported_by: user.id,
    })
    .await?;

    if input.ticket_type == "breakdown" {
        update!(machine { status: "breakdown" }).await?;
        let _ = dharti::notify(
            None,
            Some("mechanic"),
            "breakdown",
            format!("Breakdown reported: {} ({})", machine.code, machine.name),
            format!("Issue: {} · {} scheduled booking(s) affected.", input.issue, affected),
            Some("/maintenance?section=tickets"),
        )
        .await;
        let _ = dharti::notify(
            None,
            Some("manager"),
            "breakdown",
            format!("Machine breakdown: {} ({} slots affected)", machine.code, affected),
            format!("Issue: {} — use Schedule Shift to move affected slots if needed.", input.issue),
            Some("/baarish"),
        )
        .await;
    }

    dharti::record_audit(
        Some(user.id),
        "user",
        "maintenance.breakdown_reported",
        "maintenance_ticket",
        ticket.id.to_string(),
        format!(
            "Reported {} on {} ({} scheduled booking(s) affected)",
            input.ticket_type, machine.code, affected
        ),
        Some(input.issue),
        None,
        Some(json!({ "affected_bookings": affected })),
    )
    .await?;

    let _ = inertia::flash(
        "toast",
        format!("{} reported to mechanic ({} bookings affected)", machine.code, affected),
    );
    Ok(redirect!(index))
}

/// Idempotent Mark Repaired action for Mechanic / Manager / Owner.
pub async fn mark_repaired(
    Authenticated(user): Authenticated<User>,
    mut maintenance_ticket: MaintenanceTicket,
    Valid(input): Valid<RepairTicketInput>,
) -> laravel::Result<Redirect> {
    if !user.role.is_staff() {
        return Err(laravel::abort(403));
    }
    if maintenance_ticket.status == "repaired" {
        return Ok(redirect!(index));
    }

    update!(maintenance_ticket {
        status: "repaired",
        resolution_notes: input.resolution_notes.as_deref().or(Some("Repaired and field-tested")),
        repaired_by: Some(user.id),
        repaired_at: Some(laravel::now()),
    })
    .await?;

    if let Some(mut machine) = Machine::find(maintenance_ticket.machine_id).await? {
        let interval = input
            .service_interval_hours
            .filter(|h| h.is_finite() && *h > 0.0)
            .unwrap_or(250.0);
        let next_due = machine.engine_hours + interval;
        update!(machine {
            status: "available",
            service_due_hours: next_due,
        })
        .await?;
    }

    dharti::record_audit(
        Some(user.id),
        "user",
        "maintenance.repaired",
        "maintenance_ticket",
        maintenance_ticket.id.to_string(),
        format!("Marked maintenance ticket #{} repaired", maintenance_ticket.id),
        input.resolution_notes,
        None,
        Some(json!({ "status": "repaired" })),
    )
    .await?;

    let _ = inertia::flash("toast", "Machine repaired — available for booking again");
    Ok(redirect!(index))
}

pub async fn store_part(
    Authenticated(user): Authenticated<User>,
    Valid(input): Valid<StoreSparePartInput>,
) -> laravel::Result<Redirect> {
    if !user.role.is_staff() {
        return Err(laravel::abort(403));
    }
    if input.quantity_on_hand < 0 || input.unit_cost_paise < 0 {
        return Err(laravel::abort(422));
    }

    let part_id = if let Some(mut existing) = SparePart::first_where(SparePart::sku.eq(&input.sku)).await? {
        update!(existing {
            name: &input.name,
            quantity_on_hand: input.quantity_on_hand,
            reorder_level: input.reorder_level.unwrap_or(existing.reorder_level).max(0),
            unit_cost_paise: input.unit_cost_paise,
        })
        .await?;
        existing.id
    } else {
        let created = create!(SparePart {
            ulid: str::ulid(),
            sku: &input.sku,
            name: &input.name,
            quantity_on_hand: input.quantity_on_hand,
            reorder_level: input.reorder_level.unwrap_or(3).max(0),
            unit_cost_paise: input.unit_cost_paise,
        })
        .await?;
        created.id
    };

    dharti::record_audit(
        Some(user.id),
        "user",
        "maintenance.part_saved",
        "spare_part",
        part_id.to_string(),
        format!("Saved spare part {} ({})", input.name, input.sku),
        None,
        None,
        Some(json!({
            "sku": input.sku,
            "quantity_on_hand": input.quantity_on_hand,
            "unit_cost_paise": input.unit_cost_paise,
        })),
    )
    .await?;

    let _ = inertia::flash("toast", format!("Spare part {} updated", input.name));
    Ok(redirect!(index))
}

async fn ensure_seed_spare_parts() -> laravel::Result<()> {
    if SparePart::query().count().await? > 0 {
        return Ok(());
    }
    laravel::db::query!(
        "INSERT INTO spare_parts (ulid, sku, name, quantity_on_hand, reorder_level, unit_cost_paise, created_at, updated_at) VALUES \
         ('01JF0000000000000000000301', 'SP-OIL-01', 'Diesel Engine Oil Filter', 8, 4, 45000, NOW(), NOW()), \
         ('01JF0000000000000000000302', 'SP-BLD-02', 'Rotavator L-Blade Set (6 pc)', 2, 4, 180000, NOW(), NOW()), \
         ('01JF0000000000000000000303', 'SP-BLT-03', 'Combine Harvester V-Belt', 3, 3, 95000, NOW(), NOW()), \
         ('01JF0000000000000000000304', 'SP-HYD-04', 'Hydraulic Oil 5L Can', 6, 3, 145000, NOW(), NOW()) \
         ON CONFLICT (sku) DO NOTHING"
    )
    .statement()
    .await?;
    Ok(())
}
