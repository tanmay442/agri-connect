use laravel::inertia::{self, Page, props};
use laravel::model::{create, update};
use laravel::prelude::*;
use laravel::str;
use serde_json::json;

use crate::actions::dharti;
use crate::models::{
    Assignment, Bill, Booking, Farmer, Field, FieldJob, FuelLog, Machine, RentalService, User, build_upi_uri,
    compute_priority_score, sq_m_to_acres,
};

#[laravel::input]
#[validate(authenticated)]
pub struct StartJobInput {
    pub assignment_id: u64,
    pub start_hour_meter: f64,
    pub start_photo_url: Option<String>,
    pub client_sync_id: Option<String>,
}

#[laravel::input]
#[validate(authenticated)]
pub struct LogFuelInput {
    pub machine_id: u64,
    pub field_job_id: Option<u64>,
    pub litres: f64,
    pub cost_paise: i64,
    pub hour_meter: Option<f64>,
}

#[laravel::input]
#[validate(authenticated)]
pub struct CompleteJobInput {
    pub end_hour_meter: f64,
    pub end_photo_url: Option<String>,
    pub end_photo_data: Option<String>,
    pub confirmed_acres: Option<f64>,
    pub farmer_confirmed_area: Option<bool>,
    pub operator_confirmed_area: Option<bool>,
    pub waiting_minutes: Option<i32>,
    pub waiting_reason: Option<String>,
    pub operator_notes: Option<String>,
}

pub async fn index(Authenticated(user): Authenticated<User>) -> laravel::Result<Page> {
    if !user.role.is_staff() {
        return Err(laravel::abort(403));
    }
    dharti::ensure_seed_data().await?;

    let assignments = Assignment::query()
        .filter(Assignment::deleted_at.is_null())
        .with((Assignment::booking, Assignment::machine, Assignment::operator))
        .order_by(Assignment::starts_at.desc())
        .limit(20)
        .get()
        .await?;

    let jobs = FieldJob::query()
        .filter(FieldJob::deleted_at.is_null())
        .with((
            FieldJob::assignment,
            FieldJob::booking,
            FieldJob::machine,
            FieldJob::operator,
            FieldJob::fuel_logs,
        ))
        .order_by(FieldJob::created_at.desc())
        .limit(25)
        .get()
        .await?;

    let machines = Machine::query()
        .filter(Machine::deleted_at.is_null())
        .order_by(Machine::code.asc())
        .get()
        .await?;

    let recent_fuel = FuelLog::query()
        .with(FuelLog::machine)
        .order_by(FuelLog::created_at.desc())
        .limit(15)
        .get()
        .await?;

    Ok(inertia::render(
        "Jobs/Index",
        props! {
            assignments,
            jobs,
            machines,
            recent_fuel,
        },
    ))
}

pub async fn start(
    Authenticated(user): Authenticated<User>,
    Valid(input): Valid<StartJobInput>,
) -> laravel::Result<Redirect> {
    if !user.role.is_staff() {
        return Err(laravel::abort(403));
    }
    if !input.start_hour_meter.is_finite() || input.start_hour_meter < 0.0 {
        return Err(laravel::abort(422));
    }

    // Offline idempotency: if this client_sync_id or assignment already has a job, return cleanly.
    if let Some(ref sync_id) = input.client_sync_id
        && FieldJob::first_where(FieldJob::client_sync_id.eq(sync_id))
            .await?
            .is_some()
    {
        return Ok(redirect!(index));
    }
    if FieldJob::first_where(FieldJob::assignment_id.eq(input.assignment_id) & FieldJob::deleted_at.is_null())
        .await?
        .is_some()
    {
        return Ok(redirect!(index));
    }

    let mut assignment = Assignment::find_or_fail(input.assignment_id).await?;
    let mut booking = Booking::find_or_fail(assignment.booking_id).await?;
    let estimated_acres = match booking.field_id {
        Some(fid) => Field::find(fid).await?.map(|f| sq_m_to_acres(f.area_sq_m)),
        None => None,
    };

    let job = create!(FieldJob {
        ulid: str::ulid(),
        assignment_id: assignment.id,
        booking_id: booking.id,
        machine_id: assignment.machine_id,
        operator_id: assignment.operator_id,
        status: "working",
        start_hour_meter: Some(input.start_hour_meter),
        start_photo_url: input.start_photo_url.as_deref(),
        estimated_acres,
        client_sync_id: input.client_sync_id.as_deref(),
        started_at: Some(laravel::now()),
    })
    .await?;

    update!(assignment { status: "in_progress" }).await?;
    update!(booking { status: "on_the_way" }).await?;

    dharti::record_audit(
        Some(user.id),
        "user",
        "job.started",
        "field_job",
        job.id.to_string(),
        format!(
            "Started field job for {} (start meter: {:.1}h)",
            booking.booking_code, input.start_hour_meter
        ),
        None,
        None,
        Some(json!({ "start_hour_meter": input.start_hour_meter })),
    )
    .await?;

    let _ = inertia::flash("toast", format!("Job started ({})", booking.booking_code));
    Ok(redirect!(index))
}

pub async fn log_fuel(
    Authenticated(user): Authenticated<User>,
    Valid(input): Valid<LogFuelInput>,
) -> laravel::Result<Redirect> {
    if !user.role.is_staff() {
        return Err(laravel::abort(403));
    }
    if !input.litres.is_finite() || input.litres <= 0.0 || input.cost_paise < 0 {
        return Err(laravel::abort(422));
    }

    let machine = Machine::find_or_fail(input.machine_id).await?;

    // Flag diesel fill anomalies (> 40L in one fill for tractors/small tools, or > 120L for harvesters).
    let max_normal_litres = if machine.category == "harvester" { 120.0 } else { 40.0 };
    let anomaly_flagged = input.litres > max_normal_litres;
    let anomaly_reason = anomaly_flagged.then(|| {
        format!(
            "Unusually high diesel fill: {:.1} L exceeds normal single-fill cap ({:.0} L) for {}",
            input.litres, max_normal_litres, machine.code
        )
    });

    let log = create!(FuelLog {
        ulid: str::ulid(),
        machine_id: machine.id,
        field_job_id: input.field_job_id,
        logged_by_user_id: Some(user.id),
        litres: input.litres,
        cost_paise: input.cost_paise.max(0),
        hour_meter: input.hour_meter,
        anomaly_flagged,
        anomaly_reason: anomaly_reason.as_deref(),
    })
    .await?;

    if anomaly_flagged {
        dharti::record_audit(
            Some(user.id),
            "user",
            "fuel.anomaly_flagged",
            "fuel_log",
            log.id.to_string(),
            format!("Diesel anomaly on {}: {:.1} L", machine.code, input.litres),
            anomaly_reason,
            None,
            Some(json!({ "litres": log.litres, "cost_paise": log.cost_paise })),
        )
        .await?;
    }

    let _ = inertia::flash(
        "toast",
        if anomaly_flagged {
            format!("Diesel logged ({:.1} L) — unusual consumption flagged!", input.litres)
        } else {
            format!("Diesel logged ({:.1} L)", input.litres)
        },
    );
    Ok(redirect!(index))
}

pub async fn complete(
    Authenticated(user): Authenticated<User>,
    mut field_job: FieldJob,
    Valid(input): Valid<CompleteJobInput>,
) -> laravel::Result<Redirect> {
    if !user.role.is_staff() {
        return Err(laravel::abort(403));
    }
    if !input.end_hour_meter.is_finite() || input.end_hour_meter < 0.0 {
        return Err(laravel::abort(422));
    }
    if input.confirmed_acres.is_some_and(|a| !a.is_finite() || a <= 0.0) {
        return Err(laravel::abort(422));
    }

    // Idempotent completion: never create a duplicate bill or double-charge farmer dues on retry.
    if field_job.status == "completed" {
        return Ok(redirect!(index));
    }

    let start_h = field_job.start_hour_meter.unwrap_or(input.end_hour_meter);
    let hours_worked = (input.end_hour_meter - start_h).max(0.5);

    let saved_photo_url = if let Some(ref data_url) = input.end_photo_data {
        save_job_photo(&field_job.ulid.to_string(), data_url)
    } else {
        input.end_photo_url.clone()
    };

    update!(field_job {
        status: "completed",
        end_hour_meter: Some(input.end_hour_meter),
        end_photo_url: saved_photo_url.as_deref(),
        confirmed_acres: input.confirmed_acres.or(field_job.estimated_acres),
        farmer_confirmed_area: input.farmer_confirmed_area.unwrap_or(false),
        operator_confirmed_area: input.operator_confirmed_area.unwrap_or(true),
        waiting_minutes: input.waiting_minutes.unwrap_or(0).max(0),
        waiting_reason: input.waiting_reason.as_deref(),
        operator_notes: input.operator_notes.as_deref(),
        completed_at: Some(laravel::now()),
    })
    .await?;

    // Mark assignment & booking done, and advance machine engine_hours.
    let mut assignment = Assignment::find_or_fail(field_job.assignment_id).await?;
    update!(assignment { status: "completed" }).await?;

    let mut booking = Booking::find_or_fail(field_job.booking_id).await?;
    update!(booking { status: "done" }).await?;

    let mut machine = Machine::find_or_fail(field_job.machine_id).await?;
    let next_hours = machine.engine_hours.max(input.end_hour_meter);
    update!(machine {
        engine_hours: next_hours
    })
    .await?;

    // Auto-create 0% GST draft bill for Khata / Cash / UPI billing.
    let service = RentalService::find_or_fail(booking.service_id).await?;
    let billed_quantity = match service.billing_unit.as_str() {
        "acre" => field_job.confirmed_acres.unwrap_or(1.0).max(0.25),
        "day" => 1.0,
        _ => hours_worked,
    };
    let subtotal_paise = (billed_quantity * booking.quoted_rate_paise as f64).round() as i64;
    let bill_number = format!("BILL-{}", &str::ulid().to_string()[18..26]);
    let upi_uri = build_upi_uri(subtotal_paise, &bill_number);

    let bill = create!(Bill {
        ulid: str::ulid(),
        bill_number: &bill_number,
        booking_id: booking.id,
        field_job_id: Some(field_job.id),
        farmer_id: booking.farmer_id,
        billed_quantity,
        billing_unit: &service.billing_unit,
        rate_paise: booking.quoted_rate_paise,
        subtotal_paise,
        gst_paise: 0i64,
        adjustments_paise: 0i64,
        total_paise: subtotal_paise,
        paid_paise: 0i64,
        status: "draft",
        payment_mode: "khata",
        upi_uri: Some(&upi_uri),
    })
    .await?;

    // Update farmer dues immediately so khata reflects the new balance.
    let farmer_opt = Farmer::find(booking.farmer_id).await?;
    if let Some(mut farmer) = farmer_opt.clone() {
        let new_dues = farmer.dues_paise + bill.total_paise;
        update!(farmer { dues_paise: new_dues }).await?;
    }

    let is_harvester = service.slug.contains("harvester") || machine.category == "harvester";
    if is_harvester {
        let farmer_user_id = farmer_opt.as_ref().and_then(|f| f.user_id);
        let _ = dharti::notify(
            farmer_user_id,
            Some("manager"),
            "job",
            format!("Harvest done ({}) — book Straw Reaper next", booking.booking_code),
            "Schedule a Straw Reaper (₹1,500/acre) to clear stubble safely and protect Kisan Samman Nidhi & MSP eligibility.",
            Some("/jobs"),
        )
        .await;
    }

    dharti::record_audit(
        Some(user.id),
        "user",
        "job.completed",
        "field_job",
        field_job.id.to_string(),
        format!(
            "Completed {} ({:.2} {}) -> created {} (0% GST)",
            booking.booking_code, billed_quantity, service.billing_unit, bill.bill_number
        ),
        None,
        None,
        Some(json!({ "bill_id": bill.id, "total_paise": bill.total_paise })),
    )
    .await?;

    let _ = inertia::flash(
        "toast",
        if is_harvester {
            format!(
                "Harvest completed — bill {} created. Tap 'Book Straw Reaper' for stubble follow-up!",
                bill.bill_number
            )
        } else {
            format!("Job completed — bill {} generated (0% GST)", bill.bill_number)
        },
    );
    Ok(redirect!(index))
}

/// 1-tap Straw Reaper follow-up booking after a Combine Harvester job completes (Scene 5).
pub async fn book_straw_reaper(
    Authenticated(user): Authenticated<User>,
    field_job: FieldJob,
) -> laravel::Result<Redirect> {
    if !user.role.is_staff() {
        return Err(laravel::abort(403));
    }

    let orig_booking = Booking::find_or_fail(field_job.booking_id).await?;
    let Some(straw_reaper) =
        RentalService::first_where(RentalService::slug.eq("straw_reaper") & RentalService::active.eq(true)).await?
    else {
        let _ = inertia::flash("toast", "Straw Reaper service is not active.");
        return Ok(redirect!(index));
    };

    let tomorrow = laravel::time::today()
        .tomorrow()
        .unwrap_or_else(|_| laravel::time::today());
    let follow_note = format!("Post-harvest Straw Reaper follow-up for {}", orig_booking.booking_code);

    // Idempotent check: don't create duplicate follow-up for the same harvest booking
    if Booking::first_where(
        Booking::farmer_id.eq(orig_booking.farmer_id)
            & Booking::service_id.eq(straw_reaper.id)
            & Booking::notes.eq(follow_note.as_str())
            & Booking::deleted_at.is_null(),
    )
    .await?
    .is_some()
    {
        let _ = inertia::flash("toast", "Straw Reaper follow-up is already scheduled.");
        return Ok(redirect!(index));
    }

    let score = compute_priority_score(1, Some(2), false, false, false, 0, None);
    let ulid = str::ulid();
    let code = format!("DH-{}", ulid.to_string()[18..26].to_uppercase());

    let follow_booking = create!(Booking {
        ulid,
        booking_code: &code,
        farmer_id: orig_booking.farmer_id,
        field_id: orig_booking.field_id,
        service_id: straw_reaper.id,
        requested_by_user_id: Some(user.id),
        crop: orig_booking.crop.as_deref().or(Some("Wheat")),
        preferred_date: tomorrow,
        status: "asked",
        source: "post_harvest",
        wait_days: 1,
        window_closes_in_days: Some(2),
        priority_score: score.effective_score,
        quoted_rate_paise: straw_reaper.rate_paise,
        notes: Some(&follow_note),
    })
    .await?;

    if let Some(farmer) = Farmer::find(orig_booking.farmer_id).await? {
        let _ = dharti::notify(
            farmer.user_id,
            None,
            "schedule",
            format!("Straw Reaper booked ({})", follow_booking.booking_code),
            format!(
                "Follow-up Straw Reaper scheduled for {} at ₹{}/acre (0% GST).",
                tomorrow,
                straw_reaper.rate_paise / 100
            ),
            Some("/bookings"),
        )
        .await;
    }

    dharti::record_audit(
        Some(user.id),
        "user",
        "booking.straw_reaper_followup",
        "booking",
        follow_booking.id.to_string(),
        format!(
            "Created Straw Reaper follow-up {} after harvest {}",
            follow_booking.booking_code, orig_booking.booking_code
        ),
        None,
        None,
        Some(json!({ "orig_booking_id": orig_booking.id })),
    )
    .await?;

    let _ = inertia::flash(
        "toast",
        format!("Straw Reaper follow-up booked ({}) for {}", follow_booking.booking_code, tomorrow),
    );
    Ok(redirect!(index))
}

fn save_job_photo(ulid: &str, data_url: &str) -> Option<String> {
    let trimmed = data_url.trim();
    let (header, b64) = trimmed.split_once(',')?;
    if !header.starts_with("data:image/") || !header.ends_with(";base64") {
        return None;
    }
    let ext = if header.contains("png") {
        "png"
    } else if header.contains("webp") {
        "webp"
    } else {
        "jpg"
    };
    let bytes = decode_base64(b64)?;
    if bytes.is_empty() || bytes.len() > 5 * 1024 * 1024 {
        return None;
    }
    let dir = std::path::Path::new("public/uploads/jobs");
    std::fs::create_dir_all(dir).ok()?;
    let filename = format!("{ulid}.{ext}");
    std::fs::write(dir.join(&filename), bytes).ok()?;
    Some(format!("/uploads/jobs/{filename}"))
}

fn decode_base64(input: &str) -> Option<Vec<u8>> {
    let mut out = Vec::with_capacity(input.len() * 3 / 4);
    let mut buf = 0u32;
    let mut bits = 0u8;
    for byte in input.bytes() {
        let val = match byte {
            b'A'..=b'Z' => byte - b'A',
            b'a'..=b'z' => byte - b'a' + 26,
            b'0'..=b'9' => byte - b'0' + 52,
            b'+' => 62,
            b'/' => 63,
            b'=' | b'\n' | b'\r' | b' ' => continue,
            _ => return None,
        };
        buf = (buf << 6) | (val as u32);
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            out.push(((buf >> bits) & 0xff) as u8);
        }
    }
    Some(out)
}
