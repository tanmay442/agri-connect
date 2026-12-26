use laravel::model::update;
use laravel::prelude::*;

use crate::models::{AppNotification, User};

pub async fn mark_read(
    Authenticated(user): Authenticated<User>,
    mut app_notification: AppNotification,
) -> laravel::Result<Redirect> {
    let role_str = format!("{:?}", user.role).to_lowercase();
    let allowed = app_notification.user_id == Some(user.id)
        || app_notification.role_target.as_deref() == Some(role_str.as_str());
    if !allowed {
        return Err(laravel::abort(403));
    }

    if app_notification.read_at.is_none() {
        update!(app_notification {
            read_at: Some(laravel::now()),
        })
        .await?;
    }

    Ok(Redirect::back())
}

pub async fn mark_all_read(Authenticated(user): Authenticated<User>) -> laravel::Result<Redirect> {
    let role_str = format!("{:?}", user.role).to_lowercase();
    let unread = AppNotification::query()
        .filter(
            AppNotification::read_at.is_null()
                & (AppNotification::user_id.eq(Some(user.id))
                    | AppNotification::role_target.eq(role_str.as_str())),
        )
        .get()
        .await?;

    let now = laravel::now();
    for mut n in unread {
        update!(n {
            read_at: Some(now.clone()),
        })
        .await?;
    }

    Ok(Redirect::back())
}
