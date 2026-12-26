use std::sync::atomic::{AtomicBool, Ordering};

use laravel::db;

static SEEDED: AtomicBool = AtomicBool::new(false);
use laravel::model::{create, update};
use laravel::str;
use laravel::time::Timestamp;
use serde_json::{Value, json};

use crate::events::AuditRecorded;
use crate::models::{
    AppNotification, Assignment, Booking, DEFAULT_BIGHA_SQ_FT, Farmer, FarmerGroup, Field, FinancialEntry, FuelLog,
    Machine, Operator, RentalService, User, UserRole, Village, area_to_sq_m, compute_priority_score,
};

#[allow(clippy::too_many_arguments)]
pub async fn record_audit(
    actor_id: Option<u64>,
    actor_type: &str,
    event: &str,
    subject_type: &str,
    subject_id: impl Into<String>,
    summary: impl Into<String>,
    reason: Option<String>,
    old_value: Option<Value>,
    new_value: Option<Value>,
) -> laravel::Result<()> {
    AuditRecorded {
        actor_id,
        actor_type: actor_type.to_string(),
        event: event.to_string(),
        subject_type: subject_type.to_string(),
        subject_id: subject_id.into(),
        summary: summary.into(),
        reason,
        old_value,
        new_value,
    }
    .dispatch()
    .await?;

    Ok(())
}

/// Seeds Dharti Agri Rentals Indore demo data idempotently if empty.
/// Uses bulk INSERT statements so seeding finishes in < 1s even against remote Neon Postgres.
pub async fn ensure_seed_data() -> laravel::Result<()> {
    let is_testing = std::env::var("APP_ENV").as_deref() == Ok("testing");
    if !is_testing && SEEDED.load(Ordering::Relaxed) {
        return Ok(());
    }
    let service_count = RentalService::query().count().await?;
    if service_count > 0 {
        if !is_testing {
            SEEDED.store(true, Ordering::Relaxed);
        }
        return Ok(());
    }

    db::query!(
        "INSERT INTO rental_services (slug, name_en, name_hi, billing_unit, rate_paise, deposit_paise, requires_operator, machine_category, active, created_at, updated_at) VALUES \
         ('tractor_rotavator', 'Tractor + Rotavator', 'ट्रैक्टर + रोटावेटर', 'hour', 100000, 0, true, 'tractor', true, NOW(), NOW()), \
         ('seed_drill', 'Seed Drill', 'सीड ड्रिल', 'acre', 90000, 0, true, 'seed_drill', true, NOW(), NOW()), \
         ('combine_harvester', 'Combine Harvester', 'कंबाइन हार्वेस्टर', 'acre', 200000, 0, true, 'harvester', true, NOW(), NOW()), \
         ('straw_reaper', 'Straw Reaper', 'स्ट्रॉ रीपर', 'acre', 150000, 0, true, 'straw_reaper', true, NOW(), NOW()), \
         ('sprayer', 'Sprayer', 'स्प्रेयर', 'day', 30000, 100000, false, 'small_tool', true, NOW(), NOW()), \
         ('water_pump', 'Water Pump', 'वाटर पंप', 'day', 30000, 100000, false, 'small_tool', true, NOW(), NOW()) \
         ON CONFLICT (slug) DO NOTHING"
    )
    .statement()
    .await?;

    let created_services = RentalService::query().order_by(RentalService::id.asc()).get().await?;

    db::query!(
        "INSERT INTO villages (ulid, name, name_hi, tehsil, distance_km, travel_minutes, bigha_sq_ft, is_verified, created_at, updated_at) VALUES \
         ('01JF0000000000000000000001', 'Sanwer', 'सांवेर', 'Sanwer', 14, 25, 12000, true, NOW(), NOW()), \
         ('01JF0000000000000000000002', 'Depalpur', 'देपालपुर', 'Depalpur', 22, 35, 12000, true, NOW(), NOW()), \
         ('01JF0000000000000000000003', 'Hatod', 'हातोद', 'Hatod', 16, 25, 12000, true, NOW(), NOW()), \
         ('01JF0000000000000000000004', 'Mhow', 'महू', 'Mhow', 20, 30, 12000, true, NOW(), NOW()), \
         ('01JF0000000000000000000005', 'Rau', 'राऊ', 'Indore', 11, 20, 12000, true, NOW(), NOW()), \
         ('01JF0000000000000000000006', 'Kampel', 'कंपेल', 'Indore', 18, 30, 12000, true, NOW(), NOW()), \
         ('01JF0000000000000000000007', 'Betma', 'बेटमा', 'Depalpur', 24, 40, 12000, true, NOW(), NOW()), \
         ('01JF0000000000000000000008', 'Manglia', 'मांगलिया', 'Sanwer', 12, 20, 12000, true, NOW(), NOW()) \
         ON CONFLICT (ulid) DO NOTHING"
    )
    .statement()
    .await?;
    let villages = Village::query().order_by(Village::id.asc()).get().await?;

    // 8 tractors, 5 seed drills, 2 combine harvesters, 2 straw reapers, 4 small tools
    db::query!(
        "INSERT INTO machines (ulid, code, name, category, status, engine_hours, service_due_hours, hourly_cost_paise, created_at, updated_at) VALUES \
         ('01JF0000000000000000000101', 'TR-01', 'Mahindra Arjun 605 #1', 'tractor', 'available', 138, 250, 38000, NOW(), NOW()), \
         ('01JF0000000000000000000102', 'TR-02', 'Mahindra Arjun 605 #2', 'tractor', 'available', 156, 250, 38000, NOW(), NOW()), \
         ('01JF0000000000000000000103', 'TR-03', 'Mahindra Arjun 605 #3', 'tractor', 'available', 174, 250, 38000, NOW(), NOW()), \
         ('01JF0000000000000000000104', 'TR-04', 'Mahindra Arjun 605 #4', 'tractor', 'available', 192, 250, 38000, NOW(), NOW()), \
         ('01JF0000000000000000000105', 'TR-05', 'Mahindra Arjun 605 #5', 'tractor', 'available', 210, 250, 38000, NOW(), NOW()), \
         ('01JF0000000000000000000106', 'TR-06', 'Mahindra Arjun 605 #6', 'tractor', 'available', 228, 250, 38000, NOW(), NOW()), \
         ('01JF0000000000000000000107', 'TR-07', 'Mahindra Arjun 605 #7', 'tractor', 'available', 246, 250, 38000, NOW(), NOW()), \
         ('01JF0000000000000000000108', 'TR-08', 'Mahindra Arjun 605 #8', 'tractor', 'available', 264, 250, 38000, NOW(), NOW()), \
         ('01JF0000000000000000000109', 'SD-01', '9-Tyne Seed Drill #1', 'seed_drill', 'available', 50, 200, 15000, NOW(), NOW()), \
         ('01JF0000000000000000000110', 'SD-02', '9-Tyne Seed Drill #2', 'seed_drill', 'available', 60, 200, 15000, NOW(), NOW()), \
         ('01JF0000000000000000000111', 'SD-03', '9-Tyne Seed Drill #3', 'seed_drill', 'available', 70, 200, 15000, NOW(), NOW()), \
         ('01JF0000000000000000000112', 'SD-04', '9-Tyne Seed Drill #4', 'seed_drill', 'available', 80, 200, 15000, NOW(), NOW()), \
         ('01JF0000000000000000000113', 'SD-05', '9-Tyne Seed Drill #5', 'seed_drill', 'available', 90, 200, 15000, NOW(), NOW()), \
         ('01JF0000000000000000000114', 'CH-01', 'Kartar 4000 Combine Harvester #1', 'harvester', 'available', 210, 250, 75000, NOW(), NOW()), \
         ('01JF0000000000000000000115', 'CH-02', 'Kartar 4000 Combine Harvester #2', 'harvester', 'available', 240, 250, 75000, NOW(), NOW()), \
         ('01JF0000000000000000000116', 'SR-01', 'Vishwakarma Straw Reaper #1', 'straw_reaper', 'available', 80, 200, 25000, NOW(), NOW()), \
         ('01JF0000000000000000000117', 'SR-02', 'Vishwakarma Straw Reaper #2', 'straw_reaper', 'available', 95, 200, 25000, NOW(), NOW()), \
         ('01JF0000000000000000000118', 'ST-01', 'Power Sprayer #1', 'small_tool', 'available', 20, 150, 5000, NOW(), NOW()), \
         ('01JF0000000000000000000119', 'ST-02', 'Power Sprayer #2', 'small_tool', 'available', 20, 150, 5000, NOW(), NOW()), \
         ('01JF0000000000000000000120', 'ST-03', 'Diesel Water Pump #1', 'small_tool', 'available', 20, 150, 5000, NOW(), NOW()), \
         ('01JF0000000000000000000121', 'ST-04', 'Diesel Water Pump #2', 'small_tool', 'available', 20, 150, 5000, NOW(), NOW()) \
         ON CONFLICT (code) DO NOTHING"
    )
    .statement()
    .await?;

    // 10 operators
    db::query!(
        "INSERT INTO operators (ulid, name, phone, skills, active, created_at, updated_at) VALUES \
         ('01JF0000000000000000000201', 'Ramesh Yadav', '9826011001', '[\"tractor\",\"seed_drill\"]'::jsonb, true, NOW(), NOW()), \
         ('01JF0000000000000000000202', 'Suresh Patidar', '9826011002', '[\"tractor\",\"harvester\"]'::jsonb, true, NOW(), NOW()), \
         ('01JF0000000000000000000203', 'Mahesh Verma', '9826011003', '[\"tractor\",\"straw_reaper\"]'::jsonb, true, NOW(), NOW()), \
         ('01JF0000000000000000000204', 'Dinesh Solanki', '9826011004', '[\"tractor\",\"seed_drill\"]'::jsonb, true, NOW(), NOW()), \
         ('01JF0000000000000000000205', 'Kamlesh Chouhan', '9826011005', '[\"tractor\",\"harvester\"]'::jsonb, true, NOW(), NOW()), \
         ('01JF0000000000000000000206', 'Rajesh Parmar', '9826011006', '[\"tractor\",\"straw_reaper\"]'::jsonb, true, NOW(), NOW()), \
         ('01JF0000000000000000000207', 'Mukesh Malviya', '9826011007', '[\"tractor\",\"seed_drill\"]'::jsonb, true, NOW(), NOW()), \
         ('01JF0000000000000000000208', 'Santosh Thakur', '9826011008', '[\"tractor\"]'::jsonb, true, NOW(), NOW()), \
         ('01JF0000000000000000000209', 'Vikram Rathore', '9826011009', '[\"tractor\",\"seed_drill\"]'::jsonb, true, NOW(), NOW()), \
         ('01JF0000000000000000000210', 'Gopal Choudhary', '9826011010', '[\"tractor\"]'::jsonb, true, NOW(), NOW()) \
         ON CONFLICT (ulid) DO NOTHING"
    )
    .statement()
    .await?;

    // Sample farmer group & farmers
    let group = create!(FarmerGroup {
        ulid: str::ulid(),
        name: "Sanwer Kisan Samuh",
        village_id: Some(villages[0].id),
        discount_percent: 10,
    })
    .await?;

    let sample_farmers = [
        (
            "Ramprasad Patidar",
            "9826090001",
            villages[0].id,
            Some(group.id),
            true,
            240_000i64,
            "Pachhim Khet",
            "Soybean",
            12.0,
            "bigha",
            22.9734,
            75.8266,
        ),
        (
            "Savita Devi",
            "9826090002",
            villages[1].id,
            None,
            false,
            180_000,
            "Nadi Wala Khet",
            "Wheat",
            4.5,
            "acre",
            22.8511,
            75.5419,
        ),
        (
            "Harishankar Choudhary",
            "9826090003",
            villages[2].id,
            Some(group.id),
            true,
            0,
            "Bada Khet",
            "Soybean",
            8.0,
            "bigha",
            22.7962,
            75.7364,
        ),
        (
            "Babulal Verma",
            "9826090004",
            villages[3].id,
            None,
            false,
            350_000,
            "Road Side Plot",
            "Wheat",
            3.0,
            "acre",
            22.5524,
            75.7565,
        ),
    ];

    let today = laravel::now().date();
    for (idx, (fname, phone, vid, gid, gapp, dues, field_name, crop, area_val, area_unit, lat, lng)) in
        sample_farmers.into_iter().enumerate()
    {
        let farmer = create!(Farmer {
            ulid: str::ulid(),
            name: fname,
            phone,
            village_id: Some(vid),
            group_id: gid,
            group_approved: gapp,
            dues_paise: dues,
        })
        .await?;

        let sq_m = area_to_sq_m(area_val, area_unit, DEFAULT_BIGHA_SQ_FT);
        let field = create!(Field {
            ulid: str::ulid(),
            farmer_id: farmer.id,
            name: field_name,
            crop: Some(crop),
            area_sq_m: sq_m,
            original_area_value: area_val,
            original_area_unit: area_unit,
            bigha_sq_ft_used: DEFAULT_BIGHA_SQ_FT,
            lat: Some(lat),
            lng: Some(lng),
            pin_source: Some("device_gps"),
        })
        .await?;

        let svc = &created_services[idx % 4];
        let wait_days = (idx as i32) + 2;
        let window_closes = if idx == 0 {
            Some(2)
        } else if idx == 1 {
            Some(4)
        } else {
            None
        };
        let after_rain = idx == 0;
        let crop_risk = idx == 1;
        let pushed = if idx == 0 { 1 } else { 0 };
        let breakdown =
            compute_priority_score(wait_days, window_closes, after_rain, crop_risk, crop_risk, pushed, None);

        create!(Booking {
            ulid: str::ulid(),
            booking_code: format!("DH-{:04}", 1001 + idx),
            farmer_id: farmer.id,
            field_id: Some(field.id),
            service_id: svc.id,
            crop: Some(crop),
            preferred_date: today,
            status: "asked",
            source: if idx == 0 { "voice" } else { "app" },
            wait_days,
            window_closes_in_days: window_closes,
            after_rain,
            crop_at_risk: crop_risk,
            crop_at_risk_confirmed: crop_risk,
            pushed_back_count: pushed,
            priority_score: breakdown.effective_score,
            quoted_rate_paise: if gapp {
                svc.rate_paise * 90 / 100
            } else {
                svc.rate_paise
            },
            group_discount_applied: gapp,
        })
        .await?;
    }

    Ok(())
}

/// Seeds a few machine-linked Indore costs (diesel fills, a tractor EMI, a SMAM subsidy claim) so the
/// owner's per-machine chart isn't empty on a fresh install. Only runs while both ledgers are empty.
pub async fn ensure_finance_seed(recorded_by_user_id: u64) -> laravel::Result<()> {
    if FuelLog::query().count().await? > 0 || FinancialEntry::query().count().await? > 0 {
        return Ok(());
    }

    let machine_id = async |code: &str| -> laravel::Result<Option<u64>> {
        Ok(
            Machine::first_where(Machine::code.eq(code) & Machine::deleted_at.is_null())
                .await?
                .map(|m| m.id),
        )
    };

    // Diesel at ₹90/L in Indore.
    for (code, litres, hour_meter) in [("TR-01", 42.0, 138.0), ("SR-01", 28.0, 80.0), ("CH-01", 60.0, 210.0)] {
        if let Some(machine_id) = machine_id(code).await? {
            create!(FuelLog {
                ulid: str::ulid(),
                machine_id,
                logged_by_user_id: Some(recorded_by_user_id),
                litres,
                cost_paise: (litres * 9_000.0) as i64,
                hour_meter: Some(hour_meter),
            })
            .await?;
        }
    }

    let today = laravel::now().date();
    let entries = [
        (
            "TR-02",
            "tractor_emi",
            "Monthly EMI — Mahindra Arjun 605 (TR-02)",
            1_850_000i64,
            None,
            "recorded",
        ),
        (
            "CH-01",
            "subsidy_claim",
            "SMAM 40% subsidy claim — Kartar 4000 Combine (CH-01)",
            80_000_000,
            Some(40),
            "pending",
        ),
    ];
    for (code, entry_type, title, amount_paise, subsidy_percent, claim_status) in entries {
        if let Some(machine_id) = machine_id(code).await? {
            create!(FinancialEntry {
                ulid: str::ulid(),
                entry_type,
                machine_id: Some(machine_id),
                title,
                amount_paise,
                subsidy_percent,
                claim_status,
                entry_date: today,
                recorded_by_user_id,
            })
            .await?;
        }
    }

    Ok(())
}

/// Atomically assigns a machine + optional operator to a booking inside a transaction.
/// Refuses overlapping machine or operator slots unless `allow_owner_override` is true with a reason,
/// in which case displaced bookings are moved back to `asked` with +3 pushed_back priority points.
#[allow(clippy::too_many_arguments)]
pub async fn assign_booking_atomically(
    actor: &User,
    booking_id: u64,
    machine_id: u64,
    operator_id: Option<u64>,
    starts_at: Timestamp,
    ends_at: Timestamp,
    travel_minutes: i32,
    allow_owner_override: bool,
    override_reason: Option<String>,
) -> laravel::Result<Result<Assignment, String>> {
    if ends_at <= starts_at {
        return Ok(Err("End time must be after start time.".into()));
    }

    let mid = machine_id as i64;
    let oid = operator_id.map(|id| id as i64);
    let safe_travel_minutes = travel_minutes.max(0);

    let result: laravel::Result<Result<Assignment, String>> = db::transaction(async |_| {
        // Row-lock the target machine (and optional operator) so two concurrent bookings can never claim the same slot...
        let _locked = db::query!("SELECT id FROM machines WHERE id = {mid} FOR UPDATE")
            .select_one()
            .await?;

        if let Some(op_i64) = oid {
            let _locked_op = db::query!("SELECT id FROM operators WHERE id = {op_i64} FOR UPDATE")
                .select_one()
                .await?;
        }

        if let Some(op_id) = operator_id
            && let Some(op) = Operator::find(op_id).await?
            && let Some(leave_until) = op.on_leave_until
            && starts_at.to_string().get(..10) <= Some(leave_until.to_string().as_str())
        {
            return Ok(Err(format!("Operator {} is on leave until {}.", op.name, leave_until)));
        }

        // Check overlapping machine assignments
        let conflicting_machine: Vec<i64> = db::query!(
            "SELECT id FROM assignments \
             WHERE machine_id = {mid} \
               AND deleted_at IS NULL \
               AND status IN ('scheduled', 'in_progress') \
               AND starts_at < {ends_at} \
               AND ends_at > {starts_at}"
        )
        .select_as::<i64>()
        .await?;

        if !conflicting_machine.is_empty() {
            if !allow_owner_override || !actor.role.can_override_queue() {
                return Ok(Err(
                    "Double-booking blocked: this machine is already assigned during the selected time window.".into(),
                ));
            }

            let Some(reason_text) = override_reason.as_deref().map(str::trim).filter(|s| !s.is_empty()) else {
                return Ok(Err("Owner override requires a logged reason.".into()));
            };

            // Displace conflicting assignments and award +3 priority points to displaced bookings
            for conflict_id in conflicting_machine {
                if let Some(mut old_assignment) = Assignment::find(conflict_id as u64).await? {
                    update!(old_assignment {
                        status: "displaced",
                        override_reason: Some(reason_text),
                    })
                    .await?;

                    if let Some(mut displaced_booking) = Booking::find(old_assignment.booking_id).await? {
                        let next_pushed = displaced_booking.pushed_back_count + 1;
                        let score = compute_priority_score(
                            displaced_booking.wait_days,
                            displaced_booking.window_closes_in_days,
                            displaced_booking.after_rain,
                            displaced_booking.crop_at_risk,
                            displaced_booking.crop_at_risk_confirmed,
                            next_pushed,
                            displaced_booking.manual_score_override,
                        );
                        update!(displaced_booking {
                            status: "asked",
                            pushed_back_count: next_pushed,
                            priority_score: score.effective_score,
                        })
                        .await?;
                    }
                }
            }
        }

        // Check overlapping operator assignments
        if let Some(op_i64) = oid {
            let conflicting_op: Vec<i64> = db::query!(
                "SELECT id FROM assignments \
                 WHERE operator_id = {op_i64} \
                   AND deleted_at IS NULL \
                   AND status IN ('scheduled', 'in_progress') \
                   AND starts_at < {ends_at} \
                   AND ends_at > {starts_at}"
            )
            .select_as::<i64>()
            .await?;

            if !conflicting_op.is_empty() {
                return Ok(Err(
                    "Operator conflict: selected operator is already assigned to another job in this window.".into(),
                ));
            }
        }

        let assignment = create!(Assignment {
            ulid: str::ulid(),
            booking_id,
            machine_id,
            operator_id,
            starts_at,
            ends_at,
            travel_minutes: safe_travel_minutes,
            status: "scheduled",
            override_reason: override_reason.as_deref(),
            assigned_by: Some(actor.id),
        })
        .await?;

        if let Some(mut booking) = Booking::find(booking_id).await? {
            update!(booking { status: "confirmed" }).await?;
        }

        Ok(Ok(assignment))
    })
    .await;

    let outcome = match result {
        Ok(inner) => inner,
        Err(err) => {
            if let Some(conflict_msg) = pg_exclusion_conflict_message(&err) {
                return Ok(Err(conflict_msg.to_string()));
            }
            return Err(err);
        }
    };
    if let Ok(ref assignment) = outcome {
        let _ = record_audit(
            Some(actor.id),
            "user",
            if allow_owner_override {
                "schedule.assignment.overridden"
            } else {
                "schedule.assignment.created"
            },
            "assignment",
            assignment.id.to_string(),
            format!(
                "Assigned machine #{} to booking #{}",
                assignment.machine_id, assignment.booking_id
            ),
            override_reason,
            None,
            Some(json!({
                "machine_id": assignment.machine_id,
                "operator_id": assignment.operator_id,
                "starts_at": assignment.starts_at.to_string(),
                "ends_at": assignment.ends_at.to_string(),
            })),
        )
        .await;
    }

    Ok(outcome)
}

/// Detects PostgreSQL exclusion-constraint violations (SQLSTATE `23P01`) from `EXCLUDE USING gist`
/// on `assignments` so concurrent double-bookings return a friendly `409 Conflict` instead of 500.
fn pg_exclusion_conflict_message(err: &laravel::Error) -> Option<&'static str> {
    let debug_text = format!("{err:?}");
    let display_text = err.to_string();
    let is_exclusion = debug_text.contains("23P01")
        || display_text.contains("23P01")
        || debug_text.contains("assignments_no_machine_overlap")
        || debug_text.contains("assignments_no_operator_overlap")
        || display_text.contains("assignments_no_machine_overlap")
        || display_text.contains("assignments_no_operator_overlap")
        || display_text.contains("conflicting key value violates exclusion constraint");

    if !is_exclusion {
        return None;
    }

    if debug_text.contains("assignments_no_operator_overlap")
        || display_text.contains("assignments_no_operator_overlap")
    {
        Some("Operator conflict: selected operator is already assigned to another job in this window.")
    } else {
        Some("Double-booking blocked: this machine is already assigned during the selected time window.")
    }
}

/// Resolves the single village assigned to a Sarpanch (a Sarpanch can represent only one village).
pub async fn sarpanch_village_id(user: &User) -> laravel::Result<Option<u64>> {
    if user.role != UserRole::Sarpanch {
        return Ok(None);
    }

    if let Some(group) = FarmerGroup::first_where(
        FarmerGroup::leader_user_id.eq(Some(user.id)) & FarmerGroup::deleted_at.is_null(),
    )
    .await?
        && let Some(vid) = group.village_id
    {
        return Ok(Some(vid));
    }

    if let Some(farmer) = Farmer::first_where(Farmer::user_id.eq(user.id) & Farmer::deleted_at.is_null()).await?
        && let Some(vid) = farmer.village_id
    {
        return Ok(Some(vid));
    }

    let fallback = Village::query()
        .filter(Village::is_verified.eq(true) & Village::deleted_at.is_null())
        .order_by(Village::id.asc())
        .first()
        .await?;
    Ok(fallback.map(|v| v.id))
}

/// Persists an in-app notification targeted to a specific user and/or role.
pub async fn notify(
    user_id: Option<u64>,
    role_target: Option<&str>,
    category: &str,
    title: impl Into<String>,
    body: impl Into<String>,
    action_url: Option<&str>,
) -> laravel::Result<()> {
    let title_s = title.into();
    let body_s = body.into();
    let _ = create!(AppNotification {
        ulid: str::ulid(),
        user_id,
        role_target,
        title: &title_s,
        body: &body_s,
        category,
        action_url,
    })
    .await?;
    Ok(())
}
