use laravel::inertia::{self, Page, props};
use laravel::model::{create, update};
use laravel::prelude::*;
use laravel::str;
use laravel::time::civil::Date;
use serde_json::json;

use crate::actions::dharti;
use crate::models::{Farmer, Machine, ToolLoan, User};

#[laravel::input]
#[validate(authenticated)]
pub struct CheckoutToolInput {
    pub machine_id: u64,
    pub farmer_id: u64,
    pub due_date: Date,
    pub condition_out: Option<String>,
    pub checkout_photo_url: Option<String>,
}

#[laravel::input]
#[validate(authenticated)]
pub struct CheckinToolInput {
    pub condition_in: Option<String>,
    pub checkin_photo_url: Option<String>,
    pub late_days: Option<i32>,
    pub damage_deduction_paise: Option<i64>,
}

pub async fn index(Authenticated(user): Authenticated<User>) -> laravel::Result<Page> {
    if !user.role.is_staff() {
        return Err(laravel::abort(403));
    }
    dharti::ensure_seed_data().await?;

    let tools = Machine::query()
        .filter(Machine::category.eq("small_tool") & Machine::deleted_at.is_null())
        .order_by(Machine::code.asc())
        .get()
        .await?;

    let farmers = Farmer::query()
        .filter(Farmer::deleted_at.is_null())
        .order_by(Farmer::name.asc())
        .get()
        .await?;

    let loans = ToolLoan::query()
        .with((ToolLoan::machine, ToolLoan::farmer))
        .order_by(ToolLoan::created_at.desc())
        .limit(30)
        .get()
        .await?;

    Ok(inertia::render(
        "Tools/Index",
        props! {
            tools,
            farmers,
            loans,
        },
    ))
}

pub async fn checkout(
    Authenticated(user): Authenticated<User>,
    Valid(input): Valid<CheckoutToolInput>,
) -> laravel::Result<Redirect> {
    if !user.role.is_staff() {
        return Err(laravel::abort(403));
    }

    // Idempotent guard: if this tool already has an active loan, do not double-checkout.
    if ToolLoan::first_where(ToolLoan::machine_id.eq(input.machine_id) & ToolLoan::status.eq("active"))
        .await?
        .is_some()
    {
        let _ = inertia::flash("toast", "This tool is already loaned out to a farmer.");
        return Ok(redirect!(index));
    }

    let mut tool = Machine::find_or_fail(input.machine_id).await?;
    if tool.category != "small_tool" {
        return Err(laravel::abort(422));
    }
    let farmer = Farmer::find_or_fail(input.farmer_id).await?;

    let loan = create!(ToolLoan {
        ulid: str::ulid(),
        machine_id: tool.id,
        farmer_id: farmer.id,
        daily_rate_paise: 30_000i64,
        deposit_paise: 100_000i64,
        due_date: input.due_date,
        condition_out: input.condition_out.as_deref().unwrap_or("good"),
        checkout_photo_url: input.checkout_photo_url.as_deref(),
        status: "active",
        checked_out_by: user.id,
        checked_out_at: laravel::now(),
    })
    .await?;

    update!(tool { status: "on_loan" }).await?;

    dharti::record_audit(
        Some(user.id),
        "user",
        "tool.checked_out",
        "tool_loan",
        loan.id.to_string(),
        format!(
            "Checked out {} to {} (₹300/day, ₹1,000 deposit, due {})",
            tool.code, farmer.name, input.due_date
        ),
        None,
        None,
        Some(json!({ "deposit_paise": loan.deposit_paise, "due_date": input.due_date.to_string() })),
    )
    .await?;

    let _ = inertia::flash(
        "toast",
        format!("{} issued to {} (₹1,000 deposit collected)", tool.code, farmer.name),
    );
    Ok(redirect!(index))
}

/// Idempotent check-in: calculates automatic late fees (₹300/day), damage deduction, and deposit refund.
pub async fn checkin(
    Authenticated(user): Authenticated<User>,
    mut tool_loan: ToolLoan,
    Valid(input): Valid<CheckinToolInput>,
) -> laravel::Result<Redirect> {
    if !user.role.is_staff() {
        return Err(laravel::abort(403));
    }
    if tool_loan.status == "returned" {
        return Ok(redirect!(index));
    }

    let late_days = input.late_days.unwrap_or(0).max(0);
    let late_fee_paise = (late_days as i64) * tool_loan.daily_rate_paise;
    let damage_deduction_paise = input.damage_deduction_paise.unwrap_or(0).max(0);
    let refund_paise = (tool_loan.deposit_paise - late_fee_paise - damage_deduction_paise).max(0);

    update!(tool_loan {
        condition_in: input.condition_in.as_deref().or(Some("good")),
        checkin_photo_url: input.checkin_photo_url.as_deref(),
        late_days,
        late_fee_paise,
        damage_deduction_paise,
        refund_paise,
        status: "returned",
        checked_in_by: Some(user.id),
        checked_in_at: Some(laravel::now()),
    })
    .await?;

    if let Some(mut tool) = Machine::find(tool_loan.machine_id).await? {
        update!(tool { status: "available" }).await?;
    }

    dharti::record_audit(
        Some(user.id),
        "user",
        "tool.checked_in",
        "tool_loan",
        tool_loan.id.to_string(),
        format!(
            "Checked in tool loan #{} (late {}d = ₹{:.0}, damage ₹{:.0}, refund ₹{:.0})",
            tool_loan.id,
            late_days,
            late_fee_paise as f64 / 100.0,
            damage_deduction_paise as f64 / 100.0,
            refund_paise as f64 / 100.0
        ),
        input.condition_in,
        None,
        Some(json!({ "late_fee_paise": late_fee_paise, "refund_paise": refund_paise })),
    )
    .await?;

    let _ = inertia::flash(
        "toast",
        format!("Tool returned — deposit refund ₹{:.0}", refund_paise as f64 / 100.0),
    );
    Ok(redirect!(index))
}
