use laravel::event::{Event, listener};
use laravel::model::create;
use laravel::str;

use crate::events::AuditRecorded;
use crate::models::AuditLog;

#[listener]
pub async fn record_audit_log(event: Event<AuditRecorded>) -> laravel::Result<()> {
    create!(AuditLog {
        ulid: str::ulid(),
        actor_id: event.actor_id,
        actor_type: &event.actor_type,
        event: &event.event,
        subject_type: &event.subject_type,
        subject_id: &event.subject_id,
        summary: &event.summary,
        reason: event.reason.as_deref(),
        old_value: event.old_value.clone(),
        new_value: event.new_value.clone(),
    })
    .await?;

    Ok(())
}
