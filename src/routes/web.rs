use laravel::auth::{Authenticate, RedirectIfAuthenticated};
use laravel::prelude::*;

use crate::http::handlers::{auth, bookings, farmers, home, schedule};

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
        route.post("/bookings", bookings::store);
        route.post("/bookings/group", bookings::store_group);
        route.patch("/bookings/{booking}/override", bookings::override_booking);

        // Farmers, villages & fields
        route.get("/farmers", farmers::index);
        route.post("/farmers", farmers::store);
        route.post("/fields", farmers::store_field);
        route.patch("/villages/{village}", farmers::update_village);

        // Fair queue & overlap-blocking schedule
        route.get("/schedule", schedule::index);
        route.post("/schedule/assign", schedule::assign);
        route.patch("/services/{rental_service}", schedule::update_service_rate);
    });

    route.fallback(async || laravel::abort(404));
}
