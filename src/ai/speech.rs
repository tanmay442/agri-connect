use serde::{Deserialize, Serialize};
use serde_json::json;

/// Extracted structured slots from a farmer's Hindi/Hinglish/English speech or text turn.
#[derive(Clone, Debug, Default, Serialize, Deserialize)]
pub struct ExtractedSlots {
    pub intent: String, // "book" | "check_turn" | "check_dues" | "confirm_yes" | "confirm_no" | "unclear"
    pub service_slug: Option<String>,
    pub date_iso: Option<String>, // YYYY-MM-DD
    pub crop: Option<String>,
    pub field_hint: Option<String>,
    pub farmer_hint: Option<String>,
    pub transcript: Option<String>,
}

/// Swappable speech & NLU provider interface (Gemini free tier by default, rule-based fallback offline).
pub trait SpeechProvider: Send + Sync {
    fn provider_name(&self) -> &'static str;
    fn extract_from_text<'a>(
        &'a self,
        text: &'a str,
        today_iso: &'a str,
    ) -> std::pin::Pin<Box<dyn std::future::Future<Output = ExtractedSlots> + Send + 'a>>;
}

pub struct GeminiSpeechProvider {
    api_key: String,
}

impl GeminiSpeechProvider {
    pub fn from_env() -> Option<Self> {
        let key = std::env::var("GEMINI_API_KEY").ok()?;
        let trimmed = key.trim().to_string();
        if trimmed.is_empty() {
            None
        } else {
            Some(Self { api_key: trimmed })
        }
    }

    pub async fn transcribe_audio_base64(&self, audio_b64: &str, mime_type: &str) -> Option<String> {
        let url = format!(
            "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key={}",
            self.api_key
        );
        let body = json!({
            "contents": [{
                "parts": [
                    { "text": "Transcribe this Indian farmer's Hindi/Hinglish/English voice note cleanly in plain text. Return ONLY the transcript." },
                    { "inline_data": { "mime_type": mime_type, "data": audio_b64 } }
                ]
            }]
        });

        let client = reqwest::Client::builder()
            .timeout(std::time::Duration::from_secs(12))
            .build()
            .ok()?;
        let resp = client.post(url).json(&body).send().await.ok()?;
        if !resp.status().is_success() {
            return None;
        }
        let val: serde_json::Value = resp.json().await.ok()?;
        val["candidates"][0]["content"]["parts"][0]["text"]
            .as_str()
            .map(|s| s.trim().to_string())
    }
}

impl SpeechProvider for GeminiSpeechProvider {
    fn provider_name(&self) -> &'static str {
        "gemini-2.0-flash"
    }

    fn extract_from_text<'a>(
        &'a self,
        text: &'a str,
        today_iso: &'a str,
    ) -> std::pin::Pin<Box<dyn std::future::Future<Output = ExtractedSlots> + Send + 'a>> {
        Box::pin(async move {
            let url = format!(
                "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key={}",
                self.api_key
            );
            let prompt = format!(
                "You extract booking slots for Dharti Agri Rentals (Indore, India). Today is {today_iso}.\n\
                 Return ONLY valid JSON with keys: intent, service_slug, date_iso, crop, field_hint, farmer_hint.\n\
                 - intent: one of \"book\", \"check_turn\", \"check_dues\", \"confirm_yes\", \"confirm_no\", \"unclear\"\n\
                 - service_slug: one of null, \"tractor_rotavator\", \"seed_drill\", \"combine_harvester\", \"straw_reaper\", \"sprayer\", \"water_pump\"\n\
                 - date_iso: YYYY-MM-DD or null (resolve 'kal'/'tomorrow' = today+1, 'parso' = today+2, 'aaj'/'today' = today)\n\
                 - crop: e.g. \"Soybean\", \"Wheat\", \"Gram\", \"Onion\", or null\n\
                 - field_hint: field name if mentioned, else null\n\
                 - farmer_hint: farmer name if mentioned, else null\n\
                 Farmer said: {text}"
            );

            let client = match reqwest::Client::builder()
                .timeout(std::time::Duration::from_secs(8))
                .build()
            {
                Ok(c) => c,
                Err(_) => return RuleBasedSpeechProvider.extract_from_text(text, today_iso).await,
            };

            let resp = client
                .post(url)
                .json(&json!({
                    "contents": [{ "parts": [{ "text": prompt }] }],
                    "generationConfig": { "responseMimeType": "application/json" }
                }))
                .send()
                .await;

            if let Ok(r) = resp
                && r.status().is_success()
                && let Ok(val) = r.json::<serde_json::Value>().await
                && let Some(raw_json) = val["candidates"][0]["content"]["parts"][0]["text"].as_str()
                && let Ok(mut parsed) = serde_json::from_str::<ExtractedSlots>(raw_json.trim())
            {
                parsed.transcript = Some(text.to_string());
                return parsed;
            }

            RuleBasedSpeechProvider.extract_from_text(text, today_iso).await
        })
    }
}

pub struct RuleBasedSpeechProvider;

impl SpeechProvider for RuleBasedSpeechProvider {
    fn provider_name(&self) -> &'static str {
        "rule-based-fallback"
    }

    fn extract_from_text<'a>(
        &'a self,
        text: &'a str,
        today_iso: &'a str,
    ) -> std::pin::Pin<Box<dyn std::future::Future<Output = ExtractedSlots> + Send + 'a>> {
        Box::pin(async move {
            let lower = text.to_lowercase();
            let mut slots = ExtractedSlots {
                transcript: Some(text.to_string()),
                ..Default::default()
            };

            if [
                "हाँ",
                "हां",
                "haan",
                "han",
                "yes",
                "ji",
                "जी",
                "पक्का",
                "confirm",
                "ok",
                "ठीक",
            ]
            .iter()
            .any(|w| lower.trim() == *w || lower.contains(&format!(" {w}")) || lower.starts_with(w))
                && lower.len() < 32
            {
                slots.intent = "confirm_yes".to_string();
                return slots;
            }
            if ["नहीं", "ना", "nahi", "no", "cancel", "रद्द"]
                .iter()
                .any(|w| lower.trim() == *w || lower.starts_with(w))
                && lower.len() < 32
            {
                slots.intent = "confirm_no".to_string();
                return slots;
            }

            if ["बकाया", "खाता", "dues", "udhar", "उधार", "पैसा", "bill", "हिसाब"]
                .iter()
                .any(|w| lower.contains(w))
            {
                slots.intent = "check_dues".to_string();
                return slots;
            }
            if ["नंबर", "कब", "turn", "queue", "कतार", "स्थिति", "status"]
                .iter()
                .any(|w| lower.contains(w))
            {
                slots.intent = "check_turn".to_string();
                return slots;
            }

            // Service matching
            if lower.contains("ट्रैक्टर")
                || lower.contains("tractor")
                || lower.contains("rotavator")
                || lower.contains("रोटावेटर")
            {
                slots.service_slug = Some("tractor_rotavator".to_string());
            } else if lower.contains("सीड")
                || lower.contains("seed")
                || lower.contains("बुवाई")
                || lower.contains("drill")
            {
                slots.service_slug = Some("seed_drill".to_string());
            } else if lower.contains("हार्वेस्टर")
                || lower.contains("harvester")
                || lower.contains("कंबाइन")
                || lower.contains("combine")
            {
                slots.service_slug = Some("combine_harvester".to_string());
            } else if lower.contains("रीपर")
                || lower.contains("reaper")
                || lower.contains("भूसा")
                || lower.contains("straw")
            {
                slots.service_slug = Some("straw_reaper".to_string());
            } else if lower.contains("स्प्रेयर") || lower.contains("sprayer") || lower.contains("दवाई")
            {
                slots.service_slug = Some("sprayer".to_string());
            } else if lower.contains("पंप") || lower.contains("pump") || lower.contains("पानी") {
                slots.service_slug = Some("water_pump".to_string());
            }

            // Crop matching
            if lower.contains("सोयाबीन") || lower.contains("soybean") || lower.contains("soya") {
                slots.crop = Some("Soybean".to_string());
            } else if lower.contains("गेहूं") || lower.contains("गेहूँ") || lower.contains("wheat") || lower.contains("gehu")
            {
                slots.crop = Some("Wheat".to_string());
            } else if lower.contains("चना") || lower.contains("gram") || lower.contains("chana") {
                slots.crop = Some("Gram".to_string());
            } else if lower.contains("प्याज") || lower.contains("onion") || lower.contains("pyaj") {
                slots.crop = Some("Onion".to_string());
            }

            // Date matching
            if let Ok(today) = today_iso.parse::<laravel::time::civil::Date>() {
                if lower.contains("परसों") || lower.contains("parso") {
                    if let Ok(d) = today.tomorrow().and_then(|d| d.tomorrow()) {
                        slots.date_iso = Some(d.to_string());
                    }
                } else if lower.contains("कल") || lower.contains("kal") || lower.contains("tomorrow") {
                    if let Ok(d) = today.tomorrow() {
                        slots.date_iso = Some(d.to_string());
                    }
                } else if lower.contains("आज") || lower.contains("aaj") || lower.contains("today") {
                    slots.date_iso = Some(today.to_string());
                } else {
                    // Look for YYYY-MM-DD token
                    for tok in lower.split_whitespace() {
                        if tok.len() == 10 && tok.parse::<laravel::time::civil::Date>().is_ok() {
                            slots.date_iso = Some(tok.to_string());
                            break;
                        }
                    }
                }
            }

            // Field hint
            if lower.contains("तालाब") || lower.contains("pond") {
                slots.field_hint = Some("Talab".to_string());
            } else if lower.contains("नहर") || lower.contains("canal") {
                slots.field_hint = Some("Nahar".to_string());
            } else if lower.contains("बड़ा") || lower.contains("bada") || lower.contains("main") {
                slots.field_hint = Some("Main".to_string());
            }

            let found_any = slots.service_slug.is_some()
                || slots.crop.is_some()
                || slots.date_iso.is_some()
                || slots.field_hint.is_some();
            slots.intent = if found_any {
                "book".to_string()
            } else {
                "unclear".to_string()
            };
            slots
        })
    }
}

pub fn active_speech_provider() -> Box<dyn SpeechProvider> {
    if let Some(gemini) = GeminiSpeechProvider::from_env() {
        Box::new(gemini)
    } else {
        Box::new(RuleBasedSpeechProvider)
    }
}
