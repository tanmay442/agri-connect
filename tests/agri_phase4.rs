use app::actions::dharti;
use app::models::{Farmer, Machine, MaintenanceTicket, ToolLoan, User, polygon_area_sq_m, sq_m_to_acres};
use laravel::testing::MakesHttpRequests;
use serde_json::json;

#[test]
fn gps_polygon_shoelace_estimator_matches_expected_acreage() {
    let square = [
        (22.8201, 75.8450),
        (22.8201, 75.8462),
        (22.8211, 75.8462),
        (22.8211, 75.8450),
    ];
    let sq_m = polygon_area_sq_m(&square);
    let acres = sq_m_to_acres(sq_m);
    assert!(
        acres > 3.0 && acres < 4.0,
        "Expected ~3.4 acres for sample Indore plot, got {acres}"
    );
}

#[laravel::test]
async fn phase4_tools_maintenance_and_gps_walk_flow() {
    let app = app::testing::create();

    app.post("/auth/demo")
        .json(json!({ "role": "owner" }))
        .await
        .assert_redirect();

    let (owner, farmer_id, tool_id, tractor_id) = app
        .scope(async || {
            dharti::ensure_seed_data().await.expect("seed data");
            let o = User::first_where(User::email.eq("owner@dharti.local"))
                .await
                .expect("query owner")
                .expect("owner exists");
            let f = Farmer::query()
                .filter(Farmer::deleted_at.is_null())
                .order_by(Farmer::id.asc())
                .first()
                .await
                .expect("query farmer")
                .expect("farmer exists");
            let tool = Machine::first_where(Machine::code.eq("ST-01"))
                .await
                .expect("query tool")
                .expect("ST-01 exists");
            let tractor = Machine::first_where(Machine::code.eq("TR-01"))
                .await
                .expect("query tractor")
                .expect("TR-01 exists");
            (o, f.id, tool.id, tractor.id)
        })
        .await;

    // 1. Small Tool checkout (idempotent) + checkin with 1 late day (₹300) + ₹200 damage -> ₹500 refund
    for _ in 0..2 {
        app.post("/tools/checkout")
            .acting_as(&owner)
            .json(json!({
                "machine_id": tool_id,
                "farmer_id": farmer_id,
                "due_date": "2026-12-27",
                "condition_out": "good"
            }))
            .await
            .assert_redirect();
    }

    let loan_id = app
        .scope(async || {
            let loans = ToolLoan::query()
                .filter(ToolLoan::machine_id.eq(tool_id))
                .get()
                .await
                .expect("query loans");
            assert_eq!(loans.len(), 1, "idempotent checkout must create 1 active loan");
            loans[0].id
        })
        .await;

    for _ in 0..2 {
        app.post(format!("/tools/{loan_id}/checkin"))
            .acting_as(&owner)
            .json(json!({
                "condition_in": "cracked nozzle",
                "late_days": 1,
                "damage_deduction_paise": 20_000
            }))
            .await
            .assert_redirect();
    }

    // 2. 1-Tap Breakdown -> idempotent Mark Repaired
    app.post("/maintenance/breakdown")
        .acting_as(&owner)
        .json(json!({
            "machine_id": tractor_id,
            "ticket_type": "breakdown",
            "issue": "Fan belt snapped"
        }))
        .await
        .assert_redirect();

    let ticket_id = app
        .scope(async || {
            let m = Machine::find_or_fail(tractor_id).await.expect("reload tractor");
            assert_eq!(m.status, "breakdown");
            MaintenanceTicket::query()
                .filter(MaintenanceTicket::machine_id.eq(tractor_id))
                .first()
                .await
                .expect("query ticket")
                .expect("ticket exists")
                .id
        })
        .await;

    for _ in 0..2 {
        app.post(format!("/maintenance/{ticket_id}/repair"))
            .acting_as(&owner)
            .json(json!({ "resolution_notes": "Replaced fan belt" }))
            .await
            .assert_redirect();
    }

    // 3. GPS Walk-the-Field save with confirmed acres
    app.post("/gps/save-field")
        .acting_as(&owner)
        .json(json!({
            "farmer_id": farmer_id,
            "name": "GPS Verified Plot",
            "crop": "Wheat",
            "confirmed_acres": 3.4,
            "points": [
                { "lat": 22.8201, "lng": 75.8450 },
                { "lat": 22.8201, "lng": 75.8462 },
                { "lat": 22.8211, "lng": 75.8462 },
                { "lat": 22.8211, "lng": 75.8450 }
            ]
        }))
        .await
        .assert_redirect();

    app.scope(async || {
        let loan = ToolLoan::find_or_fail(loan_id).await.expect("reload loan");
        assert_eq!(loan.status, "returned");
        assert_eq!(loan.late_fee_paise, 30_000);
        assert_eq!(loan.refund_paise, 50_000);

        let tractor = Machine::find_or_fail(tractor_id).await.expect("reload tractor");
        assert_eq!(tractor.status, "available");
    })
    .await;
}
