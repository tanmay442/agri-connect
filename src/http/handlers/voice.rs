use std::sync::atomic::{AtomicI64, Ordering};

use laravel::ai::Agent;
use laravel::inertia::{self, Page, props};
use laravel::model::{create, update};
use laravel::prelude::*;
use laravel::str;
use serde_json::json;

use crate::actions::dharti;
use crate::ai::agents::voice_agent::{
    DhartiVoiceAgent, clean_spoken_reply, execute_live_tool, live_function_declarations,
};
use crate::ai::speech::{GeminiSpeechProvider, active_speech_provider};
use crate::models::{Booking, Farmer, Field, IntakeItem, RentalService, User, UserRole, VoiceSession};

static TELEGRAM_OFFSET: AtomicI64 = AtomicI64::new(0);

#[laravel::input]
#[validate(authenticated)]
pub struct LiveTokenInput {
    pub farmer_id: Option<u64>,
    pub lang: Option<String>,
}

#[laravel::input]
#[validate(authenticated)]
pub struct LiveToolInput {
    pub session_id: u64,
    pub farmer_id: Option<u64>,
    #[validate(required, max_length(80))]
    pub name: String,
    pub args: Option<serde_json::Value>,
}

#[laravel::input]
#[validate(authenticated)]
pub struct VoiceTurnInput {
    pub session_id: Option<u64>,
    pub farmer_id: Option<u64>,
    pub lang: Option<String>,
    pub text: Option<String>,
    pub audio_base64: Option<String>,
    pub audio_mime: Option<String>,
}

#[laravel::input]
#[validate(authenticated)]
pub struct SimulateMissedCallInput {
    #[validate(required, max_length(20))]
    pub phone: String,
    pub note: Option<String>,
}

#[laravel::input]
#[validate(authenticated)]
pub struct TelegramContactInput {
    pub chat_id: i64,
    #[validate(required, max_length(20))]
    pub phone: String,
    pub sender_name: Option<String>,
}

#[laravel::input]
#[validate(authenticated)]
pub struct TelegramMessageInput {
    pub chat_id: i64,
    #[validate(required, max_length(500))]
    pub text: String,
}

#[laravel::input]
#[validate(authenticated)]
pub struct ResolveIntakeInput {
    #[validate(required, one_of(["callback_done", "booked"]))]
    pub status: String,
}

pub async fn index(Authenticated(user): Authenticated<User>) -> laravel::Result<Page> {
    dharti::ensure_seed_data().await?;

    let farmers = if user.role == UserRole::Farmer {
        Farmer::query()
            .filter(Farmer::user_id.eq(user.id) & Farmer::deleted_at.is_null())
            .with((Farmer::village, Farmer::fields))
            .get()
            .await?
    } else {
        Farmer::query()
            .filter(Farmer::deleted_at.is_null())
            .with((Farmer::village, Farmer::fields))
            .order_by(Farmer::name.asc())
            .get()
            .await?
    };

    let services = RentalService::query()
        .filter(RentalService::active.eq(true))
        .order_by(RentalService::id.asc())
        .get()
        .await?;

    let active_session = VoiceSession::query()
        .filter(VoiceSession::user_id.eq(user.id) & VoiceSession::status.eq("active"))
        .order_by(VoiceSession::created_at.desc())
        .first()
        .await?;

    let intake_items = if user.role.is_staff() {
        IntakeItem::query()
            .with(IntakeItem::farmer)
            .order_by(IntakeItem::created_at.desc())
            .limit(30)
            .get()
            .await?
    } else {
        Vec::new()
    };

    let provider = active_speech_provider();
    let telegram_configured = std::env::var("TELEGRAM_BOT_TOKEN")
        .map(|v| !v.trim().is_empty())
        .unwrap_or(false);

    Ok(inertia::render(
        "Voice/Index",
        props! {
            farmers,
            services,
            active_session,
            intake_items,
            speech_provider => provider.provider_name(),
            telegram_configured,
        },
    ))
}

/// Mint a single-use Gemini Live API ephemeral token (`auth_tokens/...`) so the browser connects
/// directly to `models/gemini-3.8-live` over WebSocket without exposing `GEMINI_API_KEY`.
pub async fn live_token(
    Authenticated(user): Authenticated<User>,
    Valid(input): Valid<LiveTokenInput>,
) -> laravel::Result<Response> {
    let api_key = std::env::var("GEMINI_API_KEY").unwrap_or_default();
    if api_key.trim().is_empty() {
        return Ok((
            laravel::http::StatusCode::SERVICE_UNAVAILABLE,
            Json(json!({
                "ok": false,
                "error": "GEMINI_API_KEY is not configured on the server."
            })),
        )
            .into_response());
    }

    let farmer_id = if user.role == UserRole::Farmer {
        Farmer::first_where(Farmer::user_id.eq(user.id) & Farmer::deleted_at.is_null())
            .await?
            .map(|f| f.id)
    } else if let Some(fid) = input.farmer_id {
        Some(fid)
    } else {
        Farmer::first_where(Farmer::deleted_at.is_null())
            .await?
            .map(|f| f.id)
    };

    // Close any previous live sessions and create a fresh session with confirm_count = 0.
    let prior = VoiceSession::query()
        .filter(VoiceSession::user_id.eq(user.id) & VoiceSession::status.eq("active"))
        .get()
        .await?;
    for mut s in prior {
        update!(s { status: "closed" }).await?;
    }

    let sess = create!(VoiceSession {
        ulid: str::ulid(),
        user_id: Some(user.id),
        farmer_id,
        channel: "gemini_live",
        transcript_json: json!([]),
    })
    .await?;

    let now = laravel::time::Timestamp::now();
    let expire_time = (now + std::time::Duration::from_secs(15 * 60)).to_string();
    let new_session_expire_time = (now + std::time::Duration::from_secs(2 * 60)).to_string();

    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(12))
        .build()
        .map_err(|e| laravel::Error::msg(format!("HTTP client error: {e}")))?;

    let token_res = client
        .post(format!(
            "https://generativelanguage.googleapis.com/v1alpha/auth_tokens?key={}",
            api_key.trim()
        ))
        .json(&json!({
            "uses": 1,
            "expireTime": expire_time,
            "newSessionExpireTime": new_session_expire_time,
        }))
        .send()
        .await;

    let token_name = match token_res {
        Ok(resp) if resp.status().is_success() => {
            let body: serde_json::Value = resp.json().await.unwrap_or_default();
            body.get("name").and_then(|v| v.as_str()).map(str::to_string)
        }
        Ok(resp) => {
            let status = resp.status();
            let err_txt = resp.text().await.unwrap_or_default();
            tracing::warn!(%status, %err_txt, "Gemini ephemeral token mint failed");
            None
        }
        Err(err) => {
            tracing::warn!(error = %err, "Gemini ephemeral token request failed");
            None
        }
    };

    let Some(token) = token_name else {
        return Ok((
            laravel::http::StatusCode::BAD_GATEWAY,
            Json(json!({
                "ok": false,
                "error": "Could not mint Gemini Live session token. Try again."
            })),
        )
            .into_response());
    };

    let model = std::env::var("GEMINI_LIVE_MODEL")
        .ok()
        .filter(|v| !v.trim().is_empty())
        .unwrap_or_else(|| "models/gemini-3.8-live".to_string());

    let preferred_lang = input.lang.as_deref().unwrap_or("en");
    let today_iso = laravel::time::today().to_string();
    let agent = DhartiVoiceAgent::new(user.id, sess.id, farmer_id, preferred_lang, today_iso, "");

    Ok(Json(json!({
        "ok": true,
        "token": token,
        "ws_url": "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1alpha.GenerativeService.BidiGenerateContentConstrained",
        "model": model,
        "session_id": sess.id,
        "farmer_id": farmer_id,
        "system_instruction": agent.instructions(),
        "tools": live_function_declarations(),
    }))
    .into_response())
}

/// Execute a tool call requested by Gemini 3.8 Live over WebSocket, enforcing all Postgres rules
/// and the mandatory 2x "confirm kare" guard on the server.
pub async fn live_tool(
    Authenticated(user): Authenticated<User>,
    Valid(input): Valid<LiveToolInput>,
) -> laravel::Result<Response> {
    let Some(sess) = VoiceSession::find(input.session_id).await? else {
        return Err(laravel::abort(404));
    };
    if user.role == UserRole::Farmer && sess.user_id != Some(user.id) {
        return Err(laravel::abort(403));
    }

    let farmer_id = sess.farmer_id.or(input.farmer_id);
    let args = input.args.unwrap_or_else(|| json!({}));
    let farmer_phrase = args
        .get("farmer_phrase")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();

    // Prevent the model from double-calling record_booking_confirmation within the same spoken turn.
    if input.name == "record_booking_confirmation" && sess.confirm_count >= 1 {
        let elapsed = laravel::time::Timestamp::now().duration_since(sess.updated_at);
        if elapsed.as_millis() < 1500 {
            return Ok(Json(json!({
                "ok": true,
                "result": {
                    "ok": false,
                    "error": "Wait for the farmer to actually speak 'confirm kare' a second time before calling record_booking_confirmation again."
                },
                "confirm_count": sess.confirm_count,
                "awaiting_confirm": sess.awaiting_confirm,
                "booked_code": serde_json::Value::Null,
                "tool_events": [],
            }))
            .into_response());
        }
    }

    let agent = DhartiVoiceAgent::new(
        user.id,
        sess.id,
        farmer_id,
        "en",
        laravel::time::today().to_string(),
        farmer_phrase,
    );

    let result = execute_live_tool(&agent, &input.name, &args).await?;
    let refreshed = VoiceSession::find(sess.id).await?.unwrap_or(sess);
    let service_name = if let Some(ref slug) = refreshed.service_slug {
        RentalService::first_where(RentalService::slug.eq(slug))
            .await?
            .map(|s| s.name_en)
    } else {
        None
    };

    Ok(Json(json!({
        "ok": true,
        "result": result,
        "tool_events": agent.take_tool_events(),
        "booked_code": agent.take_booked_code(),
        "confirm_count": refreshed.confirm_count,
        "awaiting_confirm": refreshed.awaiting_confirm,
        "draft": {
            "service_name": service_name,
            "preferred_date": refreshed.preferred_date.map(|d| d.to_string()),
            "crop": refreshed.crop,
        }
    }))
    .into_response())
}

pub async fn turn(
    Authenticated(user): Authenticated<User>,
    Valid(input): Valid<VoiceTurnInput>,
) -> laravel::Result<Response> {
    let mut text = input.text.clone().unwrap_or_default().trim().to_string();

    // If audio was recorded from the web mic, transcribe via Gemini swappable provider first.
    if text.is_empty()
        && let Some(ref b64) = input.audio_base64
        && let Some(gemini) = GeminiSpeechProvider::from_env()
    {
        let mime = input.audio_mime.as_deref().unwrap_or("audio/webm");
        if let Some(transcribed) = gemini.transcribe_audio_base64(b64, mime).await {
            text = transcribed;
        }
    }

    let session = if let Some(sid) = input.session_id {
        let found = VoiceSession::find(sid).await?;
        if user.role == UserRole::Farmer {
            found.filter(|s| s.user_id == Some(user.id))
        } else {
            found
        }
    } else {
        VoiceSession::query()
            .filter(VoiceSession::user_id.eq(user.id) & VoiceSession::status.eq("active"))
            .order_by(VoiceSession::created_at.desc())
            .first()
            .await?
    };

    let default_farmer_id = if user.role == UserRole::Farmer {
        Farmer::first_where(Farmer::user_id.eq(user.id) & Farmer::deleted_at.is_null())
            .await?
            .map(|f| f.id)
    } else if let Some(fid) = input.farmer_id {
        Some(fid)
    } else {
        Farmer::first_where(Farmer::user_id.eq(user.id) & Farmer::deleted_at.is_null())
            .await?
            .map(|f| f.id)
    };

    let mut sess = match session {
        Some(existing) => existing,
        None => {
            create!(VoiceSession {
                ulid: str::ulid(),
                user_id: Some(user.id),
                farmer_id: default_farmer_id,
                channel: "web_mic",
                transcript_json: json!([]),
            })
            .await?
        }
    };
    if user.role != UserRole::Farmer
        && let Some(fid) = input.farmer_id
        && sess.farmer_id != Some(fid)
    {
        update!(sess {
            farmer_id: Some(fid),
            awaiting_confirm: false,
            confirm_count: 0,
        })
        .await?;
    } else if sess.farmer_id.is_none() && default_farmer_id.is_some() {
        update!(sess {
            farmer_id: default_farmer_id,
        })
        .await?;
    }

    if text.is_empty() {
        return Ok(Json(json!({
            "ok": true,
            "transcript": "",
            "reply": "I didn't catch that. Please say it again.",
            "reply_hi": "आवाज़ साफ़ नहीं आई, कृपया फिर से बोलें।",
            "reply_en": "I didn't catch that. Please say it again.",
            "speech_lang": if input.lang.as_deref() == Some("hi") { "hi-IN" } else { "en-IN" },
            "tool_events": [],
            "booked_code": serde_json::Value::Null,
            "confirm_count": sess.confirm_count,
            "awaiting_confirm": sess.awaiting_confirm,
            "session": sess,
        }))
        .into_response());
    }

    let preferred_lang = input.lang.as_deref().unwrap_or("en");
    let today_iso = laravel::time::today().to_string();
    let agent = DhartiVoiceAgent::new(
        user.id,
        sess.id,
        sess.farmer_id,
        preferred_lang,
        today_iso,
        &text,
    );

    let ai_result = agent
        .clone()
        .for_user(&user)
        .conversation(sess.agent_conversation_id.clone())
        .prompt(&text)
        .max_tokens(140)
        .temperature(0.2)
        .await;

    let (spoken, new_conv_id, tool_events, booked_code) = match ai_result {
        Ok(resp) => {
            let reply = clean_spoken_reply(&resp.output);
            let final_reply = if reply.is_empty() {
                "Done. What would you like to do next?".to_string()
            } else {
                reply
            };
            (
                final_reply,
                resp.conversation_id,
                agent.take_tool_events(),
                agent.take_booked_code(),
            )
        }
        Err(err) => {
            tracing::warn!(error = %err, "DhartiVoiceAgent turn failed");
            let fallback = if preferred_lang == "hi" {
                "माफ़ करें, कनेक्शन धीमा था। कृपया फिर से बोलें।"
            } else {
                "Sorry, the connection was slow. Please say that again."
            };
            (
                fallback.to_string(),
                sess.agent_conversation_id.clone(),
                agent.take_tool_events(),
                agent.take_booked_code(),
            )
        }
    };

    // Reload session to pick up tool mutations (draft slots, confirm_count, booking_id).
    let mut refreshed = VoiceSession::find(sess.id).await?.unwrap_or(sess);
    let mut history = refreshed.transcript_json.as_array().cloned().unwrap_or_default();
    history.push(json!({ "role": "farmer", "text": text }));
    history.push(json!({
        "role": "assistant",
        "text": spoken,
        "tools": tool_events,
        "booked_code": booked_code,
    }));
    if history.len() > 30 {
        let drop_n = history.len() - 30;
        history.drain(0..drop_n);
    }

    let conv_id_to_save = new_conv_id.or_else(|| refreshed.agent_conversation_id.clone());
    update!(refreshed {
        agent_conversation_id: conv_id_to_save.as_deref(),
        transcript_json: json!(history),
    })
    .await?;

    let speech_lang = if spoken.chars().any(|c| ('\u{0900}'..='\u{097F}').contains(&c)) || preferred_lang == "hi" {
        "hi-IN"
    } else {
        "en-IN"
    };

    Ok(Json(json!({
        "ok": true,
        "transcript": text,
        "reply": spoken,
        "reply_hi": spoken,
        "reply_en": spoken,
        "speech_lang": speech_lang,
        "tool_events": tool_events,
        "booked_code": booked_code,
        "confirm_count": refreshed.confirm_count,
        "awaiting_confirm": refreshed.awaiting_confirm,
        "session": refreshed,
    }))
    .into_response())
}

pub async fn reset(Authenticated(user): Authenticated<User>) -> laravel::Result<Redirect> {
    let active = VoiceSession::query()
        .filter(VoiceSession::user_id.eq(user.id) & VoiceSession::status.eq("active"))
        .get()
        .await?;
    for mut s in active {
        update!(s { status: "closed" }).await?;
    }
    Ok(redirect!(index))
}

pub async fn simulate_missed_call(
    Authenticated(user): Authenticated<User>,
    Valid(input): Valid<SimulateMissedCallInput>,
) -> laravel::Result<Redirect> {
    if !user.role.is_staff() {
        return Err(laravel::abort(403));
    }
    let phone = normalize_phone(&input.phone);
    let farmer = Farmer::first_where(Farmer::phone.eq(&phone) & Farmer::deleted_at.is_null()).await?;

    let summary = match &farmer {
        Some(f) => format!("Missed call callback requested by {} ({})", f.name, phone),
        None => format!("Missed call callback from unregistered number {phone}"),
    };

    let item = create!(IntakeItem {
        ulid: str::ulid(),
        channel: "missed_call",
        farmer_id: farmer.as_ref().map(|f| f.id),
        phone: Some(&phone),
        sender_name: farmer.as_ref().map(|f| f.name.as_str()),
        summary: &summary,
        transcript: input.note.as_deref(),
        status: "open",
    })
    .await?;

    dharti::record_audit(
        Some(user.id),
        "user",
        "intake.missed_call_simulated",
        "intake_item",
        item.id.to_string(),
        summary,
        input.note,
        None,
        Some(json!({ "phone": phone })),
    )
    .await?;

    let _ = inertia::flash("toast", format!("Missed-call callback added to inbox ({phone})"));
    Ok(redirect!(index))
}

/// Share-Contact button in Telegram links chat_id to the farmer by phone number (idempotent).
pub async fn simulate_telegram_contact(
    Authenticated(user): Authenticated<User>,
    Valid(input): Valid<TelegramContactInput>,
) -> laravel::Result<Redirect> {
    if !user.role.is_staff() {
        return Err(laravel::abort(403));
    }
    let phone = normalize_phone(&input.phone);
    let Some(mut farmer) = Farmer::first_where(Farmer::phone.eq(&phone) & Farmer::deleted_at.is_null()).await? else {
        let _ = inertia::flash(
            "toast",
            format!("No registered farmer found with phone {phone}. Register farmer first."),
        );
        return Ok(redirect!(index));
    };

    update!(farmer {
        telegram_chat_id: Some(input.chat_id),
    })
    .await?;

    let summary = format!(
        "Telegram chat {} linked to {} ({}) via Share Contact",
        input.chat_id, farmer.name, phone
    );

    create!(IntakeItem {
        ulid: str::ulid(),
        channel: "telegram",
        farmer_id: Some(farmer.id),
        phone: Some(&phone),
        sender_name: input.sender_name.as_deref().or(Some(farmer.name.as_str())),
        telegram_chat_id: Some(input.chat_id),
        summary: &summary,
        status: "callback_done",
        handled_by_user_id: Some(user.id),
    })
    .await?;

    dharti::record_audit(
        Some(user.id),
        "user",
        "telegram.contact_linked",
        "farmer",
        farmer.id.to_string(),
        summary,
        None,
        None,
        Some(json!({ "telegram_chat_id": input.chat_id })),
    )
    .await?;

    let _ = inertia::flash(
        "toast",
        format!("Telegram chat {} linked to farmer {}", input.chat_id, farmer.name),
    );
    Ok(redirect!(index))
}

/// Processes a Telegram message (from live long polling or simulator) through the same 5-blank assistant.
pub async fn simulate_telegram_message(
    Authenticated(user): Authenticated<User>,
    Valid(input): Valid<TelegramMessageInput>,
) -> laravel::Result<Redirect> {
    if !user.role.is_staff() {
        return Err(laravel::abort(403));
    }
    let farmer =
        Farmer::first_where(Farmer::telegram_chat_id.eq(Some(input.chat_id)) & Farmer::deleted_at.is_null()).await?;

    let mut sess = match VoiceSession::query()
        .filter(VoiceSession::external_chat_id.eq(Some(input.chat_id)) & VoiceSession::status.eq("active"))
        .order_by(VoiceSession::created_at.desc())
        .first()
        .await?
    {
        Some(existing) => existing,
        None => {
            create!(VoiceSession {
                ulid: str::ulid(),
                user_id: Some(user.id),
                farmer_id: farmer.as_ref().map(|f| f.id),
                channel: "telegram",
                external_chat_id: Some(input.chat_id),
                transcript_json: json!([]),
            })
            .await?
        }
    };

    let (reply_hi, _reply_en, booked_code) = process_voice_turn(Some(user.id), &mut sess, &input.text).await?;

    let summary = if let Some(ref code) = booked_code {
        format!("Telegram booked {code}: {}", input.text)
    } else {
        format!("Telegram message: {}", input.text)
    };

    create!(IntakeItem {
        ulid: str::ulid(),
        channel: "telegram",
        farmer_id: farmer.as_ref().map(|f| f.id),
        phone: farmer.as_ref().map(|f| f.phone.as_str()),
        sender_name: farmer.as_ref().map(|f| f.name.as_str()),
        telegram_chat_id: Some(input.chat_id),
        summary: &summary,
        transcript: Some(&format!("Farmer: {}\nBot: {}", input.text, reply_hi)),
        status: if booked_code.is_some() { "booked" } else { "open" },
    })
    .await?;

    let _ = inertia::flash("toast", format!("Telegram bot replied: {reply_hi}"));
    Ok(redirect!(index))
}

pub async fn resolve_intake(
    Authenticated(user): Authenticated<User>,
    mut intake_item: IntakeItem,
    Valid(input): Valid<ResolveIntakeInput>,
) -> laravel::Result<Redirect> {
    if !user.role.is_staff() {
        return Err(laravel::abort(403));
    }
    if intake_item.status == input.status {
        return Ok(redirect!(index));
    }

    update!(intake_item {
        status: &input.status,
        handled_by_user_id: Some(user.id),
    })
    .await?;

    dharti::record_audit(
        Some(user.id),
        "user",
        "intake.resolved",
        "intake_item",
        intake_item.id.to_string(),
        format!("Marked intake item #{} as {}", intake_item.id, input.status),
        None,
        None,
        Some(json!({ "status": input.status })),
    )
    .await?;

    let _ = inertia::flash("toast", format!("Inbox item updated ({})", input.status));
    Ok(redirect!(index))
}

/// Manual "Poll Telegram Now" button; delegates to the reusable `poll_telegram_updates`.
pub async fn poll_telegram_once(Authenticated(user): Authenticated<User>) -> laravel::Result<Redirect> {
    if !user.role.is_staff() {
        return Err(laravel::abort(403));
    }
    if telegram_token().is_none() {
        let _ = inertia::flash(
            "toast",
            "TELEGRAM_BOT_TOKEN is not set in .env yet. Use the Telegram simulator below or add a bot token.",
        );
        return Ok(redirect!(index));
    }

    let toast = match poll_telegram_updates(Some(user.id)).await {
        Ok(processed) => format!("Processed {processed} new message(s) from t.me/destr1bot."),
        Err(_) => "Telegram API unreachable right now; try again shortly.".to_string(),
    };
    let _ = inertia::flash("toast", toast);
    Ok(redirect!(index))
}

fn telegram_token() -> Option<String> {
    std::env::var("TELEGRAM_BOT_TOKEN")
        .ok()
        .map(|token| token.trim().to_string())
        .filter(|token| !token.is_empty())
}

/// Live Telegram Bot (`t.me/destr1bot`) long-polling:
/// - `/start`: replies in Hindi with a native `request_contact: true` Share-Contact button
/// - `message.contact`: links `telegram_chat_id` to the matching `Farmer` by phone
/// - `message.text`: runs through the same 5-blank `process_voice_turn` assistant and replies via `sendMessage`
///
/// `TELEGRAM_OFFSET` is advanced atomically before each update is handled, so an update is never processed twice.
pub async fn poll_telegram_updates(actor_user_id: Option<u64>) -> laravel::Result<usize> {
    let Some(token) = telegram_token() else {
        return Ok(0);
    };

    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(12))
        .build()
        .map_err(|e| laravel::Error::msg(format!("Telegram HTTP client: {e}")))?;

    let offset = TELEGRAM_OFFSET.load(Ordering::SeqCst);
    let url = format!("https://api.telegram.org/bot{token}/getUpdates?limit=10&timeout=1&offset={offset}");
    let updates = client
        .get(&url)
        .send()
        .await
        .map_err(|e| laravel::Error::msg(format!("Telegram getUpdates: {e}")))?
        .json::<serde_json::Value>()
        .await
        .ok()
        .and_then(|d| d["result"].as_array().cloned())
        .unwrap_or_default();

    let send_url = format!("https://api.telegram.org/bot{token}/sendMessage");
    let mut processed = 0usize;

    for upd in updates {
        if let Some(uid) = upd["update_id"].as_i64() {
            // fetch_max keeps the offset monotonic even if two polls overlap.
            let previous = TELEGRAM_OFFSET.fetch_max(uid + 1, Ordering::SeqCst);
            if previous > uid {
                continue;
            }
        }
        let msg = &upd["message"];
        let Some(chat_id) = msg["chat"]["id"].as_i64() else {
            continue;
        };
        let sender_name = msg["from"]["first_name"].as_str().unwrap_or("Kisan");

        if let Some(phone_raw) = msg["contact"]["phone_number"].as_str() {
            let phone = normalize_phone(phone_raw);
            let reply = if let Some(mut farmer) =
                Farmer::first_where(Farmer::phone.eq(&phone) & Farmer::deleted_at.is_null()).await?
            {
                update!(farmer {
                    telegram_chat_id: Some(chat_id),
                })
                .await?;
                create!(IntakeItem {
                    ulid: str::ulid(),
                    channel: "telegram",
                    farmer_id: Some(farmer.id),
                    phone: Some(&phone),
                    sender_name: Some(sender_name),
                    telegram_chat_id: Some(chat_id),
                    summary: &format!("Telegram linked to {} ({phone})", farmer.name),
                    status: "callback_done",
                    handled_by_user_id: actor_user_id,
                })
                .await?;
                format!(
                    "नमस्ते {} जी! आपका Telegram धरती कृषि किराया से जुड़ गया है। अब आप सीधे बोलकर या लिखकर ट्रैक्टर, सीड ड्रिल या हार्वेस्टर बुक कर सकते हैं।",
                    farmer.name
                )
            } else {
                format!("नंबर {phone} अभी दर्ज नहीं है। कृपया पहले OTP से जुड़ें या प्रबंधक को कॉल करें।")
            };
            let _ = client
                .post(&send_url)
                .json(&json!({ "chat_id": chat_id, "text": reply }))
                .send()
                .await;
            processed += 1;
            continue;
        }

        let Some(text) = msg["text"].as_str() else {
            continue;
        };

        if text.trim().starts_with("/start") {
            let welcome = "नमस्ते! धरती कृषि किराया (इंदौर) में आपका स्वागत है। अपना किसान खाता जोड़ने के लिए नीचे 'अपना नंबर साझा करें' बटन दबाएँ, या सीधे मशीन बुकिंग का संदेश भेजें।";
            let _ = client
                .post(&send_url)
                .json(&json!({
                    "chat_id": chat_id,
                    "text": welcome,
                    "reply_markup": {
                        "keyboard": [[{ "text": "अपना नंबर साझा करें (Share Contact)", "request_contact": true }]],
                        "resize_keyboard": true,
                        "one_time_keyboard": true
                    }
                }))
                .send()
                .await;
            processed += 1;
            continue;
        }

        let farmer =
            Farmer::first_where(Farmer::telegram_chat_id.eq(Some(chat_id)) & Farmer::deleted_at.is_null()).await?;
        let actor_id = actor_user_id.or_else(|| farmer.as_ref().and_then(|f| f.user_id));

        let mut sess = match VoiceSession::query()
            .filter(VoiceSession::external_chat_id.eq(Some(chat_id)) & VoiceSession::status.eq("active"))
            .order_by(VoiceSession::created_at.desc())
            .first()
            .await?
        {
            Some(existing) => existing,
            None => {
                create!(VoiceSession {
                    ulid: str::ulid(),
                    user_id: actor_id,
                    farmer_id: farmer.as_ref().map(|f| f.id),
                    channel: "telegram",
                    external_chat_id: Some(chat_id),
                    transcript_json: json!([]),
                })
                .await?
            }
        };

        let (reply_hi, _reply_en, booked_code) = process_voice_turn(actor_id, &mut sess, text).await?;
        let _ = client
            .post(&send_url)
            .json(&json!({ "chat_id": chat_id, "text": reply_hi }))
            .send()
            .await;

        create!(IntakeItem {
            ulid: str::ulid(),
            channel: "telegram",
            farmer_id: farmer.as_ref().map(|f| f.id),
            phone: farmer.as_ref().map(|f| f.phone.as_str()),
            sender_name: Some(sender_name),
            telegram_chat_id: Some(chat_id),
            summary: &if let Some(ref code) = booked_code {
                format!("Telegram booked {code}: {text}")
            } else {
                format!("Telegram ({sender_name}): {text}")
            },
            transcript: Some(&format!("Farmer: {text}\nBot: {reply_hi}")),
            status: if booked_code.is_some() { "booked" } else { "open" },
        })
        .await?;
        processed += 1;
    }

    Ok(processed)
}

async fn process_voice_turn(
    actor_id: Option<u64>,
    sess: &mut VoiceSession,
    text: &str,
) -> laravel::Result<(String, String, Option<String>)> {
    let today_iso = laravel::now().to_string()[..10].to_string();
    let provider = active_speech_provider();
    let slots = provider.extract_from_text(text, &today_iso).await;

    let mut history = sess.transcript_json.as_array().cloned().unwrap_or_default();
    history.push(json!({ "role": "farmer", "text": text }));

    // 1. Check dues intent
    if slots.intent == "check_dues" {
        let farmer = match sess.farmer_id {
            Some(fid) => Farmer::find(fid).await?,
            None => None,
        };
        let (hi, en) = match farmer {
            Some(f) => {
                let rupees = f.dues_paise as f64 / 100.0;
                (
                    format!("{} जी, आपका कुल बकाया खाता ₹{:.0} है।", f.name, rupees),
                    format!("{}, your current khata balance due is ₹{:.0}.", f.name, rupees),
                )
            }
            None => (
                "कृपया पहले किसान चुनें ताकि मैं आपका बकाया खाता बता सकूँ।".to_string(),
                "Please select a farmer first so I can look up khata dues.".to_string(),
            ),
        };
        history.push(json!({ "role": "assistant", "text": hi }));
        update!(sess {
            transcript_json: json!(history)
        })
        .await?;
        return Ok((hi, en, None));
    }

    // 2. Check turn / queue status intent
    if slots.intent == "check_turn" {
        let farmer_id = sess.farmer_id;
        let latest = match farmer_id {
            Some(fid) => {
                Booking::query()
                    .filter(Booking::farmer_id.eq(fid) & Booking::deleted_at.is_null())
                    .order_by(Booking::created_at.desc())
                    .first()
                    .await?
            }
            None => None,
        };
        let (hi, en) = match latest {
            Some(b) => (
                format!(
                    "आपकी बुकिंग {} की स्थिति '{}' है और कतार में {} प्राथमिकता अंक हैं।",
                    b.booking_code, b.status, b.priority_score
                ),
                format!(
                    "Your booking {} is currently '{}' with {} priority points in the fair queue.",
                    b.booking_code, b.status, b.priority_score
                ),
            ),
            None => (
                "अभी आपकी कोई सक्रिय बुकिंग नहीं मिली। क्या आप नई मशीन बुक करना चाहते हैं?".to_string(),
                "No active booking found yet. Would you like to book a machine?".to_string(),
            ),
        };
        history.push(json!({ "role": "assistant", "text": hi }));
        update!(sess {
            transcript_json: json!(history)
        })
        .await?;
        return Ok((hi, en, None));
    }

    // 3. Confirmation step: ONLY book after explicit "yes" / "हाँ" (and idempotent!)
    if sess.awaiting_confirm {
        if slots.intent == "confirm_yes" {
            if let Some(existing_bid) = sess.booking_id
                && let Some(existing) = Booking::find(existing_bid).await?
            {
                let hi = format!("आपकी बुकिंग {} पहले ही दर्ज हो चुकी है।", existing.booking_code);
                let en = format!("Booking {} is already confirmed.", existing.booking_code);
                return Ok((hi, en, Some(existing.booking_code)));
            }

            let Some(farmer_id) = sess.farmer_id else {
                let hi = "कृपया पहले किसान चुनें ताकि मैं आपकी बुकिंग दर्ज कर सकूँ।".to_string();
                let en = "Please select a farmer before confirming the booking.".to_string();
                history.push(json!({ "role": "assistant", "text": hi }));
                update!(sess {
                    awaiting_confirm: false,
                    transcript_json: json!(history),
                })
                .await?;
                return Ok((hi, en, None));
            };
            let service_slug = sess.service_slug.as_deref().unwrap_or("tractor_rotavator");
            let mut service = RentalService::first_where(RentalService::slug.eq(service_slug)).await?;
            if service.is_none() {
                dharti::ensure_seed_data().await?;
                service = RentalService::first_where(RentalService::slug.eq(service_slug)).await?;
            }
            let Some(service) = service else {
                let hi = "चुनी गई मशीन सेवा उपलब्ध नहीं मिली। कृपया ट्रैक्टर, सीड ड्रिल या हार्वेस्टर में से चुनें।".to_string();
                let en = "Selected machine service was not found. Please pick Tractor, Seed Drill, or Harvester."
                    .to_string();
                history.push(json!({ "role": "assistant", "text": hi }));
                update!(sess {
                    awaiting_confirm: false,
                    service_slug: None,
                    transcript_json: json!(history),
                })
                .await?;
                return Ok((hi, en, None));
            };
            let preferred_date = sess.preferred_date.unwrap_or_else(|| laravel::now().date());
            let code = format!("DH-{}", &str::ulid().to_string()[18..26]);

            let booking = create!(Booking {
                ulid: str::ulid(),
                booking_code: &code,
                farmer_id,
                field_id: sess.field_id,
                service_id: service.id,
                requested_by_user_id: actor_id,
                crop: sess.crop.as_deref(),
                preferred_date,
                status: "asked",
                source: &sess.channel,
                priority_score: 0i32,
                quoted_rate_paise: service.rate_paise,
            })
            .await?;

            let hi = format!(
                "धन्यवाद! आपकी बुकिंग {} ({}) तारीख {} के लिए दर्ज हो गई है।",
                booking.booking_code, service.name_hi, preferred_date
            );
            let en = format!(
                "Booked! Code {} for {} on {}.",
                booking.booking_code, service.name_en, preferred_date
            );
            history.push(json!({ "role": "assistant", "text": hi }));
            update!(sess {
                status: "booked",
                awaiting_confirm: false,
                booking_id: Some(booking.id),
                transcript_json: json!(history),
            })
            .await?;

            dharti::record_audit(
                actor_id,
                "user",
                "voice.booking_confirmed",
                "booking",
                booking.id.to_string(),
                format!("Booked {} via {}", booking.booking_code, sess.channel),
                None,
                None,
                Some(json!({ "service": service.slug, "date": preferred_date.to_string() })),
            )
            .await?;

            return Ok((hi, en, Some(booking.booking_code)));
        } else if slots.intent == "confirm_no" {
            let hi = "ठीक है, बुकिंग रद्द कर दी गई। आप नई मशीन या तारीख बता सकते हैं।".to_string();
            let en = "Okay, cancelled. Tell me which machine or date you would like instead.".to_string();
            history.push(json!({ "role": "assistant", "text": hi }));
            update!(sess {
                awaiting_confirm: false,
                service_slug: None,
                preferred_date: None,
                crop: None,
                transcript_json: json!(history),
            })
            .await?;
            return Ok((hi, en, None));
        }
    }

    // 4. Fill any extracted blanks into the session
    let mut updated_any = false;
    let mut service_slug = sess.service_slug.clone();
    let mut field_id = sess.field_id;
    let mut preferred_date = sess.preferred_date;
    let mut crop = sess.crop.clone();

    if service_slug.is_none() && slots.service_slug.is_some() {
        service_slug = slots.service_slug;
        updated_any = true;
    }
    if preferred_date.is_none()
        && let Some(ref iso) = slots.date_iso
        && let Ok(parsed) = iso.parse::<laravel::time::civil::Date>()
    {
        preferred_date = Some(parsed);
        updated_any = true;
    }
    if crop.is_none() && slots.crop.is_some() {
        crop = slots.crop;
        updated_any = true;
    }
    if field_id.is_none()
        && let Some(fid) = sess.farmer_id
    {
        let fields = Field::query()
            .filter(Field::farmer_id.eq(fid) & Field::deleted_at.is_null())
            .get()
            .await?;
        if let Some(hint) = slots.field_hint.as_deref() {
            if let Some(matched) = fields
                .iter()
                .find(|f| f.name.to_lowercase().contains(&hint.to_lowercase()))
            {
                field_id = Some(matched.id);
                updated_any = true;
            }
        } else if fields.len() == 1 {
            field_id = Some(fields[0].id);
            updated_any = true;
        } else if !fields.is_empty() && !text.is_empty() {
            // Match directly against farmer's field names
            let lower = text.to_lowercase();
            if let Some(matched) = fields.iter().find(|f| lower.contains(&f.name.to_lowercase())) {
                field_id = Some(matched.id);
                updated_any = true;
            }
        }
    }

    let unclear_count = if !updated_any && slots.intent == "unclear" {
        sess.unclear_count + 1
    } else {
        0
    };

    // 2-unclear-answer fallback -> escalate cleanly to Manager callback in Unified Intake Inbox!
    if unclear_count >= 2 {
        let farmer = match sess.farmer_id {
            Some(fid) => Farmer::find(fid).await?,
            None => None,
        };
        let summary = format!(
            "Voice assistant escalated after 2 unclear replies ({})",
            farmer.as_ref().map(|f| f.name.as_str()).unwrap_or("Farmer")
        );
        create!(IntakeItem {
            ulid: str::ulid(),
            channel: &sess.channel,
            farmer_id: sess.farmer_id,
            phone: farmer.as_ref().map(|f| f.phone.as_str()),
            sender_name: farmer.as_ref().map(|f| f.name.as_str()),
            telegram_chat_id: sess.external_chat_id,
            summary: &summary,
            transcript: Some(text),
            status: "open",
        })
        .await?;

        let hi = "माफ़ कीजिए, मैं ठीक से समझ नहीं पाया। मैंने प्रबंधक को कॉलबैक के लिए आपका संदेश भेज दिया है — वे जल्द आपको फ़ोन करेंगे।"
            .to_string();
        let en = "Sorry, I could not catch that twice. I have queued a Manager callback in the inbox — they will call you shortly.".to_string();
        history.push(json!({ "role": "assistant", "text": hi }));
        update!(sess {
            unclear_count,
            status: "escalated",
            transcript_json: json!(history),
        })
        .await?;
        return Ok((hi, en, None));
    }

    // Ask ONE missing blank at a time: who -> service -> field -> date -> crop
    let (hi, en, awaiting_confirm) = if sess.farmer_id.is_none() {
        (
            "कृपया अपना नाम या किसान चुनें।".to_string(),
            "Who is this booking for? Please select a farmer.".to_string(),
            false,
        )
    } else if service_slug.is_none() {
        (
            "आपको कौन सी मशीन चाहिए? (ट्रैक्टर, सीड ड्रिल, हार्वेस्टर, स्ट्रॉ रीपर, स्प्रेयर या वाटर पंप)".to_string(),
            "Which machine do you need? (Tractor, Seed Drill, Harvester, Straw Reaper, Sprayer, or Water Pump)"
                .to_string(),
            false,
        )
    } else if field_id.is_none() {
        let fields = Field::query()
            .filter(Field::farmer_id.eq(sess.farmer_id.unwrap_or(0)) & Field::deleted_at.is_null())
            .get()
            .await?;
        if let Some(first) = fields.first() {
            field_id = Some(first.id);
            if preferred_date.is_none() {
                (
                    format!("खेत '{}' चुना गया। किस दिन मशीन चाहिए? (जैसे आज, कल या परसों)", first.name),
                    format!(
                        "Selected field '{}'. Which day do you need it? (e.g. today, tomorrow, or YYYY-MM-DD)",
                        first.name
                    ),
                    false,
                )
            } else if crop.is_none() {
                (
                    "कौन सी फसल के लिए काम करवाना है? (जैसे सोयाबीन, गेहूँ या चना)".to_string(),
                    "Which crop is this for? (e.g. Soybean, Wheat, or Gram)".to_string(),
                    false,
                )
            } else {
                build_readback(
                    sess.farmer_id,
                    service_slug.as_deref(),
                    field_id,
                    preferred_date,
                    crop.as_deref(),
                )
                .await?
            }
        } else {
            (
                "कृपया खेत का नाम बताएं (या पहले खेत जोड़ें)।".to_string(),
                "Which field is this for?".to_string(),
                false,
            )
        }
    } else if preferred_date.is_none() {
        (
            "आपको किस दिन मशीन चाहिए? (जैसे आज, कल, परसों या तारीख)".to_string(),
            "Which date do you need the machine? (today, tomorrow, or YYYY-MM-DD)".to_string(),
            false,
        )
    } else if crop.is_none() {
        (
            "कौन सी फसल के लिए काम करवाना है? (सोयाबीन, गेहूँ, चना या प्याज़)".to_string(),
            "Which crop is this for? (Soybean, Wheat, Gram, or Onion)".to_string(),
            false,
        )
    } else {
        build_readback(
            sess.farmer_id,
            service_slug.as_deref(),
            field_id,
            preferred_date,
            crop.as_deref(),
        )
        .await?
    };

    history.push(json!({ "role": "assistant", "text": hi }));
    update!(sess {
        service_slug: service_slug.as_deref(),
        field_id,
        preferred_date,
        crop: crop.as_deref(),
        unclear_count,
        awaiting_confirm,
        transcript_json: json!(history),
    })
    .await?;

    Ok((hi, en, None))
}

async fn build_readback(
    farmer_id: Option<u64>,
    service_slug: Option<&str>,
    field_id: Option<u64>,
    preferred_date: Option<laravel::time::civil::Date>,
    crop: Option<&str>,
) -> laravel::Result<(String, String, bool)> {
    let farmer_name = match farmer_id {
        Some(id) => Farmer::find(id)
            .await?
            .map(|f| f.name)
            .unwrap_or_else(|| "Kisan".into()),
        None => "Kisan".into(),
    };
    let (svc_hi, svc_en) = match service_slug {
        Some(slug) => RentalService::first_where(RentalService::slug.eq(slug))
            .await?
            .map(|s| (s.name_hi, s.name_en))
            .unwrap_or_else(|| ("मशीन".into(), "Machine".into())),
        None => ("मशीन".into(), "Machine".into()),
    };
    let field_name = match field_id {
        Some(id) => Field::find(id).await?.map(|f| f.name).unwrap_or_else(|| "खेत".into()),
        None => "खेत".into(),
    };
    let date_str = preferred_date.map(|d| d.to_string()).unwrap_or_default();
    let crop_str = crop.unwrap_or("Soybean");

    let hi = format!(
        "कृपया पुष्टि करें: {farmer_name} जी के '{field_name}' खेत में {crop_str} फसल के लिए {svc_hi}, तारीख {date_str}। क्या मैं बुकिंग पक्की कर दूँ? (हाँ / नहीं बोलें)"
    );
    let en = format!(
        "Please confirm: {svc_en} for {farmer_name} on '{field_name}' ({crop_str}) for {date_str}. Say Yes to book."
    );
    Ok((hi, en, true))
}

fn normalize_phone(raw: &str) -> String {
    let digits: String = raw.chars().filter(char::is_ascii_digit).collect();
    if digits.len() > 10 {
        digits[digits.len() - 10..].to_string()
    } else {
        digits
    }
}
