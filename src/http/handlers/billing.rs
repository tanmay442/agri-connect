use laravel::inertia::{self, Page, props};
use laravel::model::{create, update};
use laravel::prelude::*;
use laravel::str;
use laravel::time::civil::Date;
use serde_json::json;

use crate::actions::dharti;
use crate::models::{Bill, BillAdjustment, Farmer, KhataPayment, User, UserRole, build_upi_uri};

#[laravel::input]
#[validate(authenticated)]
pub struct SendBillInput {
    #[validate(required, one_of(["cash", "upi", "khata"]))]
    pub payment_mode: String,
    pub promised_pay_date: Option<Date>,
}

#[laravel::input]
#[validate(authenticated)]
pub struct RecordPaymentInput {
    pub amount_paise: i64,
    #[validate(required, one_of(["cash", "upi"]))]
    pub method: String,
    pub reference: Option<String>,
}

#[laravel::input]
#[validate(authenticated)]
pub struct AddAdjustmentInput {
    pub delta_paise: i64,
    #[validate(required, max_length(300))]
    pub reason: String,
}

pub async fn index(Authenticated(user): Authenticated<User>) -> laravel::Result<Page> {
    dharti::ensure_seed_data().await?;

    let sarpanch_vid = dharti::sarpanch_village_id(&user).await?;

    let bills = if user.role == UserRole::Farmer {
        let my_farmer = Farmer::first_where(Farmer::user_id.eq(user.id) & Farmer::deleted_at.is_null()).await?;
        if let Some(f) = my_farmer {
            Bill::query()
                .filter(Bill::farmer_id.eq(f.id) & Bill::deleted_at.is_null())
                .with((Bill::farmer, Bill::booking, Bill::adjustments, Bill::payments))
                .order_by(Bill::created_at.desc())
                .get()
                .await?
        } else {
            Vec::new()
        }
    } else if let Some(vid) = sarpanch_vid {
        let village_farmer_ids: Vec<u64> = Farmer::query()
            .filter(Farmer::village_id.eq(Some(vid)) & Farmer::deleted_at.is_null())
            .get()
            .await?
            .into_iter()
            .map(|f| f.id)
            .collect();
        Bill::query()
            .filter(Bill::deleted_at.is_null())
            .with((Bill::farmer, Bill::booking, Bill::adjustments, Bill::payments))
            .order_by(Bill::created_at.desc())
            .get()
            .await?
            .into_iter()
            .filter(|b| village_farmer_ids.contains(&b.farmer_id))
            .take(40)
            .collect()
    } else {
        Bill::query()
            .filter(Bill::deleted_at.is_null())
            .with((Bill::farmer, Bill::booking, Bill::adjustments, Bill::payments))
            .order_by(Bill::created_at.desc())
            .limit(40)
            .get()
            .await?
    };

    let total_billed_paise: i64 = bills.iter().map(|b| b.total_paise).sum();
    let total_collected_paise: i64 = bills.iter().map(|b| b.paid_paise).sum();
    let total_outstanding_paise = (total_billed_paise - total_collected_paise).max(0);

    Ok(inertia::render(
        "Billing/Index",
        props! {
            bills,
            summary => json!({
                "total_billed_paise": total_billed_paise,
                "total_collected_paise": total_collected_paise,
                "total_outstanding_paise": total_outstanding_paise,
            }),
        },
    ))
}

pub async fn send_bill(
    Authenticated(user): Authenticated<User>,
    mut bill: Bill,
    Valid(input): Valid<SendBillInput>,
) -> laravel::Result<Redirect> {
    if !user.role.can_schedule() {
        return Err(laravel::abort(403));
    }

    let remaining = (bill.total_paise - bill.paid_paise).max(0);
    let upi_uri = build_upi_uri(remaining, &bill.bill_number);
    let next_status = if remaining == 0 {
        "paid"
    } else if bill.paid_paise > 0 {
        "partial"
    } else {
        "sent"
    };

    if bill.status == next_status
        && bill.payment_mode == input.payment_mode
        && bill.promised_pay_date == input.promised_pay_date
        && bill.sent_at.is_some()
    {
        return Ok(redirect!(index));
    }

    update!(bill {
        status: next_status,
        payment_mode: &input.payment_mode,
        promised_pay_date: input.promised_pay_date,
        upi_uri: Some(&upi_uri),
        sent_at: bill.sent_at.or_else(|| Some(laravel::now().into())),
    })
    .await?;

    dharti::record_audit(
        Some(user.id),
        "user",
        "bill.sent",
        "bill",
        bill.id.to_string(),
        format!("Sent {} ({})", bill.bill_number, input.payment_mode),
        None,
        None,
        Some(json!({ "payment_mode": input.payment_mode, "promised_pay_date": input.promised_pay_date })),
    )
    .await?;

    let _ = inertia::flash("toast", format!("Bill {} sent", bill.bill_number));
    Ok(redirect!(index))
}

pub async fn record_payment(
    Authenticated(user): Authenticated<User>,
    mut bill: Bill,
    Valid(input): Valid<RecordPaymentInput>,
) -> laravel::Result<Redirect> {
    if !user.role.is_staff() {
        return Err(laravel::abort(403));
    }
    if input.amount_paise <= 0 {
        return Err(laravel::abort(422));
    }

    let amount = input.amount_paise;
    let trimmed_ref = input
        .reference
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string);

    // Idempotent payment: ignore duplicate reference for the same bill (e.g. double-submit or retry).
    if let Some(ref reference) = trimmed_ref
        && KhataPayment::first_where(KhataPayment::bill_id.eq(bill.id) & KhataPayment::reference.eq(reference))
            .await?
            .is_some()
    {
        return Ok(redirect!(index));
    }
    let old_paid = bill.paid_paise;
    let new_paid = old_paid + amount;
    let remaining = (bill.total_paise - new_paid).max(0);
    let next_status = if remaining == 0 { "paid" } else { "partial" };
    let upi_uri = build_upi_uri(remaining, &bill.bill_number);

    create!(KhataPayment {
        ulid: str::ulid(),
        bill_id: bill.id,
        farmer_id: bill.farmer_id,
        amount_paise: amount,
        method: &input.method,
        reference: trimmed_ref.as_deref(),
        recorded_by_user_id: user.id,
        paid_at: laravel::now(),
    })
    .await?;

    update!(bill {
        paid_paise: new_paid,
        status: next_status,
        upi_uri: Some(&upi_uri),
    })
    .await?;

    if let Some(mut farmer) = Farmer::find(bill.farmer_id).await? {
        let next_dues = (farmer.dues_paise - amount).max(0);
        update!(farmer { dues_paise: next_dues }).await?;
    }

    dharti::record_audit(
        Some(user.id),
        "user",
        "payment.recorded",
        "bill",
        bill.id.to_string(),
        format!(
            "Recorded ₹{:.2} ({}) on {}",
            amount as f64 / 100.0,
            input.method,
            bill.bill_number
        ),
        input.reference,
        Some(json!({ "paid_paise": old_paid })),
        Some(json!({ "paid_paise": new_paid, "status": next_status })),
    )
    .await?;

    let _ = inertia::flash("toast", format!("Payment recorded ({})", bill.bill_number));
    Ok(redirect!(index))
}

/// Sent bills are never overwritten directly; corrections append an immutable adjustment line.
pub async fn add_adjustment(
    Authenticated(user): Authenticated<User>,
    mut bill: Bill,
    Valid(input): Valid<AddAdjustmentInput>,
) -> laravel::Result<Redirect> {
    if !user.role.can_schedule() {
        return Err(laravel::abort(403));
    }

    // Idempotent adjustment: ignore duplicate identical adjustment line on the same bill.
    if BillAdjustment::first_where(
        BillAdjustment::bill_id.eq(bill.id)
            & BillAdjustment::delta_paise.eq(input.delta_paise)
            & BillAdjustment::reason.eq(&input.reason),
    )
    .await?
    .is_some()
    {
        return Ok(redirect!(index));
    }

    let old_total = bill.total_paise;
    let next_adjustments = bill.adjustments_paise + input.delta_paise;
    let next_total = (bill.subtotal_paise + bill.gst_paise + next_adjustments).max(0);
    let remaining = (next_total - bill.paid_paise).max(0);
    let next_status: String = if remaining == 0 {
        "paid".to_string()
    } else if bill.paid_paise > 0 {
        "partial".to_string()
    } else {
        bill.status.clone()
    };
    let upi_uri = build_upi_uri(remaining, &bill.bill_number);

    create!(BillAdjustment {
        ulid: str::ulid(),
        bill_id: bill.id,
        delta_paise: input.delta_paise,
        reason: &input.reason,
        created_by_user_id: user.id,
    })
    .await?;

    update!(bill {
        adjustments_paise: next_adjustments,
        total_paise: next_total,
        status: &next_status,
        upi_uri: Some(&upi_uri),
    })
    .await?;

    if let Some(mut farmer) = Farmer::find(bill.farmer_id).await? {
        let next_dues = (farmer.dues_paise + (next_total - old_total)).max(0);
        update!(farmer { dues_paise: next_dues }).await?;
    }

    dharti::record_audit(
        Some(user.id),
        "user",
        "bill.adjustment_added",
        "bill",
        bill.id.to_string(),
        format!(
            "Added adjustment of ₹{:.2} to {}",
            input.delta_paise as f64 / 100.0,
            bill.bill_number
        ),
        Some(input.reason),
        Some(json!({ "total_paise": old_total })),
        Some(json!({ "total_paise": next_total })),
    )
    .await?;

    let _ = inertia::flash("toast", format!("Correction line added to bill {}", bill.bill_number));
    Ok(redirect!(index))
}

/// 1-tap Khata payment reminder (in-app notification + Telegram if farmer is linked).
pub async fn send_reminder(
    Authenticated(user): Authenticated<User>,
    bill: Bill,
) -> laravel::Result<Redirect> {
    if !user.role.can_schedule() {
        return Err(laravel::abort(403));
    }

    let remaining = (bill.total_paise - bill.paid_paise).max(0);
    if remaining == 0 {
        let _ = inertia::flash("toast", format!("Bill {} is already fully paid.", bill.bill_number));
        return Ok(redirect!(index));
    }

    let farmer = Farmer::find(bill.farmer_id).await?;
    let farmer_name = farmer
        .as_ref()
        .map(|f| f.name.as_str())
        .unwrap_or("Kisan");
    let due_rupees = remaining / 100;
    let promised = bill
        .promised_pay_date
        .map(|d| format!(" (promised date: {d})"))
        .unwrap_or_default();

    let reminder_hi = format!(
        "नमस्ते {farmer_name} जी, धरती एग्री रेंटल्स बिल {} में ₹{due_rupees} बकाया है (0% GST)। कृपया नकद या UPI QR से भुगतान करें।",
        bill.bill_number
    );

    if let Some(ref f) = farmer {
        let _ = dharti::notify(
            f.user_id,
            None,
            "billing",
            format!("Payment reminder: {} (₹{due_rupees} due)", bill.bill_number),
            &reminder_hi,
            Some("/billing"),
        )
        .await;

        if let (Some(chat_id), Ok(token)) = (f.telegram_chat_id, std::env::var("TELEGRAM_BOT_TOKEN"))
            && !token.trim().is_empty()
            && let Ok(client) = reqwest::Client::builder()
                .timeout(std::time::Duration::from_secs(6))
                .build()
        {
            let _ = client
                .post(format!("https://api.telegram.org/bot{}/sendMessage", token.trim()))
                .json(&json!({ "chat_id": chat_id, "text": reminder_hi }))
                .send()
                .await;
        }
    }

    dharti::record_audit(
        Some(user.id),
        "user",
        "bill.reminder_sent",
        "bill",
        bill.id.to_string(),
        format!(
            "Sent Khata payment reminder to {farmer_name} for {} (₹{due_rupees} due){promised}",
            bill.bill_number
        ),
        None,
        None,
        Some(json!({ "remaining_paise": remaining })),
    )
    .await?;

    let _ = inertia::flash(
        "toast",
        format!("Payment reminder sent to {farmer_name} for {} (₹{due_rupees} due)", bill.bill_number),
    );
    Ok(redirect!(index))
}
