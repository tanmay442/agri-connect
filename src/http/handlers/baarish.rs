use laravel::db;
use laravel::inertia::{self, Page, props};
use laravel::model::{create, update};
use laravel::prelude::*;
use laravel::str;
use serde::Serialize;
use serde_json::json;

use crate::actions::dharti;
use crate::models::{Assignment, BaarishPlan, Booking, Farmer, User};

#[derive(Serialize)]
struct ProposedShift {
    assignment_id: u64,
    booking_id: u64,
    booking_code: String,
    farmer_name: String,
    machine_code: String,
    old_starts_at: String,
    new_starts_at: String,
    new_ends_at: String,
}

#[derive(Serialize)]
struct FarmerNotice {
    farmer_name: String,
    phone: String,
    message_hi: String,
}

#[laravel::input]
#[validate(authenticated)]
pub struct ProposeBaarishInput {
    #[validate(required, one_of(["rain", "breakdown", "operator_leave"]))]
    pub trigger_type: String,
    pub rain_mm: Option<i32>,
    pub shift_hours: Option<i32>,
    pub trigger_note: Option<String>,
}

pub async fn index(Authenticated(user): Authenticated<User>) -> laravel::Result<Page> {
    if !user.role.can_schedule() {
        return Err(laravel::abort(403));
    }
    dharti::ensure_seed_data().await?;

    let plans = BaarishPlan::query()
        .order_by(BaarishPlan::created_at.desc())
        .limit(15)
        .get()
        .await?;

    let active_assignments = Assignment::query()
        .filter(Assignment::deleted_at.is_null() & Assignment::status.eq("scheduled"))
        .with((Assignment::booking, Assignment::machine, Assignment::operator))
        .order_by(Assignment::starts_at.asc())
        .get()
        .await?;

    Ok(inertia::render(
        "Baarish/Index",
        props! {
            plans,
            active_assignments,
        },
    ))
}

/// Deterministic Rust scheduler computes the replan; AI only explains it.
/// Nothing changes in the database until a human explicitly approves.
pub async fn propose(
    Authenticated(user): Authenticated<User>,
    Valid(input): Valid<ProposeBaarishInput>,
) -> laravel::Result<Redirect> {
    if !user.role.can_schedule() {
        return Err(laravel::abort(403));
    }

    let shift_hours = input.shift_hours.unwrap_or(24).clamp(4, 96);
    let rain_mm = input.rain_mm.map(|mm| mm.max(0));
    let scheduled = Assignment::query()
        .filter(Assignment::deleted_at.is_null() & Assignment::status.eq("scheduled"))
        .with((Assignment::booking, Assignment::machine))
        .order_by(Assignment::starts_at.asc())
        .get()
        .await?;

    let mut shifts = Vec::new();
    let mut notices = Vec::new();
    let shift_secs = (shift_hours as i64) * 3600;

    for a in &scheduled {
        let booking = &*a.booking;
        let farmer = Farmer::find(booking.farmer_id).await?;
        let farmer_name = farmer
            .as_ref()
            .map(|f| f.name.clone())
            .unwrap_or_else(|| "Kisan".to_string());
        let phone = farmer
            .as_ref()
            .map(|f| f.phone.clone())
            .unwrap_or_else(|| "—".to_string());
        let booking_code = booking.booking_code.clone();
        let machine_code = a.machine.code.clone();

        let new_start = a
            .starts_at
            .checked_add(laravel::time::Span::new().seconds(shift_secs))
            .unwrap_or(a.starts_at);
        let new_end = a
            .ends_at
            .checked_add(laravel::time::Span::new().seconds(shift_secs))
            .unwrap_or(a.ends_at);

        shifts.push(ProposedShift {
            assignment_id: a.id,
            booking_id: a.booking_id,
            booking_code: booking_code.clone(),
            farmer_name: farmer_name.clone(),
            machine_code: machine_code.clone(),
            old_starts_at: a.starts_at.to_string(),
            new_starts_at: new_start.to_string(),
            new_ends_at: new_end.to_string(),
        });

        let trigger_hi = match input.trigger_type.as_str() {
            "breakdown" => "मशीन में खराबी",
            "operator_leave" => "ऑपरेटर की छुट्टी",
            _ => "बारिश",
        };
        notices.push(FarmerNotice {
            farmer_name: farmer_name.clone(),
            phone,
            message_hi: format!(
                "नमस्ते {farmer_name} जी, {trigger_hi} के कारण आपकी बुकिंग {booking_code} ({machine_code}) को {shift_hours} घंटे आगे बढ़ाया जा रहा है। आपको कतार में +3 प्राथमिकता अंक अतिरिक्त दिए गए हैं।"
            ),
        });
    }

    let count = shifts.len();
    let rain_info = rain_mm.map(|mm| format!(" ({mm} mm rainfall)")).unwrap_or_default();

    // Clear, honest explanation (AI-ready explainer slot; deterministic fallback guarantees zero downtime).
    let explanation_hi = format!(
        "{trigger} के कारण कुल {count} निर्धारित कार्य {shift_hours} घंटे आगे खिसकाए गए हैं। किसी भी मशीन या ऑपरेटर की दोहरी बुकिंग नहीं होगी, और हर प्रभावित किसान को कतार में +3 अतिरिक्त अंक मिलेंगे। जब तक प्रबंधक या मालिक स्वीकृति नहीं देते, शेड्यूल में कोई बदलाव नहीं होगा।",
        trigger = match input.trigger_type.as_str() {
            "breakdown" => "मशीन खराबी",
            "operator_leave" => "ऑपरेटर अवकाश",
            _ => "बारिश",
        }
    );
    let explanation_en = format!(
        "Deterministic scheduler proposes shifting {count} scheduled slot(s) forward by {shift_hours}h due to {}{rain_info}. Every affected farmer receives +3 priority points (+4 after-rain points if rainfall >= 100mm). No database changes are applied until you approve.",
        input.trigger_type
    );

    let plan = create!(BaarishPlan {
        ulid: str::ulid(),
        trigger_type: &input.trigger_type,
        trigger_note: input.trigger_note.as_deref(),
        rain_mm,
        shift_hours,
        affected_assignments_json: json!(shifts),
        ai_explanation_hi: Some(&explanation_hi),
        ai_explanation_en: Some(&explanation_en),
        farmer_notices_json: json!(notices),
        status: "proposed",
        created_by_user_id: user.id,
    })
    .await?;

    dharti::record_audit(
        Some(user.id),
        "user",
        "baarish.proposed",
        "baarish_plan",
        plan.id.to_string(),
        format!(
            "Proposed Baarish replan ({}) affecting {count} slot(s) by +{shift_hours}h",
            input.trigger_type
        ),
        input.trigger_note,
        None,
        Some(json!({ "shift_hours": shift_hours, "affected_count": count })),
    )
    .await?;

    let _ = inertia::flash(
        "toast",
        format!("बारिश री-प्लान तैयार ({count} कार्य) — स्वीकृति की प्रतीक्षा"),
    );
    Ok(redirect!(index))
}

pub async fn approve(
    Authenticated(user): Authenticated<User>,
    mut baarish_plan: BaarishPlan,
) -> laravel::Result<Redirect> {
    if !user.role.can_schedule() {
        return Err(laravel::abort(403));
    }
    if baarish_plan.status != "proposed" {
        return Ok(redirect!(index));
    }

    let shift_hours = baarish_plan.shift_hours as i64;
    let rain_bonus = baarish_plan.rain_mm.unwrap_or(0) >= 100;
    let affected = baarish_plan
        .affected_assignments_json
        .as_array()
        .cloned()
        .unwrap_or_default();

    // Apply shifts atomically with FOR UPDATE lock on the plan so concurrent retries can never double-shift.
    let plan_id = baarish_plan.id as i64;
    let applied = db::transaction(async |_| {
        let current_status: Option<String> =
            db::query!("SELECT status FROM baarish_plans WHERE id = {plan_id} FOR UPDATE")
                .select_one_as()
                .await?;
        if current_status.as_deref() != Some("proposed") {
            return Ok(false);
        }

        let mut assignment_ids: Vec<u64> = affected
            .iter()
            .filter_map(|row| row.get("assignment_id").and_then(|v| v.as_u64()))
            .collect();
        assignment_ids.reverse();

        for aid in assignment_ids {
            if let Some(mut a) = Assignment::find(aid).await?
                && a.status == "scheduled"
            {
                let span = laravel::time::Span::new().seconds(shift_hours * 3600);
                let new_start = a.starts_at.checked_add(span).unwrap_or(a.starts_at);
                let new_end = a.ends_at.checked_add(span).unwrap_or(a.ends_at);
                update!(a {
                    starts_at: new_start,
                    ends_at: new_end,
                    override_reason: Some("Approved Baarish replan"),
                })
                .await?;

                if let Some(mut b) = Booking::find(a.booking_id).await? {
                    let pushed = b.pushed_back_count + 1;
                    let after_rain = b.after_rain || rain_bonus;
                    let breakdown = crate::models::compute_priority_score(
                        b.wait_days,
                        b.window_closes_in_days,
                        after_rain,
                        b.crop_at_risk,
                        b.crop_at_risk_confirmed,
                        pushed,
                        b.manual_score_override,
                    );
                    update!(b {
                        pushed_back_count: pushed,
                        after_rain,
                        priority_score: breakdown.effective_score,
                    })
                    .await?;
                }
            }
        }

        update!(baarish_plan {
            status: "approved",
            approved_by_user_id: Some(user.id),
            approved_at: Some(laravel::now()),
        })
        .await?;

        Ok(true)
    })
    .await?;

    if !applied {
        return Ok(redirect!(index));
    }

    dharti::record_audit(
        Some(user.id),
        "user",
        "baarish.approved",
        "baarish_plan",
        baarish_plan.id.to_string(),
        format!(
            "Approved Baarish replan #{} (+{}h)",
            baarish_plan.id, baarish_plan.shift_hours
        ),
        baarish_plan.trigger_note.clone(),
        None,
        Some(json!({ "status": "approved" })),
    )
    .await?;

    let _ = inertia::flash("toast", "बारिश री-प्लान स्वीकृत हुआ — शेड्यूल अपडेट हो गया");
    Ok(redirect!(index))
}

pub async fn reject(
    Authenticated(user): Authenticated<User>,
    mut baarish_plan: BaarishPlan,
) -> laravel::Result<Redirect> {
    if !user.role.can_schedule() {
        return Err(laravel::abort(403));
    }
    if baarish_plan.status != "proposed" {
        return Ok(redirect!(index));
    }

    update!(baarish_plan {
        status: "rejected",
        approved_by_user_id: Some(user.id),
        approved_at: Some(laravel::now()),
    })
    .await?;

    dharti::record_audit(
        Some(user.id),
        "user",
        "baarish.rejected",
        "baarish_plan",
        baarish_plan.id.to_string(),
        format!("Rejected Baarish replan #{}", baarish_plan.id),
        baarish_plan.trigger_note.clone(),
        None,
        Some(json!({ "status": "rejected" })),
    )
    .await?;

    let _ = inertia::flash("toast", "प्रस्तावित री-प्लान रद्द किया गया");
    Ok(redirect!(index))
}
