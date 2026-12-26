use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};

use laravel::ai::{self, Agent, Tools};
use laravel::model::{create, update};
use laravel::str;
use laravel::time::civil::Date;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

use crate::actions::dharti;
use crate::models::{
    Bill, Booking, Farmer, Field, FieldJob, IntakeItem, Machine, Operator, RentalService, VoiceSession,
    compute_priority_score,
};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VoiceToolEvent {
    pub tool: String,
    pub label: String,
    pub ok: bool,
}

#[derive(Clone)]
pub struct DhartiVoiceAgent {
    pub user_id: u64,
    pub session_id: u64,
    pub farmer_id: Option<u64>,
    pub preferred_lang: String,
    pub today_iso: String,
    pub latest_user_text: String,
    pub confirmed_this_turn: Arc<AtomicBool>,
    pub tool_events: Arc<Mutex<Vec<VoiceToolEvent>>>,
    pub booked_code: Arc<Mutex<Option<String>>>,
}

impl DhartiVoiceAgent {
    pub fn new(
        user_id: u64,
        session_id: u64,
        farmer_id: Option<u64>,
        preferred_lang: impl Into<String>,
        today_iso: impl Into<String>,
        latest_user_text: impl Into<String>,
    ) -> Self {
        Self {
            user_id,
            session_id,
            farmer_id,
            preferred_lang: preferred_lang.into(),
            today_iso: today_iso.into(),
            latest_user_text: latest_user_text.into(),
            confirmed_this_turn: Arc::new(AtomicBool::new(false)),
            tool_events: Arc::new(Mutex::new(Vec::new())),
            booked_code: Arc::new(Mutex::new(None)),
        }
    }

    pub fn push_tool(&self, tool: &str, label: impl Into<String>, ok: bool) {
        if let Ok(mut guard) = self.tool_events.lock() {
            guard.push(VoiceToolEvent {
                tool: tool.to_string(),
                label: label.into(),
                ok,
            });
        }
    }

    pub fn take_tool_events(&self) -> Vec<VoiceToolEvent> {
        self.tool_events
            .lock()
            .map(|g| g.clone())
            .unwrap_or_default()
    }

    pub fn take_booked_code(&self) -> Option<String> {
        self.booked_code.lock().ok().and_then(|g| g.clone())
    }
}

/// Look up the current farmer's profile, village, saved fields (with bigha/acres), and unpaid Khata dues.
#[ai::tool]
async fn get_farmer_profile_and_fields(agent: &DhartiVoiceAgent) -> laravel::Result<Value> {
    let Some(fid) = agent.farmer_id else {
        agent.push_tool("get_farmer_profile_and_fields", "No farmer selected", false);
        return Ok(json!({ "error": "No farmer profile linked to this session yet." }));
    };

    let Some(farmer) = Farmer::query()
        .filter(Farmer::id.eq(fid) & Farmer::deleted_at.is_null())
        .with((Farmer::village, Farmer::fields))
        .first()
        .await?
    else {
        agent.push_tool("get_farmer_profile_and_fields", "Farmer not found", false);
        return Ok(json!({ "error": "Farmer record not found." }));
    };

    let unpaid_bills = Bill::query()
        .filter(Bill::farmer_id.eq(fid) & Bill::deleted_at.is_null())
        .get()
        .await?;
    let due_paise: i64 = unpaid_bills
        .iter()
        .map(|b| (b.total_paise - b.paid_paise).max(0))
        .sum();

    let fields: Vec<Value> = farmer
        .fields
        .iter()
        .filter(|f| f.deleted_at.is_none())
        .map(|f| {
            json!({
                "field_id": f.id,
                "name": f.name,
                "area_acres": (f.area_sq_m / 4046.8564224 * 100.0).round() / 100.0,
                "original_area": f.original_area_value,
                "original_unit": f.original_area_unit,
            })
        })
        .collect();

    let village_name = farmer
        .village
        .as_ref()
        .map(|v| v.name.clone())
        .or_else(|| farmer.custom_village_name.clone())
        .unwrap_or_else(|| "Indore".to_string());

    agent.push_tool(
        "get_farmer_profile_and_fields",
        format!("Loaded {}'s fields ({})", farmer.name, fields.len()),
        true,
    );

    Ok(json!({
        "farmer_id": farmer.id,
        "name": farmer.name,
        "village": village_name,
        "khata_due_rupees": due_paise / 100,
        "fields": fields,
    }))
}

/// List all available farm machines and their live 0% GST rental rates.
#[ai::tool]
async fn list_services_and_rates(agent: &DhartiVoiceAgent) -> laravel::Result<Value> {
    let services = RentalService::query()
        .filter(RentalService::active.eq(true))
        .order_by(RentalService::id.asc())
        .get()
        .await?;

    let rows: Vec<Value> = services
        .iter()
        .map(|s| {
            json!({
                "slug": s.slug,
                "name_en": s.name_en,
                "name_hi": s.name_hi,
                "rate_rupees": s.rate_paise / 100,
                "unit": s.billing_unit,
                "gst": "0%"
            })
        })
        .collect();

    agent.push_tool(
        "list_services_and_rates",
        format!("Checked {} live machine rates", rows.len()),
        true,
    );

    Ok(json!({ "services": rows }))
}

/// Check the farmer's bookings, status, fair-queue score breakdown, assigned machine/operator, and field job progress.
#[ai::tool]
async fn check_booking_status_and_queue(agent: &DhartiVoiceAgent) -> laravel::Result<Value> {
    let Some(fid) = agent.farmer_id else {
        agent.push_tool("check_booking_status_and_queue", "No farmer linked", false);
        return Ok(json!({ "bookings": [] }));
    };

    let bookings = Booking::query()
        .filter(Booking::farmer_id.eq(fid) & Booking::deleted_at.is_null())
        .with((Booking::service, Booking::field, Booking::assignments))
        .order_by(Booking::created_at.desc())
        .limit(8)
        .get()
        .await?;

    let mut rows: Vec<Value> = Vec::with_capacity(bookings.len());
    for b in &bookings {
        let breakdown = b.score_breakdown();
        let active_assignment = b.assignments.iter().find(|a| a.deleted_at.is_none());
        let (machine_info, operator_info, slot_info, job_info) = if let Some(a) = active_assignment {
            let m = Machine::find(a.machine_id).await?;
            let op = match a.operator_id {
                Some(oid) => Operator::find(oid).await?,
                None => None,
            };
            let job = FieldJob::first_where(FieldJob::assignment_id.eq(a.id) & FieldJob::deleted_at.is_null()).await?;
            (
                m.map(|m| format!("{} ({})", m.name, m.code)),
                op.map(|o| format!("{} ({})", o.name, o.phone)),
                Some(format!("{} to {}", a.starts_at, a.ends_at)),
                job.map(|j| {
                    json!({
                        "job_status": j.status,
                        "confirmed_acres": j.confirmed_acres,
                        "estimated_acres": j.estimated_acres,
                    })
                }),
            )
        } else {
            (None, None, None, None)
        };

        rows.push(json!({
            "booking_code": b.booking_code,
            "machine_service": b.service.name_en,
            "machine_service_hi": b.service.name_hi,
            "field": b.field.as_ref().map(|f| f.name.as_str()).unwrap_or("Saved field"),
            "preferred_date": b.preferred_date.to_string(),
            "crop": b.crop,
            "status": b.status,
            "priority_score": breakdown.effective_score,
            "score_breakdown": {
                "wait_pts": breakdown.wait_points,
                "window_pts": breakdown.window_points,
                "rain_pts": breakdown.rain_points,
                "crop_risk_pts": breakdown.crop_risk_points,
                "push_back_pts": breakdown.pushed_back_points,
            },
            "quoted_rate_rupees": b.quoted_rate_paise / 100,
            "unit": b.service.billing_unit,
            "assigned_machine": machine_info,
            "assigned_operator": operator_info,
            "scheduled_slot": slot_info,
            "field_job": job_info,
        }));
    }

    agent.push_tool(
        "check_booking_status_and_queue",
        format!("Checked {} booking(s) & assignments", rows.len()),
        true,
    );

    Ok(json!({ "bookings": rows }))
}

/// Look up all of the farmer's Khata bills, paid amounts, adjustments, promised pay dates, and total balance due (0% GST).
#[ai::tool]
async fn get_farmer_khata_bills(agent: &DhartiVoiceAgent) -> laravel::Result<Value> {
    let Some(fid) = agent.farmer_id else {
        agent.push_tool("get_farmer_khata_bills", "No farmer linked", false);
        return Ok(json!({ "bills": [], "total_due_rupees": 0 }));
    };

    let bills = Bill::query()
        .filter(Bill::farmer_id.eq(fid) & Bill::deleted_at.is_null())
        .with(Bill::booking)
        .order_by(Bill::created_at.desc())
        .limit(10)
        .get()
        .await?;

    let total_due_paise: i64 = bills.iter().map(|b| (b.total_paise - b.paid_paise).max(0)).sum();
    let rows: Vec<Value> = bills
        .iter()
        .map(|b| {
            let balance = (b.total_paise - b.paid_paise).max(0);
            json!({
                "bill_number": b.bill_number,
                "booking_code": b.booking.booking_code,
                "status": b.status,
                "billed_quantity": b.billed_quantity,
                "unit": b.billing_unit,
                "total_rupees": b.total_paise / 100,
                "paid_rupees": b.paid_paise / 100,
                "balance_due_rupees": balance / 100,
                "adjustments_rupees": b.adjustments_paise / 100,
                "gst": "0%",
                "payment_mode": b.payment_mode,
                "promised_pay_date": b.promised_pay_date.map(|d| d.to_string()),
            })
        })
        .collect();

    agent.push_tool(
        "get_farmer_khata_bills",
        format!("Checked {} Khata bill(s)", rows.len()),
        true,
    );

    Ok(json!({
        "total_due_rupees": total_due_paise / 100,
        "bills": rows,
    }))
}

/// Stage a booking draft once machine, date, and crop are known. Resets confirmation count to 0 so the farmer can confirm twice.
#[ai::tool(sequential)]
async fn stage_booking_draft(
    agent: &DhartiVoiceAgent,
    /// Service slug from list_services_and_rates (e.g. tractor_plough, rotavator, harvester, straw_reaper, seed_drill, sprayer).
    service_slug: String,
    /// Optional saved field_id from get_farmer_profile_and_fields. Omit to use farmer's primary field.
    field_id: Option<u64>,
    /// Preferred date in YYYY-MM-DD format.
    preferred_date: String,
    /// Crop name (e.g. Soybean, Wheat, Gram, Onion).
    crop: String,
) -> laravel::Result<Value> {
    let Some(fid) = agent.farmer_id else {
        agent.push_tool("stage_booking_draft", "Missing farmer profile", false);
        return Ok(json!({ "ok": false, "error": "No farmer selected." }));
    };

    let normalized_slug = service_slug.trim().to_lowercase().replace([' ', '-'], "_");
    let service = match RentalService::first_where(
        RentalService::slug.eq(&normalized_slug) & RentalService::active.eq(true),
    )
    .await?
    {
        Some(s) => s,
        None => {
            let all = RentalService::query()
                .filter(RentalService::active.eq(true))
                .get()
                .await?;
            match all.into_iter().find(|s| {
                s.slug.contains(&normalized_slug)
                    || s.name_en.to_lowercase().contains(&normalized_slug.replace('_', " "))
            }) {
                Some(s) => s,
                None => {
                    agent.push_tool("stage_booking_draft", "Unknown machine", false);
                    return Ok(json!({
                        "ok": false,
                        "error": "Unknown machine slug. Call list_services_and_rates first."
                    }));
                }
            }
        }
    };

    let parsed_date = preferred_date
        .trim()
        .parse::<Date>()
        .unwrap_or_else(|_| laravel::time::today().tomorrow().unwrap_or_else(|_| laravel::time::today()));

    let resolved_field = if let Some(fl_id) = field_id {
        Field::first_where(Field::id.eq(fl_id) & Field::farmer_id.eq(fid) & Field::deleted_at.is_null()).await?
    } else {
        Field::first_where(Field::farmer_id.eq(fid) & Field::deleted_at.is_null()).await?
    };

    let Some(mut sess) = VoiceSession::find(agent.session_id).await? else {
        return Ok(json!({ "ok": false, "error": "Voice session not found." }));
    };

    update!(sess {
        farmer_id: Some(fid),
        service_slug: Some(service.slug.as_str()),
        field_id: resolved_field.as_ref().map(|f| f.id),
        preferred_date: Some(parsed_date),
        crop: Some(crop.trim()),
        awaiting_confirm: true,
        confirm_count: 0,
    })
    .await?;

    let field_name = resolved_field
        .as_ref()
        .map(|f| f.name.as_str())
        .unwrap_or("Primary field");

    agent.push_tool(
        "stage_booking_draft",
        format!("Staged {} ({}) — awaiting 2x confirm", service.name_en, parsed_date),
        true,
    );

    Ok(json!({
        "ok": true,
        "confirm_count": 0,
        "required_confirmations": 2,
        "summary": {
            "machine": service.name_en,
            "machine_hi": service.name_hi,
            "field": field_name,
            "date": parsed_date.to_string(),
            "crop": crop.trim(),
            "rate_rupees": service.rate_paise / 100,
            "unit": service.billing_unit,
        },
        "next_step": "Read back this short summary and ask the farmer to say 'confirm kare' (confirmation 1 of 2)."
    }))
}

/// Record one verbal 'confirm kare' confirmation from the farmer for the staged booking draft.
#[ai::tool(sequential)]
async fn record_booking_confirmation(
    agent: &DhartiVoiceAgent,
    /// The farmer's exact confirmation words from their latest message.
    farmer_phrase: String,
) -> laravel::Result<Value> {
    if agent.confirmed_this_turn.swap(true, Ordering::SeqCst) {
        return Ok(json!({
            "ok": false,
            "error": "Only one confirmation is allowed per farmer turn. Wait for the farmer to say 'confirm kare' again in their next turn."
        }));
    }

    if !looks_like_confirmation(&agent.latest_user_text) && !looks_like_confirmation(&farmer_phrase) {
        agent.push_tool("record_booking_confirmation", "Phrase not explicit confirm", false);
        return Ok(json!({
            "ok": false,
            "error": "The farmer did not say 'confirm kare' or confirm yet. Ask them clearly to say 'confirm kare'."
        }));
    }

    let Some(mut sess) = VoiceSession::find(agent.session_id).await? else {
        return Ok(json!({ "ok": false, "error": "Voice session not found." }));
    };

    if !sess.awaiting_confirm || sess.service_slug.is_none() || sess.preferred_date.is_none() {
        return Ok(json!({
            "ok": false,
            "error": "No staged booking draft exists yet. Call stage_booking_draft first."
        }));
    }

    let next_count = (sess.confirm_count + 1).min(2);
    update!(sess {
        confirm_count: next_count,
    })
    .await?;

    if next_count < 2 {
        agent.push_tool(
            "record_booking_confirmation",
            "Confirmation 1 of 2 recorded",
            true,
        );
        Ok(json!({
            "ok": true,
            "confirm_count": next_count,
            "required_confirmations": 2,
            "ready_to_book": false,
            "next_step": "Confirmation 1 of 2 received. Repeat the machine, date, and crop briefly and ask the farmer to say 'confirm kare' ONE MORE TIME before booking."
        }))
    } else {
        agent.push_tool(
            "record_booking_confirmation",
            "Confirmation 2 of 2 recorded — ready to book",
            true,
        );
        Ok(json!({
            "ok": true,
            "confirm_count": next_count,
            "required_confirmations": 2,
            "ready_to_book": true,
            "next_step": "Double confirmation complete (2/2). Call create_booking now."
        }))
    }
}

/// Finalize and create the booking in Postgres. Strictly requires confirm_count >= 2.
#[ai::tool(sequential)]
async fn create_booking(agent: &DhartiVoiceAgent) -> laravel::Result<Value> {
    let Some(mut sess) = VoiceSession::find(agent.session_id).await? else {
        return Ok(json!({ "ok": false, "error": "Voice session not found." }));
    };

    if sess.confirm_count < 2 {
        agent.push_tool(
            "create_booking",
            format!("Blocked: only {}/2 confirmations", sess.confirm_count),
            false,
        );
        return Ok(json!({
            "ok": false,
            "error": format!(
                "Double confirmation required before booking (currently {}/2). Ask the farmer to say 'confirm kare' again.",
                sess.confirm_count
            )
        }));
    }

    let (Some(fid), Some(slug), Some(pdate)) = (sess.farmer_id, sess.service_slug.clone(), sess.preferred_date) else {
        return Ok(json!({
            "ok": false,
            "error": "Staged booking draft is incomplete. Call stage_booking_draft first."
        }));
    };

    let Some(service) =
        RentalService::first_where(RentalService::slug.eq(&slug) & RentalService::active.eq(true)).await?
    else {
        return Ok(json!({ "ok": false, "error": "Selected service is no longer active." }));
    };

    let today = laravel::time::today();
    let days_until = (pdate - today).get_days();
    let window_closes = Some(days_until.clamp(1, 7));
    let score = compute_priority_score(1, window_closes, false, false, false, 0, None);

    let ulid = str::ulid();
    let ulid_str = ulid.to_string();
    let booking_code = format!("DH-{}", ulid_str[18..26].to_uppercase());

    let booking = create!(Booking {
        ulid,
        booking_code: &booking_code,
        farmer_id: fid,
        field_id: sess.field_id,
        service_id: service.id,
        requested_by_user_id: Some(agent.user_id),
        crop: sess.crop.as_deref(),
        preferred_date: pdate,
        status: "asked",
        source: "web_mic",
        wait_days: 1,
        window_closes_in_days: window_closes,
        priority_score: score.effective_score,
        quoted_rate_paise: service.rate_paise,
        notes: Some("Booked via Dharti Live Voice Agent (2x confirmed)"),
    })
    .await?;

    update!(sess {
        awaiting_confirm: false,
        confirm_count: 0,
        booking_id: Some(booking.id),
        service_slug: None::<String>,
        preferred_date: None::<Date>,
        crop: None::<String>,
    })
    .await?;

    dharti::record_audit(
        Some(agent.user_id),
        "voice_agent",
        "booking.created_via_live_voice",
        "booking",
        booking.id.to_string(),
        format!("Live voice agent booked {} ({})", booking.booking_code, service.name_en),
        None,
        None,
        Some(json!({ "booking_code": booking.booking_code, "confirmations": 2 })),
    )
    .await?;

    if let Ok(mut guard) = agent.booked_code.lock() {
        *guard = Some(booking.booking_code.clone());
    }
    agent.push_tool(
        "create_booking",
        format!("Booked {} ({})", booking.booking_code, service.name_en),
        true,
    );

    Ok(json!({
        "ok": true,
        "booking_code": booking.booking_code,
        "machine": service.name_en,
        "preferred_date": pdate.to_string(),
        "priority_score": booking.priority_score,
        "rate_rupees": service.rate_paise / 100,
    }))
}

/// Escalate to a human manager callback when the farmer asks for a person or has an issue.
#[ai::tool(sequential)]
async fn request_manager_callback(
    agent: &DhartiVoiceAgent,
    /// Brief reason for the callback.
    reason: String,
) -> laravel::Result<Value> {
    let farmer = match agent.farmer_id {
        Some(fid) => Farmer::find(fid).await?,
        None => None,
    };

    create!(IntakeItem {
        ulid: str::ulid(),
        channel: "missed_call",
        farmer_id: farmer.as_ref().map(|f| f.id),
        phone: farmer.as_ref().map(|f| f.phone.as_str()),
        sender_name: farmer.as_ref().map(|f| f.name.as_str()),
        summary: &format!("Live voice callback request: {}", reason.trim()),
        transcript: Some(&agent.latest_user_text),
        status: "open",
    })
    .await?;

    agent.push_tool("request_manager_callback", "Manager callback requested", true);

    Ok(json!({ "ok": true, "message": "Manager callback logged." }))
}

#[ai::agent(max_steps = 5, max_conversation_messages = 16)]
impl Agent for DhartiVoiceAgent {
    fn instructions(&self) -> String {
        let lang_hint = if self.preferred_lang == "hi" {
            "Hindi (or simple Hinglish)"
        } else {
            "English (or Hindi/Hinglish if the farmer speaks Hindi)"
        };

        format!(
            "You are Dharti Live Voice Assistant for Dharti Agri Rentals in Indore. Today is {today}.
Default language: {lang_hint}. Always reply in the same language the farmer speaks.

STRICT VOICE SPEED RULES:
- Keep EVERY reply ultra-short: 1 to 2 short spoken sentences, under 28 words total.
- Plain spoken words only. NEVER use markdown, bullet points, asterisks, emojis, or long lists.
- Never repeat full menus unless asked; name at most 3 items briefly.

TOOL USAGE:
- You have FULL read access to the farmer's account! Proactively call:
  * get_farmer_profile_and_fields (name, village, saved fields, total Khata due)
  * check_booking_status_and_queue (all bookings, status, priority score breakdown, assigned machine, operator name & phone, scheduled slot, and field job progress)
  * get_farmer_khata_bills (every Khata bill number, paid amount, balance due, adjustments, promised pay date)
  * list_services_and_rates (live 0% GST machine rates)
- Whenever the farmer asks about ANY order, booking status, assigned tractor/operator, queue points, fields, or bills, call the right tool(s) and answer clearly in 1–2 short spoken sentences.
- For booking: collect machine, field (use their saved field if they have one), date, and crop — ask only ONE missing thing at a time.
- Once all 4 are known, call stage_booking_draft.

MANDATORY DOUBLE CONFIRMATION ('confirm kare' TWICE):
1. After stage_booking_draft, read back machine, field, date, crop, and rate in one short sentence and ask the farmer to say 'confirm kare' (1st confirmation).
2. When the farmer says 'confirm kare' the 1st time, call record_booking_confirmation. It will return confirm_count 1/2. Then repeat the machine and date briefly and ask them to say 'confirm kare' ONE MORE TIME.
3. When the farmer says 'confirm kare' the 2nd time, call record_booking_confirmation (returns ready_to_book true), then IMMEDIATELY call create_booking and announce the booking code in 1 short sentence.
4. NEVER call create_booking before the 2nd confirmation. If the farmer says cancel or no, drop it politely.",
            today = self.today_iso,
            lang_hint = lang_hint,
        )
    }

    fn tools(&self) -> Tools<Self> {
        ai::tools![
            get_farmer_profile_and_fields,
            list_services_and_rates,
            check_booking_status_and_queue,
            get_farmer_khata_bills,
            stage_booking_draft,
            record_booking_confirmation,
            create_booking,
            request_manager_callback,
        ]
    }
}

pub fn looks_like_confirmation(text: &str) -> bool {
    let lower = text.to_lowercase();
    lower.contains("confirm")
        || lower.contains("कन्फर्म")
        || lower.contains("कनफर्म")
        || lower.contains("कंफर्म")
        || lower.contains("pakka")
        || lower.contains("पक्का")
        || lower.contains("book kar")
        || lower.contains("बुक कर")
        || lower == "haan"
        || lower == "ha"
        || lower == "हाँ"
        || lower == "जी हाँ"
        || lower == "yes"
}

pub fn clean_spoken_reply(raw: &str) -> String {
    let cleaned = raw
        .replace(['*', '#', '`'], "")
        .lines()
        .map(str::trim)
        .filter(|l| !l.is_empty())
        .collect::<Vec<_>>()
        .join(" ");

    // Keep voice output concise so TTS never stalls the farmer.
    let words: Vec<&str> = cleaned.split_whitespace().collect();
    if words.len() > 42 {
        format!("{}...", words[..42].join(" "))
    } else {
        cleaned
    }
}

/// Gemini Live API `functionDeclarations` schema for native audio tool calling.
pub fn live_function_declarations() -> Value {
    json!([
        {
            "name": "get_farmer_profile_and_fields",
            "description": "Look up the logged-in farmer's name, village, saved fields (with bigha/acres), and unpaid Khata dues.",
            "parameters": { "type": "OBJECT", "properties": {} }
        },
        {
            "name": "list_services_and_rates",
            "description": "List all active farm machines and their live 0% GST rental rates.",
            "parameters": { "type": "OBJECT", "properties": {} }
        },
        {
            "name": "check_booking_status_and_queue",
            "description": "Check all of the farmer's recent bookings, live status, fair-queue score breakdown, assigned machine, assigned operator name/phone, scheduled time slot, and field job progress.",
            "parameters": { "type": "OBJECT", "properties": {} }
        },
        {
            "name": "get_farmer_khata_bills",
            "description": "Get all of the farmer's Khata bills, bill numbers, paid amounts, adjustments, balance due, payment mode, and promised pay dates (0% GST).",
            "parameters": { "type": "OBJECT", "properties": {} }
        },
        {
            "name": "stage_booking_draft",
            "description": "Stage a booking draft once machine, date, and crop are known. Resets confirmation count to 0 so the farmer must say 'confirm kare' twice.",
            "parameters": {
                "type": "OBJECT",
                "properties": {
                    "service_slug": {
                        "type": "STRING",
                        "description": "Machine slug from list_services_and_rates, e.g. tractor_rotavator, seed_drill, combine_harvester, straw_reaper, sprayer, water_pump."
                    },
                    "field_id": {
                        "type": "INTEGER",
                        "description": "Optional saved field_id from get_farmer_profile_and_fields."
                    },
                    "preferred_date": {
                        "type": "STRING",
                        "description": "Preferred date in YYYY-MM-DD format."
                    },
                    "crop": {
                        "type": "STRING",
                        "description": "Crop name such as Soybean, Wheat, Gram, or Onion."
                    }
                },
                "required": ["service_slug", "preferred_date", "crop"]
            }
        },
        {
            "name": "record_booking_confirmation",
            "description": "Record ONE verbal 'confirm kare' confirmation from the farmer for the staged booking draft. Call ONCE after the farmer's 1st 'confirm kare', wait for them to say 'confirm kare' a 2nd time, then call again.",
            "parameters": {
                "type": "OBJECT",
                "properties": {
                    "farmer_phrase": {
                        "type": "STRING",
                        "description": "The farmer's exact confirmation words (e.g. 'confirm kare')."
                    }
                },
                "required": ["farmer_phrase"]
            }
        },
        {
            "name": "create_booking",
            "description": "Finalize and create the booking in the database. Strictly requires 2 prior calls to record_booking_confirmation (confirm_count == 2).",
            "parameters": { "type": "OBJECT", "properties": {} }
        },
        {
            "name": "request_manager_callback",
            "description": "Queue a human manager callback if the farmer asks to speak to a person.",
            "parameters": {
                "type": "OBJECT",
                "properties": {
                    "reason": {
                        "type": "STRING",
                        "description": "Brief reason for the callback."
                    }
                },
                "required": ["reason"]
            }
        }
    ])
}

/// Dispatch a Gemini Live `toolCall` directly through the same Rust tool functions and server-side 2x confirm guard.
pub async fn execute_live_tool(agent: &DhartiVoiceAgent, name: &str, args: &Value) -> laravel::Result<Value> {
    match name {
        "get_farmer_profile_and_fields" => get_farmer_profile_and_fields(agent).await,
        "list_services_and_rates" => list_services_and_rates(agent).await,
        "check_booking_status_and_queue" => check_booking_status_and_queue(agent).await,
        "get_farmer_khata_bills" => get_farmer_khata_bills(agent).await,
        "stage_booking_draft" => {
            let service_slug = args
                .get("service_slug")
                .and_then(Value::as_str)
                .unwrap_or_default()
                .to_string();
            let field_id = args.get("field_id").and_then(Value::as_u64);
            let preferred_date = args
                .get("preferred_date")
                .and_then(Value::as_str)
                .unwrap_or_default()
                .to_string();
            let crop = args
                .get("crop")
                .and_then(Value::as_str)
                .unwrap_or("Soybean")
                .to_string();
            stage_booking_draft(agent, service_slug, field_id, preferred_date, crop).await
        }
        "record_booking_confirmation" => {
            let phrase = args
                .get("farmer_phrase")
                .and_then(Value::as_str)
                .unwrap_or("confirm kare")
                .to_string();
            record_booking_confirmation(agent, phrase).await
        }
        "create_booking" => create_booking(agent).await,
        "request_manager_callback" => {
            let reason = args
                .get("reason")
                .and_then(Value::as_str)
                .unwrap_or("Farmer requested manager callback")
                .to_string();
            request_manager_callback(agent, reason).await
        }
        other => Ok(json!({ "ok": false, "error": format!("Unknown tool: {other}") })),
    }
}
