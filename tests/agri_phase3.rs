use app::actions::dharti;
use app::ai::agents::DhartiVoiceAgent;
use app::ai::speech::{RuleBasedSpeechProvider, SpeechProvider};
use app::models::{Farmer, FinancialEntry, IntakeItem, User};
use laravel::ai::{Agent, Reply};
use laravel::testing::prelude::*;
use serde_json::json;

#[tokio::test]
async fn speech_provider_extracts_hindi_slots_and_intents() {
    let provider = RuleBasedSpeechProvider;
    let slots = provider
        .extract_from_text("कल सोयाबीन के लिए ट्रैक्टर चाहिए", "2026-12-26")
        .await;
    assert_eq!(slots.intent, "book");
    assert_eq!(slots.service_slug.as_deref(), Some("tractor_rotavator"));
    assert_eq!(slots.crop.as_deref(), Some("Soybean"));
    assert_eq!(slots.date_iso.as_deref(), Some("2026-12-27"));

    let dues = provider
        .extract_from_text("मेरा बकाया खाता कितना है?", "2026-12-26")
        .await;
    assert_eq!(dues.intent, "check_dues");

    let turn = provider.extract_from_text("मेरा नंबर कब आएगा?", "2026-12-26").await;
    assert_eq!(turn.intent, "check_turn");

    let yes = provider.extract_from_text("हाँ", "2026-12-26").await;
    assert_eq!(yes.intent, "confirm_yes");
}

#[laravel::test]
async fn phase3_voice_telegram_missed_call_and_owner_finance_flow(app: Application) {

    app.post("/auth/demo")
        .json(json!({ "role": "owner" }))
        .await
        .assert_redirect();

    let (owner, farmer_id, farmer_phone) = app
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
            (o, f.id, f.phone)
        })
        .await;

    // 1. Live Voice Agent: tool call -> stage draft -> 1st confirm kare (blocked) -> 2nd confirm kare -> booked!
    let sid = {
        let fake1 = DhartiVoiceAgent::fake()
            .script([
                Reply::call(
                    "stage_booking_draft",
                    json!({
                        "service_slug": "tractor_rotavator",
                        "preferred_date": "2026-12-27",
                        "crop": "Soybean"
                    }),
                ),
                Reply::text("Tractor for Soybean tomorrow at Rs 1000/hr. Say confirm kare."),
            ])
            .prevent_stray_prompts();

        let turn1 = app
            .post("/voice/turn")
            .acting_as(&owner)
            .json(json!({
                "farmer_id": farmer_id,
                "lang": "en",
                "text": "I need a tractor tomorrow for soybean"
            }))
            .await;
        turn1.assert_ok();
        let j1 = turn1.json();
        let sid = j1["session"]["id"].as_u64().expect("session id");
        assert_eq!(j1["awaiting_confirm"], json!(true));
        assert_eq!(j1["confirm_count"], json!(0));
        assert!(j1["booked_code"].is_null(), "must NOT book before double confirm");
        fake1.assert_tool_called("stage_booking_draft");
        sid
    };

    // Turn 2: first "confirm kare" -> confirm_count becomes 1, early create_booking is blocked!
    {
        let fake2 = DhartiVoiceAgent::fake()
            .script([
                Reply::call(
                    "record_booking_confirmation",
                    json!({ "farmer_phrase": "confirm kare" }),
                ),
                Reply::call("create_booking", json!({})),
                Reply::text("Tractor for tomorrow. Say confirm kare one more time."),
            ])
            .prevent_stray_prompts();

        let turn2 = app
            .post("/voice/turn")
            .acting_as(&owner)
            .json(json!({
                "session_id": sid,
                "lang": "en",
                "text": "confirm kare"
            }))
            .await;
        turn2.assert_ok();
        let j2 = turn2.json();
        assert_eq!(j2["confirm_count"], json!(1));
        assert!(j2["booked_code"].is_null(), "must NOT book after only 1 confirmation");
        fake2.assert_tool_called("record_booking_confirmation");
        fake2.assert_tool_called("create_booking");
    }

    // Turn 3: second "confirm kare" -> confirm_count reaches 2, booking created!
    {
        let fake3 = DhartiVoiceAgent::fake()
            .script([
                Reply::call(
                    "record_booking_confirmation",
                    json!({ "farmer_phrase": "confirm kare" }),
                ),
                Reply::call("create_booking", json!({})),
                Reply::text("Booked! Your tractor is scheduled."),
            ])
            .prevent_stray_prompts();

        let turn3 = app
            .post("/voice/turn")
            .acting_as(&owner)
            .json(json!({
                "session_id": sid,
                "lang": "en",
                "text": "confirm kare"
            }))
            .await;
        turn3.assert_ok();
        let j3 = turn3.json();
        assert!(
            j3["booked_code"].as_str().is_some(),
            "must create booking after 2nd confirm kare"
        );
        fake3.assert_tool_called("record_booking_confirmation");
        fake3.assert_tool_called("create_booking");
    }

    // 2. Simulate Telegram Share-Contact + Missed Call
    app.post("/intake/telegram/contact")
        .acting_as(&owner)
        .json(json!({
            "chat_id": 99887766,
            "phone": farmer_phone
        }))
        .await
        .assert_redirect();

    app.post("/intake/missed-call")
        .acting_as(&owner)
        .json(json!({
            "phone": farmer_phone,
            "note": "Rang twice"
        }))
        .await
        .assert_redirect();

    // 3. Owner financial entry (idempotent) + CSV export
    for _ in 0..2 {
        app.post("/dashboard/entries")
            .acting_as(&owner)
            .json(json!({
                "entry_type": "subsidy_claim",
                "title": "SMAM 40% Harvester Subsidy CH-01",
                "amount_paise": 80_000_000,
                "subsidy_percent": 40,
                "claim_status": "pending",
                "entry_date": "2026-12-26"
            }))
            .await
            .assert_redirect();
    }

    let csv_res = app.get("/dashboard/export.csv?period=season").acting_as(&owner).await;
    csv_res.assert_ok();

    app.scope(async || {
        let linked = Farmer::find_or_fail(farmer_id).await.expect("reload farmer");
        assert_eq!(linked.telegram_chat_id, Some(99887766));

        let inbox_count = IntakeItem::query().count().await.expect("count inbox");
        assert!(inbox_count >= 2);

        let entries = FinancialEntry::query()
            .filter(FinancialEntry::title.eq("SMAM 40% Harvester Subsidy CH-01"))
            .get()
            .await
            .expect("query entries");
        assert_eq!(entries.len(), 1, "idempotent financial entry must only insert once");
    })
    .await;
}
