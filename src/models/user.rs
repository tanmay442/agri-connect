use laravel::auth::social::Provider;
use laravel::auth::{Authenticatable, RememberToken};
use laravel::hash::PasswordHash;
use laravel::model::{Faker, IntoCreate, create, factory, model};
use laravel::prelude::*;
use laravel::time::Timestamp;
use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize, Enum)]
#[serde(rename_all = "snake_case")]
pub enum UserRole {
    Farmer,
    Sarpanch,
    Manager,
    Operator,
    Mechanic,
    Owner,
}

impl UserRole {
    pub fn is_staff(self) -> bool {
        matches!(self, Self::Manager | Self::Operator | Self::Mechanic | Self::Owner)
    }

    pub fn can_schedule(self) -> bool {
        matches!(self, Self::Manager | Self::Owner)
    }

    pub fn can_override_queue(self) -> bool {
        matches!(self, Self::Owner)
    }
}

#[model]
#[derive(Authenticatable)]
pub struct User {
    pub id: u64,
    pub name: String,
    pub email: String,
    pub email_verified_at: Option<Timestamp>,
    #[serde(skip)]
    pub password: Option<PasswordHash>,
    #[serde(skip)]
    pub remember_token: Option<RememberToken>,
    pub provider: Option<Provider>,
    pub provider_id: Option<String>,
    pub avatar: Option<String>,
    pub phone: Option<String>,
    #[default]
    pub role: UserRole,
    #[default]
    pub preferred_lang: String,
    #[serde(skip)]
    pub otp_code: Option<String>,
    #[serde(skip)]
    pub otp_expires_at: Option<Timestamp>,
    pub last_seen_at: Option<Timestamp>,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
    pub deleted_at: Option<Timestamp>,
}

#[factory(User)]
pub struct UserFactory;

impl UserFactory {
    fn definition(fake: &mut Faker) -> impl IntoCreate<User> {
        create!(User {
            name: fake.name(),
            email: fake.unique().email(),
            email_verified_at: laravel::now(),
            password: "password",
            role: UserRole::Farmer,
            preferred_lang: "hi",
        })
    }

    pub fn role(self, role: UserRole) -> Self {
        self.state(move |user, _| user.role(role))
    }
}
