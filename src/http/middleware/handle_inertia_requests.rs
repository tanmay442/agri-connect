use laravel::inertia::{self, Props, props};
use laravel::prelude::*;
use serde_json::json;

use crate::models::{AppNotification, User};

pub struct HandleInertiaRequests;

impl inertia::Middleware for HandleInertiaRequests {
    async fn share(&self, request: &Request) -> laravel::Result<Props> {
        let user: Option<User> = request.user().await?;

        let notifications = if let Some(ref u) = user {
            let role_str = format!("{:?}", u.role).to_lowercase();
            let items = AppNotification::query()
                .filter(
                    AppNotification::user_id.eq(Some(u.id)) | AppNotification::role_target.eq(role_str.as_str()),
                )
                .order_by(AppNotification::created_at.desc())
                .limit(10)
                .get()
                .await
                .unwrap_or_default();
            let unread_count = items.iter().filter(|n| n.read_at.is_none()).count();
            json!({
                "unread_count": unread_count,
                "items": items,
            })
        } else {
            json!({
                "unread_count": 0,
                "items": [],
            })
        };

        Ok(props! {
            name => laravel::config().app.name.clone(),
            status => request.session().ok().and_then(|session| session.get::<String>("status")),
            auth => props! { user => user },
            notifications,
        })
    }

    fn error_page(&self) -> Option<&str> {
        Some("Error")
    }

    fn configure(&self, config: inertia::Config) -> inertia::Config {
        config.encrypt_history(true)
    }
}
