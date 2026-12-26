use laravel::config::Env;
use laravel::config::ai::{Ai, OpenAiCompatible};
use laravel::foundation::ApplicationBuilder;
use laravel::{Application, inertia, model};

use crate::http::middleware::HandleInertiaRequests;
use crate::models::User;
use crate::routes;

laravel::db::migrations!(fn migrations = "database/migrations");

pub fn configure() -> ApplicationBuilder {
    Application::configure()
        .with_migrations(migrations())
        .with_schema(laravel::db::schema!("database/schema"))
        .with_config(|config, env| {
            config.set(ai(env));
        })
        .with_auth(|auth, _| {
            auth.session::<model::Users<User>>();
        })
        .with_routing(|routing, _| {
            routing
                .web(routes::web::routes)
                .api(routes::api::routes)
                .channels(routes::channels::routes)
                .health("/up");
        })
        .with_middleware(|middleware, _| {
            middleware.web(|web| {
                web.append(inertia::middleware(HandleInertiaRequests));
            });
        })
}

pub fn create() -> Application {
    configure().create()
}

fn ai(env: &Env) -> Ai {
    let mut ai = Ai::from_env(env);

    let Some(base_url) = env.get::<String>("AI_BASE_URL") else {
        return ai;
    };

    let mut provider = OpenAiCompatible::new(base_url)
        .api_key(env.get::<String>("AI_API_KEY").unwrap_or_default())
        .default_model(env.get::<String>("AI_MODEL").unwrap_or_default());

    if let Some(model) = env.get::<String>("AI_CHEAPEST_MODEL") {
        provider = provider.cheapest_model(model);
    }
    if let Some(model) = env.get::<String>("AI_SMARTEST_MODEL") {
        provider = provider.smartest_model(model);
    }

    ai.add_provider("custom", provider);
    ai
}
