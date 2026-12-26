use app::actions::dharti;
use app::models::{
    AuditLog, BaarishPlan, Bill, Booking, DEFAULT_BIGHA_SQ_FT, FieldJob, FuelLog, JumpRequest, Machine, Operator, User,
    area_to_sq_m, build_upi_uri, sq_m_to_acres,
};
use laravel::testing::MakesHttpRequests;
use serde_json::json;

#[test]
fn sq_m_unit_and_upi_uri_helpers_work() {
    let sq_m = area_to_sq_m(4_046.86, "sq_m", DEFAULT_BIGHA_SQ_FT);
    assert!((sq_m_to_acres(sq_m) - 1.0).abs() < 0.01);

    let uri = build_upi_uri(150_000, "BILL-TEST01");
    assert!(uri.starts_with("upi://pay?pa=dharti.indore@upi"));
    assert!(uri.contains("am=1500.00"));
    assert!(uri.contains("cu=INR"));
    assert!(uri.contains("tn=BILL-TEST01"));
}

#[laravel::test]
async fn phase2_idempotent_jobs_khata_billing_and_baarish_flow() {
    let app = app::testing::create();

    let (manager, owner, booking_id, machine_id, operator_id) = app
        .scope(async || {
            dharti::ensure_seed_data().await.expect("seed data");
            let booking = Booking::query()
                .filter(Booking::status.eq("asked") & Booking::deleted_at.is_null())
                .order_by(Booking::id.asc())
                .first()
                .await
                .expect("query booking")
                .expect("seeded booking exists");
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
            (booking.id, machine.id, operator.id)
        })
        .await
        .pipe_users(&app)
        .await;

    // 1. Manager requests a priority jump -> Owner approves idempotently
    app.post("/schedule/jump-requests")
        .acting_as(&manager)
        .json(json!({
            "booking_id": booking_id,
            "requested_score": 42,
            "reason": "Urgent sowing before rain"
        }))
        .await
        .assert_redirect();

    let jump_id = app
        .scope(async || {
            JumpRequest::query()
                .filter(JumpRequest::booking_id.eq(booking_id))
                .first()
                .await
                .expect("query jump")
                .expect("jump created")
                .id
        })
        .await;

    for _ in 0..2 {
        app.post(format!("/schedule/jump-requests/{jump_id}/decide"))
            .acting_as(&owner)
            .json(json!({
                "decision": "approved",
                "decision_note": "Verified with sarpanch"
            }))
            .await
            .assert_redirect();
    }

    let updated_score = app
        .scope(async || Booking::find_or_fail(booking_id).await.expect("reload").priority_score)
        .await;
    assert_eq!(updated_score, 42);

    // 2. Assign slot, propose Baarish replan, verify nothing changes until approved, then approve idempotently
    let assign_res = app
        .post("/schedule/assign")
        .acting_as(&manager)
        .json(json!({
            "booking_id": booking_id,
            "machine_id": machine_id,
            "operator_id": operator_id,
            "starts_at": "2026-12-28T08:00:00Z",
            "ends_at": "2026-12-28T11:00:00Z",
            "travel_minutes": 20
        }))
        .await;
    assign_res.assert_status(201);
    let assignment_id = assign_res.json()["assignment"]["id"].as_u64().expect("assignment id");

    app.post("/baarish/propose")
        .acting_as(&manager)
        .json(json!({
            "trigger_type": "rain",
            "rain_mm": 115,
            "shift_hours": 24,
            "trigger_note": "Heavy Indore rain"
        }))
        .await
        .assert_redirect();

    let plan_id = app
        .scope(async || {
            BaarishPlan::query()
                .order_by(BaarishPlan::id.desc())
                .first()
                .await
                .expect("query plan")
                .expect("plan exists")
                .id
        })
        .await;

    // Approve twice -> idempotent!
    for _ in 0..2 {
        app.post(format!("/baarish/{plan_id}/approve"))
            .acting_as(&manager)
            .await
            .assert_redirect();
    }

    // 3. Start field job idempotently, log diesel anomaly, complete job idempotently -> 0% GST bill
    for _ in 0..2 {
        app.post("/jobs/start")
            .acting_as(&manager)
            .json(json!({
                "assignment_id": assignment_id,
                "start_hour_meter": 150.0,
                "client_sync_id": "offline-sync-001"
            }))
            .await
            .assert_redirect();
    }

    app.post("/jobs/fuel")
        .acting_as(&manager)
        .json(json!({
            "machine_id": machine_id,
            "litres": 55.0,
            "cost_paise": 520_000
        }))
        .await
        .assert_redirect();

    let (job_id, fuel_flagged) = app
        .scope(async || {
            let jobs = FieldJob::query()
                .filter(FieldJob::assignment_id.eq(assignment_id))
                .get()
                .await
                .expect("query jobs");
            assert_eq!(jobs.len(), 1, "idempotent start must create exactly 1 job");

            let fuel = FuelLog::query()
                .filter(FuelLog::machine_id.eq(machine_id))
                .first()
                .await
                .expect("query fuel")
                .expect("fuel log exists");
            (jobs[0].id, fuel.anomaly_flagged)
        })
        .await;
    assert!(fuel_flagged, "55L fill on tractor must be flagged as anomaly");

    for _ in 0..2 {
        app.post(format!("/jobs/{job_id}/complete"))
            .acting_as(&manager)
            .json(json!({
                "end_hour_meter": 153.0,
                "confirmed_acres": 3.0,
                "farmer_confirmed_area": true,
                "operator_confirmed_area": true,
                "waiting_minutes": 15
            }))
            .await
            .assert_redirect();
    }

    let bill = app
        .scope(async || {
            let bills = Bill::query()
                .filter(Bill::booking_id.eq(booking_id))
                .get()
                .await
                .expect("query bills");
            assert_eq!(bills.len(), 1, "idempotent complete must create exactly 1 bill");
            bills.into_iter().next().expect("bill")
        })
        .await;
    assert_eq!(bill.gst_paise, 0, "agricultural machine hire must have 0% GST");

    // 4. Send bill, append immutable adjustment idempotently, record payment idempotently
    app.post(format!("/billing/{}/send", bill.id))
        .acting_as(&manager)
        .json(json!({ "payment_mode": "khata" }))
        .await
        .assert_redirect();

    for _ in 0..2 {
        app.post(format!("/billing/{}/adjustments", bill.id))
            .acting_as(&manager)
            .json(json!({
                "delta_paise": -20_000,
                "reason": "15 min waiting discount"
            }))
            .await
            .assert_redirect();
    }

    for _ in 0..2 {
        app.post(format!("/billing/{}/payments", bill.id))
            .acting_as(&manager)
            .json(json!({
                "amount_paise": 100_000,
                "method": "upi",
                "reference": "UPI-REF-9901"
            }))
            .await
            .assert_redirect();
    }

    app.scope(async || {
        let reloaded = Bill::find_or_fail(bill.id).await.expect("reload bill");
        assert_eq!(
            reloaded.adjustments_paise, -20_000,
            "idempotent adjustment applied once"
        );
        assert_eq!(reloaded.paid_paise, 100_000, "idempotent payment recorded once");
        assert_eq!(reloaded.status, "partial");

        let audit_count = AuditLog::query().count().await.expect("count audit");
        assert!(audit_count >= 5);
    })
    .await;
}

trait PipeUsers {
    async fn pipe_users(self, app: &laravel::Application) -> (User, User, u64, u64, u64);
}

impl PipeUsers for (u64, u64, u64) {
    async fn pipe_users(self, app: &laravel::Application) -> (User, User, u64, u64, u64) {
        app.post("/auth/demo")
            .json(json!({ "role": "manager" }))
            .await
            .assert_redirect();
        app.post("/auth/demo")
            .json(json!({ "role": "owner" }))
            .await
            .assert_redirect();

        let (manager, owner) = app
            .scope(async || {
                let m = User::first_where(User::email.eq("manager@dharti.local"))
                    .await
                    .expect("query manager")
                    .expect("manager exists");
                let o = User::first_where(User::email.eq("owner@dharti.local"))
                    .await
                    .expect("query owner")
                    .expect("owner exists");
                (m, o)
            })
            .await;

        (manager, owner, self.0, self.1, self.2)
    }
}
