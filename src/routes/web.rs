use laravel::auth::{Authenticate, RedirectIfAuthenticated};
use laravel::prelude::*;

use crate::http::handlers::{auth, baarish, billing, bookings, farmers, home, jobs, schedule};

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

        // Visual booking & Sarpanch group booking
        route.get("/book", bookings::index);
        route.get("/bookings", bookings::index);
        route.post("/bookings", bookings::store);
        route.post("/bookings/group", bookings::store_group);
        route.post("/bookings/{booking}/override", bookings::override_booking);
        route.patch("/bookings/{booking}/override", bookings::override_booking);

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
        route.patch("/services/{rental_service}", schedule::update_service_rate);
        route.patch("/services/{rental_service}/rate", schedule::update_service_rate);

        // Phase 2: Operator field jobs & diesel logs
        route.get("/jobs", jobs::index);
        route.post("/jobs/start", jobs::start);
        route.post("/jobs/fuel", jobs::log_fuel);
        route.post("/jobs/{field_job}/complete", jobs::complete);

        // Phase 2: Khata billing (0% GST, manual cash/UPI + QR, immutable adjustments)
        route.get("/billing", billing::index);
        route.post("/billing/{bill}/send", billing::send_bill);
        route.post("/billing/{bill}/payments", billing::record_payment);
        route.post("/billing/{bill}/adjustments", billing::add_adjustment);

        // Phase 2: Baarish Mode (scheduler replan + AI explainer + human approval)
        route.get("/baarish", baarish::index);
        route.post("/baarish/propose", baarish::propose);
        route.post("/baarish/{baarish_plan}/approve", baarish::approve);
        route.post("/baarish/{baarish_plan}/reject", baarish::reject);
    });

    route.fallback(async || laravel::abort(404));
}
