use laravel::auth::Auth;
use laravel::auth::social::{self, Provider};
use laravel::inertia::{self, Page, props};
use laravel::model::{create, update};
use laravel::prelude::*;
use laravel::str;
use serde_json::json;

use crate::actions::dharti;
use crate::http::handlers::home;
use crate::models::{DEFAULT_BIGHA_SQ_FT, Farmer, Field, User, UserRole, Village, area_to_sq_m};

#[laravel::input]
#[validate(anyone)]
pub struct SendOtpInput {
    #[validate(required, max_length(20))]
    pub phone: String,
}

#[laravel::input]
#[validate(anyone)]
pub struct VerifyOtpInput {
    #[validate(required, max_length(20))]
    pub phone: String,
    #[validate(required, max_length(12))]
    pub otp: String,
    pub name: Option<String>,
    pub village_id: Option<u64>,
    pub other_village_name: Option<String>,
    pub first_field_name: Option<String>,
    pub first_field_area: Option<f64>,
    pub first_field_unit: Option<String>,
    pub lat: Option<f64>,
    pub lng: Option<f64>,
    pub pin_source: Option<String>,
}

#[laravel::input]
#[validate(anyone)]
pub struct DemoLoginInput {
    #[validate(required, one_of(["farmer", "sarpanch", "manager", "operator", "mechanic", "owner"]))]
    pub role: String,
}

#[laravel::auth::page(login)]
pub async fn show_login() -> laravel::Result<Page> {
    dharti::ensure_seed_data().await?;
    let villages = Village::query()
        .filter(Village::deleted_at.is_null())
        .order_by(Village::name.asc())
        .get()
        .await?;

    Ok(inertia::render("Auth/Login", props! { villages }))
}

pub async fn send_otp(Valid(input): Valid<SendOtpInput>) -> laravel::Result<Response> {
    let phone = normalize_phone(&input.phone);
    let existing_farmer = Farmer::query()
        .filter(Farmer::phone.eq(&phone) & Farmer::deleted_at.is_null())
        .with((Farmer::village, Farmer::fields))
        .first()
        .await?;

    // Simulated OTP for demo; real SMS gateway can be swapped behind this endpoint...
    Ok(Json(json!({
        "ok": true,
        "phone": phone,
        "demo_otp": "123456",
        "returning_farmer": existing_farmer,
    }))
    .into_response())
}

pub async fn verify_otp(auth: Auth<User>, Valid(input): Valid<VerifyOtpInput>) -> laravel::Result<Response> {
    if input.otp.trim() != "123456" {
        return Ok(Json(json!({ "error": "Invalid OTP. Use 123456 for demo." }))
            .with_status(422)
            .into_response());
    }

    let phone = normalize_phone(&input.phone);

    let mut farmer = Farmer::first_where(Farmer::phone.eq(&phone) & Farmer::deleted_at.is_null()).await?;

    let user = if let Some(existing_user) = User::first_where(User::phone.eq(&phone)).await? {
        existing_user
    } else {
        let display_name = farmer
            .as_ref()
            .map(|f| f.name.clone())
            .or_else(|| input.name.clone().filter(|s| !s.trim().is_empty()))
            .unwrap_or_else(|| format!("Kisan {}", &phone[phone.len().saturating_sub(4)..]));

        create!(User {
            name: &display_name,
            email: format!("farmer.{phone}@dharti.local"),
            email_verified_at: laravel::now(),
            phone: Some(&phone),
            role: UserRole::Farmer,
            preferred_lang: "hi",
            last_seen_at: laravel::now(),
        })
        .await?
    };

    if farmer.is_none() {
        let mut village_id = input.village_id;
        let mut bigha_sq_ft = DEFAULT_BIGHA_SQ_FT;
        let mut custom_village_name = None;

        if village_id.is_none()
            && let Some(other_name) = input
                .other_village_name
                .as_deref()
                .map(str::trim)
                .filter(|s| !s.is_empty())
        {
            // Unlisted village never blocks booking; flagged for manager review...
            let unverified = create!(Village {
                ulid: str::ulid(),
                name: other_name,
                distance_km: 15,
                travel_minutes: 30,
                bigha_sq_ft: DEFAULT_BIGHA_SQ_FT,
                is_verified: false,
            })
            .await?;
            village_id = Some(unverified.id);
            custom_village_name = Some(other_name.to_string());
        } else if let Some(vid) = village_id
            && let Some(v) = Village::find(vid).await?
        {
            bigha_sq_ft = v.bigha_sq_ft;
        }

        let created_farmer = create!(Farmer {
            ulid: str::ulid(),
            user_id: Some(user.id),
            name: &user.name,
            phone: &phone,
            village_id,
            custom_village_name: custom_village_name.as_deref(),
        })
        .await?;

        if let Some(area_val) = input.first_field_area
            && area_val > 0.0
        {
            let unit = input.first_field_unit.as_deref().unwrap_or("bigha");
            let field_name = input
                .first_field_name
                .as_deref()
                .filter(|s| !s.trim().is_empty())
                .unwrap_or("Main Field");
            let sq_m = area_to_sq_m(area_val, unit, bigha_sq_ft);

            create!(Field {
                ulid: str::ulid(),
                farmer_id: created_farmer.id,
                name: field_name,
                area_sq_m: sq_m,
                original_area_value: area_val,
                original_area_unit: unit,
                bigha_sq_ft_used: bigha_sq_ft,
                lat: input.lat,
                lng: input.lng,
                pin_source: input.pin_source.as_deref(),
            })
            .await?;
        }

        farmer = Some(created_farmer);
    } else if let Some(ref mut f) = farmer
        && f.user_id.is_none()
    {
        update!(f { user_id: Some(user.id) }).await?;
    }

    auth.login(&user).remember(true).await?;

    Ok(Json(json!({ "ok": true, "redirect": "/home", "farmer_id": farmer.map(|f| f.id) })).into_response())
}

pub async fn demo_login(auth: Auth<User>, Valid(input): Valid<DemoLoginInput>) -> laravel::Result<Redirect> {
    dharti::ensure_seed_data().await?;

    let (role, email, name, phone) = match input.role.as_str() {
        "sarpanch" => (
            UserRole::Sarpanch,
            "sarpanch@dharti.local",
            "Sarpanch Devendra",
            "9826000002",
        ),
        "manager" => (
            UserRole::Manager,
            "manager@dharti.local",
            "Manager Anil Sharma",
            "9826000003",
        ),
        "operator" => (
            UserRole::Operator,
            "operator@dharti.local",
            "Operator Ramesh Yadav",
            "9826011001",
        ),
        "mechanic" => (
            UserRole::Mechanic,
            "mechanic@dharti.local",
            "Mechanic Pappu Mistri",
            "9826000005",
        ),
        "owner" => (
            UserRole::Owner,
            "owner@dharti.local",
            "Owner Rajeshwari Patel",
            "9826000006",
        ),
        _ => (
            UserRole::Farmer,
            "farmer.9826090001@dharti.local",
            "Ramprasad Patidar",
            "9826090001",
        ),
    };

    let user = if let Some(existing) = User::first_where(User::email.eq(email)).await? {
        existing
    } else {
        create!(User {
            name,
            email,
            email_verified_at: laravel::now(),
            phone: Some(phone),
            role,
            preferred_lang: if matches!(role, UserRole::Farmer | UserRole::Operator) {
                "hi"
            } else {
                "en"
            },
            last_seen_at: laravel::now(),
        })
        .await?
    };

    if role == UserRole::Farmer
        && let Some(mut f) = Farmer::first_where(Farmer::phone.eq(phone)).await?
        && f.user_id.is_none()
    {
        update!(f { user_id: Some(user.id) }).await?;
    }

    auth.login(&user).remember(true).await?;

    Ok(redirect!(home::show))
}

pub async fn google_redirect(Params(provider): Params<Provider>) -> laravel::Result<Redirect> {
    social::provider(provider)
        .with([("prompt", "select_account")])
        .redirect()
}

pub async fn google_callback(Params(provider): Params<Provider>, auth: Auth<User>) -> laravel::Result<Redirect> {
    let profile = match social::user(provider).await {
        Ok(profile) => profile,
        Err(social::Error::Denied) => return Ok(redirect!(show_login)),
        Err(error) => return Err(error.into()),
    };

    let Some(email) = profile.verified_email().map(str::to_lowercase) else {
        return Ok(redirect!(show_login).with("status", "Could not verify your Google email."));
    };

    let user = if let Some(mut existing) = User::first_where(User::email.eq(&email)).await? {
        update!(existing {
            provider: &profile.provider,
            provider_id: &profile.id,
            avatar: &profile.avatar,
            last_seen_at: laravel::now(),
        })
        .await?;
        existing
    } else {
        create!(User {
            name: profile.name.as_deref().unwrap_or(&email),
            email: &email,
            email_verified_at: laravel::now(),
            provider: &profile.provider,
            provider_id: &profile.id,
            avatar: &profile.avatar,
            role: UserRole::Owner,
            preferred_lang: "en",
            last_seen_at: laravel::now(),
        })
        .await?
    };

    auth.login(&user).remember(true).await?;
    Ok(redirect!(home::show))
}

pub async fn logout(auth: Auth<User>) -> laravel::Result<Redirect> {
    auth.logout().await?;
    Ok(redirect!(show_login))
}

fn normalize_phone(raw: &str) -> String {
    let digits: String = raw.chars().filter(char::is_ascii_digit).collect();
    if digits.len() > 10 {
        digits[digits.len() - 10..].to_string()
    } else {
        digits
    }
}
