use laravel::auth::{Authenticate, RedirectIfAuthenticated};
use laravel::prelude::*;

use crate::http::handlers::{
    auth, baarish, billing, bookings, farmers, gps, help, home, jobs, maintenance, notifications, owner_dashboard,
    schedule, tools, voice,
};

pub fn routes(route: &mut Router) {
    route.get("/", async || Redirect::to("/home"));

    route.middleware(RedirectIfAuthenticated).group(|route| {
        route.get("/login", auth::show_login);
        route.post("/auth/otp/send", auth::send_otp);
        route.post("/auth/otp/verify", auth::verify_otp);
        route.post("/auth/demo", auth::demo_login);
        route.get("/auth/{provider}/redirect", auth::google_redirect);
        route.get("/auth/{provider}/callback", auth::google_callback);
    });

    route.middleware(Authenticate).group(|route| {
        route.post("/logout", auth::logout);
        route.get("/home", home::show);
        route.get("/help", help::show);
        route.post("/help/callback", help::request_callback);
        route.post("/notifications/read-all", notifications::mark_all_read);
        route.post("/notifications/{app_notification}/read", notifications::mark_read);

        // Visual booking & Sarpanch group booking
        route.redirect("/book", "/bookings");
        route.get("/bookings", bookings::index);
        route.post("/bookings", bookings::store);
        route.post("/bookings/group", bookings::store_group);
        route.post("/bookings/{booking}/override", bookings::override_booking);

        // Farmers, villages & fields
        route.get("/farmers", farmers::index);
        route.post("/farmers", farmers::store);
        route.post("/fields", farmers::store_field);
        route.patch("/villages/{village}", farmers::update_village);

        // Fair queue, overlap-blocking schedule & Manager jump requests
        route.get("/schedule", schedule::index);
        route.post("/schedule/assign", schedule::assign);
        route.post("/schedule/jump-requests", schedule::request_jump);
        route.post("/schedule/jump-requests/{jump_request}/decide", schedule::decide_jump);
        route.patch("/services/{rental_service}/rate", schedule::update_service_rate);

        // Phase 2: Operator field jobs & diesel logs
        route.get("/jobs", jobs::index);
        route.post("/jobs/start", jobs::start);
        route.post("/jobs/fuel", jobs::log_fuel);
        route.post("/jobs/{field_job}/complete", jobs::complete);
        route.post("/jobs/{field_job}/straw-reaper", jobs::book_straw_reaper);

        // Phase 2: Khata billing (0% GST, manual cash/UPI + QR, immutable adjustments, reminders)
        route.get("/billing", billing::index);
        route.post("/billing/{bill}/send", billing::send_bill);
        route.post("/billing/{bill}/payments", billing::record_payment);
        route.post("/billing/{bill}/adjustments", billing::add_adjustment);
        route.post("/billing/{bill}/remind", billing::send_reminder);

        // Phase 2: Baarish Mode (scheduler replan + AI explainer + human approval)
        route.get("/baarish", baarish::index);
        route.post("/baarish/propose", baarish::propose);
        route.post("/baarish/{baarish_plan}/approve", baarish::approve);
        route.post("/baarish/{baarish_plan}/reject", baarish::reject);

        // Phase 3: Gemini Live Native Audio Voice Agent & Unified Telegram/Missed-Call Inbox
        route.get("/voice", voice::index);
        route.post("/voice/live-token", voice::live_token);
        route.post("/voice/live-tool", voice::live_tool);
        route.post("/voice/turn", voice::turn);
        route.post("/voice/reset", voice::reset);
        route.post("/intake/missed-call", voice::simulate_missed_call);
        route.post("/intake/telegram/contact", voice::simulate_telegram_contact);
        route.post("/intake/telegram/message", voice::simulate_telegram_message);
        route.post("/intake/telegram/poll", voice::poll_telegram_once);
        route.post("/intake/{intake_item}/resolve", voice::resolve_intake);

        // Phase 3: Owner Financial Dashboard & CSV Export
        route.get("/dashboard", owner_dashboard::index);
        route.post("/dashboard/entries", owner_dashboard::store_entry);
        route.get("/dashboard/export.csv", owner_dashboard::export_csv);

        // Phase 4: GPS Walk-the-Field, Small Tools, Maintenance & 1-Tap Breakdown
        route.get("/gps", gps::index);
        route.post("/gps/save-field", gps::save_field);

        route.get("/tools", tools::index);
        route.post("/tools/checkout", tools::checkout);
        route.post("/tools/{tool_loan}/checkin", tools::checkin);

        route.get("/maintenance", maintenance::index);
        route.post("/maintenance/breakdown", maintenance::report_breakdown);
        route.post("/maintenance/{maintenance_ticket}/repair", maintenance::mark_repaired);
        route.post("/maintenance/parts", maintenance::store_part);
    });

    route.fallback(async || laravel::abort(404));
}
