use laravel::inertia::{self, Page, props};
use laravel::model::{create, update};
use laravel::prelude::*;
use laravel::str;
use laravel::time::Timestamp;
use serde::Serialize;
use serde_json::json;

use crate::actions::dharti;
use crate::models::{
    Assignment, AuditLog, Booking, JumpRequest, Machine, Operator, RentalService, ScoreBreakdown, User,
};

#[derive(Serialize)]
struct ScoredBookingRow {
    booking: Booking,
    breakdown: ScoreBreakdown,
}

#[laravel::input]
#[validate(authenticated)]
pub struct AssignBookingInput {
    pub booking_id: u64,
    pub machine_id: u64,
    pub operator_id: Option<u64>,
    pub starts_at: Timestamp,
    pub ends_at: Timestamp,
    pub travel_minutes: Option<i32>,
    pub owner_override: Option<bool>,
    pub override_reason: Option<String>,
}

#[laravel::input]
#[validate(authenticated)]
pub struct UpdateServiceRateInput {
    pub rate_paise: i64,
    #[validate(required, max_length(255))]
    pub reason: String,
}

#[laravel::input]
#[validate(authenticated)]
pub struct RequestJumpInput {
    pub booking_id: u64,
    pub requested_score: i32,
    #[validate(required, max_length(300))]
    pub reason: String,
}

#[laravel::input]
#[validate(authenticated)]
pub struct DecideJumpInput {
    #[validate(required, one_of(["approved", "rejected"]))]
    pub decision: String,
    pub decision_note: Option<String>,
}

pub async fn index(Authenticated(user): Authenticated<User>) -> laravel::Result<Page> {
    if !user.role.is_staff() {
        return Err(laravel::abort(403));
    }
    dharti::ensure_seed_data().await?;

    let queue_bookings = Booking::query()
        .filter(Booking::status.eq("asked") & Booking::deleted_at.is_null())
        .with((Booking::farmer, Booking::field, Booking::service))
        .order_by(Booking::priority_score.desc())
        .order_by(Booking::created_at.asc())
        .get()
        .await?;

    let queue: Vec<ScoredBookingRow> = queue_bookings
        .into_iter()
        .map(|booking| {
            let breakdown = booking.score_breakdown();
            ScoredBookingRow { booking, breakdown }
        })
        .collect();

    let assignments = Assignment::query()
        .filter(Assignment::deleted_at.is_null())
        .with((Assignment::booking, Assignment::machine, Assignment::operator))
        .order_by(Assignment::starts_at.asc())
        .get()
        .await?;

    let machines = Machine::query()
        .filter(Machine::deleted_at.is_null())
        .order_by(Machine::code.asc())
        .get()
        .await?;

    let operators = Operator::query()
        .filter(Operator::active.eq(true) & Operator::deleted_at.is_null())
        .order_by(Operator::name.asc())
        .get()
        .await?;

    let services = RentalService::query().order_by(RentalService::id.asc()).get().await?;

    let audit_logs = AuditLog::query()
        .order_by(AuditLog::created_at.desc())
        .limit(20)
        .get()
        .await?;

    let jump_requests = JumpRequest::query()
        .with(JumpRequest::booking)
        .order_by(JumpRequest::created_at.desc())
        .limit(15)
        .get()
        .await?;

    Ok(inertia::render(
        "Schedule/Index",
        props! {
            queue,
            assignments,
            machines,
            operators,
            services,
            audit_logs,
            jump_requests,
        },
    ))
}

pub async fn assign(
    Authenticated(user): Authenticated<User>,
    Valid(input): Valid<AssignBookingInput>,
) -> laravel::Result<Response> {
    if !user.role.can_schedule() {
        return Ok(
            Json(json!({ "error": "Only managers and owners can schedule assignments." }))
                .with_status(403)
                .into_response(),
        );
    }

    let allow_override = input.owner_override.unwrap_or(false);
    if allow_override && !user.role.can_override_queue() {
        return Ok(
            Json(json!({ "error": "Only the owner can override an existing assignment." }))
                .with_status(403)
                .into_response(),
        );
    }

    match dharti::assign_booking_atomically(
        &user,
        input.booking_id,
        input.machine_id,
        input.operator_id,
        input.starts_at,
        input.ends_at,
        input.travel_minutes.unwrap_or(20),
        allow_override,
        input.override_reason,
    )
    .await?
    {
        Ok(assignment) => Ok(Json(json!({ "ok": true, "assignment": assignment }))
            .with_status(201)
            .into_response()),
        Err(reason) => Ok(Json(json!({ "error": reason })).with_status(409).into_response()),
    }
}

pub async fn update_service_rate(
    Authenticated(user): Authenticated<User>,
    mut rental_service: RentalService,
    Valid(input): Valid<UpdateServiceRateInput>,
) -> laravel::Result<Redirect> {
    if !user.role.can_override_queue() {
        return Err(laravel::abort(403));
    }
    if input.rate_paise <= 0 {
        return Err(laravel::abort(422));
    }

    let old_rate = rental_service.rate_paise;
    let new_rate = input.rate_paise.max(100);
    if old_rate == new_rate {
        return Ok(redirect!(index));
    }
    update!(rental_service { rate_paise: new_rate }).await?;

    dharti::record_audit(
        Some(user.id),
        "user",
        "service.rate.updated",
        "rental_service",
        rental_service.id.to_string(),
        format!("Updated {} rate", rental_service.name_en),
        Some(input.reason),
        Some(json!({ "rate_paise": old_rate })),
        Some(json!({ "rate_paise": rental_service.rate_paise })),
    )
    .await?;

    let _ = inertia::flash("toast", format!("Updated {} price", rental_service.name_en));

    Ok(redirect!(index))
}

/// Managers can request a priority jump; only the Owner can approve and override.
pub async fn request_jump(
    Authenticated(user): Authenticated<User>,
    Valid(input): Valid<RequestJumpInput>,
) -> laravel::Result<Redirect> {
    if !user.role.can_schedule() {
        return Err(laravel::abort(403));
    }

    let booking = Booking::find_or_fail(input.booking_id).await?;
    let clamped_score = input.requested_score.clamp(0, 100);

    // Idempotent guard: ignore duplicate identical pending jump request on the same booking.
    if JumpRequest::first_where(
        JumpRequest::booking_id.eq(booking.id)
            & JumpRequest::status.eq("pending")
            & JumpRequest::requested_score.eq(clamped_score)
            & JumpRequest::reason.eq(&input.reason),
    )
    .await?
    .is_some()
    {
        return Ok(redirect!(index));
    }

    let req = create!(JumpRequest {
        ulid: str::ulid(),
        booking_id: booking.id,
        requested_by_user_id: user.id,
        requested_score: clamped_score,
        reason: &input.reason,
        status: "pending",
    })
    .await?;

    dharti::record_audit(
        Some(user.id),
        "user",
        "queue.jump_requested",
        "booking",
        booking.id.to_string(),
        format!(
            "Requested priority jump on {} to {} pts (awaiting Owner approval)",
            booking.booking_code, req.requested_score
        ),
        Some(input.reason),
        Some(json!({ "priority_score": booking.priority_score })),
        Some(json!({ "requested_score": req.requested_score })),
    )
    .await?;

    let _ = inertia::flash(
        "toast",
        format!("Priority jump request sent ({})", booking.booking_code),
    );
    Ok(redirect!(index))
}

/// Idempotent Owner decision on a Manager's jump request.
pub async fn decide_jump(
    Authenticated(user): Authenticated<User>,
    mut jump_request: JumpRequest,
    Valid(input): Valid<DecideJumpInput>,
) -> laravel::Result<Redirect> {
    if !user.role.can_override_queue() {
        return Err(laravel::abort(403));
    }
    if jump_request.status != "pending" {
        return Ok(redirect!(index));
    }

    let approved = input.decision == "approved";
    update!(jump_request {
        status: &input.decision,
        decided_by_user_id: Some(user.id),
        decision_note: input.decision_note.as_deref(),
        decided_at: Some(laravel::now()),
    })
    .await?;

    if approved {
        let mut booking = Booking::find_or_fail(jump_request.booking_id).await?;
        let old_score = booking.priority_score;
        update!(booking {
            manual_score_override: Some(jump_request.requested_score),
            priority_score: jump_request.requested_score,
        })
        .await?;

        dharti::record_audit(
            Some(user.id),
            "user",
            "queue.jump_approved",
            "booking",
            booking.id.to_string(),
            format!(
                "Owner approved priority jump on {} ({} -> {} pts)",
                booking.booking_code, old_score, jump_request.requested_score
            ),
            input.decision_note.or_else(|| Some(jump_request.reason.clone())),
            Some(json!({ "priority_score": old_score })),
            Some(json!({ "priority_score": jump_request.requested_score })),
        )
        .await?;
    } else {
        dharti::record_audit(
            Some(user.id),
            "user",
            "queue.jump_rejected",
            "booking",
            jump_request.booking_id.to_string(),
            format!(
                "Owner rejected priority jump request #{} (requested {} pts)",
                jump_request.id, jump_request.requested_score
            ),
            input.decision_note.or_else(|| Some(jump_request.reason.clone())),
            None,
            Some(json!({ "status": "rejected" })),
        )
        .await?;
    }

    let _ = inertia::flash("toast", format!("Jump request decision recorded ({})", input.decision));
    Ok(redirect!(index))
}
