use laravel::config::Section;

#[derive(Debug, Clone, Section)]
pub struct Sentry {
    #[env("SENTRY_DSN")]
    pub dsn: Option<String>,
}

#[derive(Debug, Clone, Section)]
pub struct Google {
    #[env("GOOGLE_CLIENT_ID")]
    pub client_id: Option<String>,
    #[env("GOOGLE_CLIENT_SECRET")]
    pub client_secret: Option<String>,
}

#[derive(Debug, Clone, Section)]
pub struct Admins {
    /// Comma-separated emails that are always workspace administrators.
    #[env("ADMIN_EMAILS")]
    pub emails: Option<String>,
}
