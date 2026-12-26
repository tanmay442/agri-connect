use laravel::event::Event;
use serde_json::Value;

#[derive(Event)]
pub struct AuditRecorded {
    pub actor_id: Option<u64>,
    pub actor_type: String,
    pub event: String,
    pub subject_type: String,
    pub subject_id: String,
    pub summary: String,
    pub reason: Option<String>,
    pub old_value: Option<Value>,
    pub new_value: Option<Value>,
}
