pub async fn seed() -> laravel::Result<()> {
    crate::actions::dharti::ensure_seed_data().await
}
