use app::actions::dharti;
use app::models::{
    AuditLog, Booking, DEFAULT_BIGHA_SQ_FT, Farmer, Machine, Operator, User, Village, area_to_sq_m,
    compute_priority_score, sq_m_to_acres,
};
use laravel::testing::MakesHttpRequests;
use serde_json::json;

#[test]
fn land_unit_conversion_matches_indore_bigha_standard() {
    let sq_m = area_to_sq_m(12.0, "bigha", DEFAULT_BIGHA_SQ_FT);
    let acres = sq_m_to_acres(sq_m);
    assert!(
        (acres - 3.3058).abs() < 0.02,
        "12 bigha at 12,000 sq ft should be ~3.31 acres, got {acres}"
    );

    let hectare_acres = sq_m_to_acres(area_to_sq_m(1.0, "hectare", DEFAULT_BIGHA_SQ_FT));
    assert!((hectare_acres - 2.471).abs() < 0.01);
}

#[test]
fn fair_queue_scoring_enforces_manager_confirmation_for_crop_risk() {
    // 4 days waiting (+4) + window <=2d (+8) + pushed back once (+3) = 15 pts
    let unconfirmed = compute_priority_score(4, Some(2), false, true, false, 1, None);
    assert_eq!(unconfirmed.crop_risk_points, 0);
    assert_eq!(unconfirmed.effective_score, 15);

    // Once manager confirms crop-at-risk, +6 pts are added -> 21 pts
    let confirmed = compute_priority_score(4, Some(2), false, true, true, 1, None);
    assert_eq!(confirmed.crop_risk_points, 6);
    assert_eq!(confirmed.effective_score, 21);

    // Wait points cap at 10
    let capped = compute_priority_score(20, None, true, false, false, 0, None);
    assert_eq!(capped.wait_points, 10);
    assert_eq!(capped.rain_points, 4);
    assert_eq!(capped.effective_score, 14);
}

#[laravel::test]
async fn farmer_phone_otp_and_unlisted_village_flow() {
    let app = app::testing::create();
    app.scope(async || {
        dharti::ensure_seed_data().await.expect("seed data");
    })
    .await;

    app.get("/login").await.assert_ok();

    let send_res = app.post("/auth/otp/send").json(json!({ "phone": "9826012345" })).await;
    send_res.assert_ok();

    let verify_res = app
        .post("/auth/otp/verify")
        .json(json!({
            "phone": "9826012345",
            "otp": "123456",
            "name": "Babulal Patidar",
            "other_village_name": "Naya Kheda",
            "first_field_name": "Bada Khet",
            "first_field_area": 12.0,
            "first_field_unit": "bigha"
        }))
        .await;
    verify_res.assert_ok();

    let user = app
        .scope(async || {
            let village = Village::first_where(Village::name.eq("Naya Kheda"))
                .await
                .expect("query village")
                .expect("unlisted village should be created");
            assert!(!village.is_verified);

            let farmer = Farmer::first_where(Farmer::phone.eq("9826012345"))
                .await
                .expect("query farmer")
                .expect("farmer should be created");
            assert_eq!(farmer.village_id, Some(village.id));

            User::first_where(User::phone.eq("9826012345"))
                .await
                .expect("query user")
                .expect("farmer user should be created")
        })
        .await;

    app.get("/home").acting_as(&user).await.assert_ok();
}

#[laravel::test]
async fn scheduler_blocks_double_booking_and_owner_override_displaces_with_audit() {
    let app = app::testing::create();

    // Sign in as Owner via demo login (this also seeds Indore demo data)
    app.post("/auth/demo")
        .json(json!({ "role": "owner" }))
        .await
        .assert_redirect();

    let (owner, first_id, initial_first_score, initial_pushed_back, second_id, machine_id, operator_id) = app
        .scope(async || {
            dharti::ensure_seed_data().await.expect("seed data");
            let owner = User::first_where(User::email.eq("owner@dharti.local"))
                .await
                .expect("query owner")
                .expect("owner user should exist");
            let bookings = Booking::query()
                .filter(Booking::status.eq("asked") & Booking::deleted_at.is_null())
                .order_by(Booking::id.asc())
                .get()
                .await
                .expect("fetch bookings");
            assert!(bookings.len() >= 2, "seed should provide at least 2 waiting bookings");

            let machine = Machine::first_where(Machine::code.eq("TR-01"))
                .await
                .expect("query machine")
                .expect("TR-01 exists");
            let operator = Operator::query()
                .order_by(Operator::id.asc())
                .first()
                .await
                .expect("query operator")
                .expect("operator exists");

            (
                owner,
                bookings[0].id,
                bookings[0].priority_score,
                bookings[0].pushed_back_count,
                bookings[1].id,
                machine.id,
                operator.id,
            )
        })
        .await;

    // 1. Assign TR-01 to first booking from 08:00 to 11:00
    app.post("/schedule/assign")
        .acting_as(&owner)
        .json(json!({
            "booking_id": first_id,
            "machine_id": machine_id,
            "operator_id": operator_id,
            "starts_at": "2026-12-27T08:00:00Z",
            "ends_at": "2026-12-27T11:00:00Z",
            "travel_minutes": 20
        }))
        .await
        .assert_status(201);

    // 2. Attempting an overlapping slot on TR-01 MUST be blocked with 409 Conflict
    app.post("/schedule/assign")
        .acting_as(&owner)
        .json(json!({
            "booking_id": second_id,
            "machine_id": machine_id,
            "operator_id": operator_id,
            "starts_at": "2026-12-27T09:00:00Z",
            "ends_at": "2026-12-27T12:00:00Z",
            "travel_minutes": 20
        }))
        .await
        .assert_status(409);

    // 3. Owner override with a mandatory reason succeeds, displaces booking 1 (+3 pts), and writes an audit log
    app.post("/schedule/assign")
        .acting_as(&owner)
        .json(json!({
            "booking_id": second_id,
            "machine_id": machine_id,
            "operator_id": operator_id,
            "starts_at": "2026-12-27T09:00:00Z",
            "ends_at": "2026-12-27T12:00:00Z",
            "travel_minutes": 20,
            "owner_override": true,
            "override_reason": "Ripe crop storm emergency confirmed by owner"
        }))
        .await
        .assert_status(201);

    app.scope(async || {
        let displaced = Booking::find_or_fail(first_id).await.expect("reload booking 1");
        assert_eq!(displaced.status, "asked");
        assert_eq!(displaced.pushed_back_count, initial_pushed_back + 1);
        assert_eq!(displaced.priority_score, initial_first_score + 3);

        let audit = AuditLog::first_where(AuditLog::event.eq("schedule.assignment.overridden"))
            .await
            .expect("query audit")
            .expect("override audit log must exist");
        assert_eq!(
            audit.reason.as_deref(),
            Some("Ripe crop storm emergency confirmed by owner")
        );
    })
    .await;
}
