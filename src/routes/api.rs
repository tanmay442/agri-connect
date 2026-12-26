use laravel::prelude::*;
use serde_json::json;

pub fn routes(route: &mut Router) {
    route.get("/version", async || {
        Json(json!({ "app": "Dharti Agri Rentals", "laravel": laravel::VERSION }))
    });
}
