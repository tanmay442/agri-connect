use laravel::db;
use laravel::inertia::{self, Page, props};
use laravel::model::{create, update};
use laravel::prelude::*;
use laravel::str;
use serde::Serialize;
use serde_json::json;

use crate::actions::dharti;
use crate::models::{Assignment, BaarishPlan, Booking, Farmer, Machine, User, Village};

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
    #[validate(required, one_of(["weather", "road_access", "machine_operator", "local_event", "other", "rain", "breakdown", "operator_leave"]))]
    pub trigger_type: String,
    #[validate(one_of(["all", "village", "machine"]))]
    pub scope_type: Option<String>,
    pub village_id: Option<u64>,
    pub machine_id: Option<u64>,
    pub rain_mm: Option<i32>,
    pub award_weather_bonus: Option<bool>,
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

    let villages = Village::query()
        .filter(Village::deleted_at.is_null())
        .order_by(Village::name.asc())
        .get()
        .await?;

    let machines = Machine::query()
        .filter(Machine::deleted_at.is_null())
        .order_by(Machine::code.asc())
        .get()
        .await?;

    Ok(inertia::render(
        "Baarish/Index",
        props! {
            plans,
            active_assignments,
            villages,
            machines,
        },
    ))
}

/// Deterministic Rust scheduler computes the replan; AI/explainer only summarizes it.
/// Nothing changes in the database until a human explicitly approves.
pub async fn propose(
    Authenticated(user): Authenticated<User>,
    Valid(input): Valid<ProposeBaarishInput>,
) -> laravel::Result<Redirect> {
    if !user.role.can_schedule() {
        return Err(laravel::abort(403));
    }

    let shift_hours = input.shift_hours.unwrap_or(24).clamp(1, 168);
    let rain_mm = input.rain_mm.map(|mm| mm.max(0));
    let scope_type = input.scope_type.as_deref().unwrap_or("all");
    let award_weather_bonus = input.award_weather_bonus.unwrap_or(false)
        || rain_mm.unwrap_or(0) >= 100
        || input.trigger_type == "rain";

    let scope_label_en = match scope_type {
        "village" => match input.village_id {
            Some(vid) => Village::find(vid)
                .await?
                .map(|v| format!("village {}", v.name))
                .unwrap_or_else(|| "selected village".to_string()),
            None => "selected village".to_string(),
        },
        "machine" => match input.machine_id {
            Some(mid) => Machine::find(mid)
                .await?
                .map(|m| format!("machine {} ({})", m.name, m.code))
                .unwrap_or_else(|| "selected machine".to_string()),
            None => "selected machine".to_string(),
        },
        _ => "all villages".to_string(),
    };
    let scope_label_hi = match scope_type {
        "village" => match input.village_id {
            Some(vid) => Village::find(vid)
                .await?
                .map(|v| format!("{} गाँव", v.name))
                .unwrap_or_else(|| "चयनित गाँव".to_string()),
            None => "चयनित गाँव".to_string(),
        },
        "machine" => match input.machine_id {
            Some(mid) => Machine::find(mid)
                .await?
                .map(|m| format!("मशीन {} ({})", m.name, m.code))
                .unwrap_or_else(|| "चयनित मशीन".to_string()),
            None => "चयनित मशीन".to_string(),
        },
        _ => "सभी गाँवों".to_string(),
    };

    let scheduled = Assignment::query()
        .filter(Assignment::deleted_at.is_null() & Assignment::status.eq("scheduled"))
        .with((Assignment::booking, Assignment::machine))
        .order_by(Assignment::starts_at.asc())
        .get()
        .await?;

    let mut shifts = Vec::new();
    let mut notices = Vec::new();
    let shift_secs = (shift_hours as i64) * 3600;

    let (trigger_en, trigger_hi) = match input.trigger_type.as_str() {
        "weather" | "rain" => ("weather / wet field conditions", "मौसम और खेत की स्थिति"),
        "road_access" => ("road / field access delay", "रास्ते या पहुँच में देरी"),
        "machine_operator" | "breakdown" | "operator_leave" => ("machine or operator delay", "मशीन या ऑपरेटर की देरी"),
        "local_event" => ("local village schedule change", "गाँव के स्थानीय कार्यक्रम"),
        _ => ("operational delay", "संचालन देरी"),
    };

    for a in &scheduled {
        if scope_type == "machine" && input.machine_id.is_some() && Some(a.machine_id) != input.machine_id {
            continue;
        }

        let booking = &*a.booking;
        let farmer = Farmer::find(booking.farmer_id).await?;
        if scope_type == "village" && input.village_id.is_some() {
            let f_vid = farmer.as_ref().and_then(|f| f.village_id);
            if f_vid != input.village_id {
                continue;
            }
        }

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

        notices.push(FarmerNotice {
            farmer_name: farmer_name.clone(),
            phone,
            message_hi: format!(
                "नमस्ते {farmer_name} जी, {trigger_hi} के कारण आपकी बुकिंग {booking_code} ({machine_code}) का समय {shift_hours} घंटे आगे बढ़ाया गया है। आपको कतार में +3 प्राथमिकता अंक अतिरिक्त दिए गए हैं।"
            ),
        });
    }

    let count = shifts.len();
    let bonus_note = if award_weather_bonus {
        " Affected bookings also receive +4 weather priority points."
    } else {
        ""
    };

    let explanation_hi = format!(
        "{scope_label_hi} में {trigger_hi} के कारण {count} कार्य {shift_hours} घंटे आगे खिसकाने का प्रस्ताव तैयार है। हर प्रभावित किसान को कतार में +3 अतिरिक्त अंक मिलेंगे। स्वीकृति के बिना शेड्यूल में कोई बदलाव नहीं होगा।"
    );
    let explanation_en = format!(
        "Preview ready for {scope_label_en}: shifts {count} scheduled slot(s) forward by +{shift_hours}h due to {trigger_en}. Every affected booking receives +3 priority points.{bonus_note} Nothing changes until you approve."
    );

    let plan = create!(BaarishPlan {
        ulid: str::ulid(),
        trigger_type: &input.trigger_type,
        scope_type,
        village_id: input.village_id,
        machine_id: input.machine_id,
        award_weather_bonus,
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
        "schedule_shift.proposed",
        "baarish_plan",
        plan.id.to_string(),
        format!(
            "Proposed schedule shift ({scope_label_en}, {}) affecting {count} slot(s) by +{shift_hours}h",
            input.trigger_type
        ),
        input.trigger_note,
        None,
        Some(json!({
            "scope_type": scope_type,
            "village_id": input.village_id,
            "machine_id": input.machine_id,
            "shift_hours": shift_hours,
            "affected_count": count
        })),
    )
    .await?;

    let _ = inertia::flash(
        "toast",
        format!("Schedule shift preview ready ({count} slot(s) +{shift_hours}h) — awaiting approval"),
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
    let rain_bonus = baarish_plan.award_weather_bonus || baarish_plan.rain_mm.unwrap_or(0) >= 100;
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

    let _ = inertia::flash("toast", "Rain re-plan approved — schedule updated");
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

    let _ = inertia::flash("toast", "Proposed re-plan discarded");
    Ok(redirect!(index))
}
