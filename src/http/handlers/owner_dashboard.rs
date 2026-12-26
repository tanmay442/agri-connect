use laravel::inertia::{self, Page, props};
use laravel::model::create;
use laravel::prelude::*;
use laravel::str;
use laravel::time::civil::Date;
use serde::Serialize;
use serde_json::json;

use crate::actions::dharti;
use crate::models::{Bill, Farmer, FieldJob, FinancialEntry, FuelLog, Machine, Operator, User};

#[laravel::query]
pub struct DashboardQuery {
    pub period: Option<String>,
}

#[derive(Serialize)]
struct MachineFinanceRow {
    code: String,
    name: String,
    category: String,
    income_paise: i64,
    cost_paise: i64,
    busy_hours: f64,
    idle_hours: f64,
}

#[derive(Serialize)]
struct VillageDueRow {
    village_name: String,
    farmers_with_dues: usize,
    dues_paise: i64,
}

#[derive(Serialize)]
struct OperatorPayRow {
    id: u64,
    name: String,
    phone: String,
    jobs_count: usize,
    total_hours: f64,
    wage_rate_paise: i64,
    payable_paise: i64,
    paid_entries_paise: i64,
}

#[laravel::input]
#[validate(authenticated)]
pub struct StoreFinancialEntryInput {
    #[validate(required, one_of(["operator_pay", "tractor_emi", "subsidy_claim", "other_expense"]))]
    pub entry_type: String,
    pub machine_id: Option<u64>,
    pub operator_id: Option<u64>,
    #[validate(required, max_length(160))]
    pub title: String,
    pub amount_paise: i64,
    pub subsidy_percent: Option<i32>,
    #[validate(required, one_of(["recorded", "pending", "approved", "received"]))]
    pub claim_status: String,
    pub entry_date: Date,
    pub notes: Option<String>,
}

pub async fn index(
    Authenticated(user): Authenticated<User>,
    Query(query): Query<DashboardQuery>,
) -> laravel::Result<Page> {
    if !user.role.can_override_queue() {
        return Err(laravel::abort(403));
    }
    dharti::ensure_seed_data().await?;
    dharti::ensure_finance_seed(user.id).await?;

    let period = match query.period.as_deref() {
        Some("today") => "today",
        Some("week") => "week",
        _ => "season",
    };

    let (summary, machine_rows, village_dues, operator_pay, entries, machines, operators) =
        build_financial_snapshot(period).await?;

    Ok(inertia::render(
        "Dashboard/Owner",
        props! {
            period,
            summary,
            machine_rows,
            village_dues,
            operator_pay,
            entries,
            machines,
            operators,
        },
    ))
}

pub async fn store_entry(
    Authenticated(user): Authenticated<User>,
    Valid(input): Valid<StoreFinancialEntryInput>,
) -> laravel::Result<Redirect> {
    if !user.role.can_override_queue() {
        return Err(laravel::abort(403));
    }
    if input.amount_paise <= 0 {
        return Err(laravel::abort(422));
    }

    // Idempotency guard against accidental duplicate submission of the exact same financial entry
    if FinancialEntry::first_where(
        FinancialEntry::entry_type.eq(&input.entry_type)
            & FinancialEntry::title.eq(&input.title)
            & FinancialEntry::entry_date.eq(input.entry_date)
            & FinancialEntry::amount_paise.eq(input.amount_paise),
    )
    .await?
    .is_some()
    {
        return Ok(redirect!(index));
    }

    let entry = create!(FinancialEntry {
        ulid: str::ulid(),
        entry_type: &input.entry_type,
        machine_id: input.machine_id,
        operator_id: input.operator_id,
        title: &input.title,
        amount_paise: input.amount_paise,
        subsidy_percent: input.subsidy_percent.map(|p| p.clamp(0, 100)),
        claim_status: &input.claim_status,
        entry_date: input.entry_date,
        notes: input.notes.as_deref(),
        recorded_by_user_id: user.id,
    })
    .await?;

    dharti::record_audit(
        Some(user.id),
        "user",
        "finance.entry_recorded",
        "financial_entry",
        entry.id.to_string(),
        format!(
            "Recorded {} ({}) ₹{:.2}",
            entry.entry_type,
            entry.title,
            entry.amount_paise as f64 / 100.0
        ),
        input.notes,
        None,
        Some(json!({ "amount_paise": entry.amount_paise, "claim_status": entry.claim_status })),
    )
    .await?;

    let _ = inertia::flash("toast", format!("Financial entry saved ({})", entry.title));
    Ok(redirect!(index))
}

pub async fn export_csv(
    Authenticated(user): Authenticated<User>,
    Query(query): Query<DashboardQuery>,
) -> laravel::Result<Response> {
    if !user.role.can_override_queue() {
        return Err(laravel::abort(403));
    }
    let period = query.period.as_deref().unwrap_or("season");
    let (_summary, machine_rows, village_dues, _operator_pay, entries, _machines, _operators) =
        build_financial_snapshot(period).await?;

    let mut csv = String::from("Section,CodeOrVillage,NameOrTitle,IncomeINR,CostOrDueINR,BusyHours,IdleHours,Status\n");
    for m in &machine_rows {
        csv.push_str(&format!(
            "Machine,{},\"{}\",{:.2},{:.2},{:.1},{:.1},{}\n",
            m.code,
            m.name.replace('"', "\"\""),
            m.income_paise as f64 / 100.0,
            m.cost_paise as f64 / 100.0,
            m.busy_hours,
            m.idle_hours,
            m.category
        ));
    }
    for v in &village_dues {
        csv.push_str(&format!(
            "VillageDue,\"{}\",\"{} farmers\",0.00,{:.2},0,0,outstanding\n",
            v.village_name.replace('"', "\"\""),
            v.farmers_with_dues,
            v.dues_paise as f64 / 100.0
        ));
    }
    for e in &entries {
        csv.push_str(&format!(
            "FinancialEntry,{},\"{}\",0.00,{:.2},0,0,{}\n",
            e.entry_type,
            e.title.replace('"', "\"\""),
            e.amount_paise as f64 / 100.0,
            e.claim_status
        ));
    }

    Ok(csv
        .with_header("Content-Type", "text/csv; charset=utf-8")
        .with_header(
            "Content-Disposition",
            "attachment; filename=\"dharti-owner-report.csv\"",
        )
        .into_response())
}

#[allow(clippy::type_complexity)]
async fn build_financial_snapshot(
    period: &str,
) -> laravel::Result<(
    serde_json::Value,
    Vec<MachineFinanceRow>,
    Vec<VillageDueRow>,
    Vec<OperatorPayRow>,
    Vec<FinancialEntry>,
    Vec<Machine>,
    Vec<Operator>,
)> {
    let period_capacity_hours = match period {
        "today" => 10.0,
        "week" => 60.0,
        _ => 240.0,
    };

    let machines = Machine::query()
        .filter(Machine::deleted_at.is_null())
        .order_by(Machine::code.asc())
        .get()
        .await?;
    let operators = Operator::query()
        .filter(Operator::active.eq(true) & Operator::deleted_at.is_null())
        .order_by(Operator::name.asc())
        .get()
        .await?;
    let bills = Bill::query().filter(Bill::deleted_at.is_null()).get().await?;
    let jobs = FieldJob::query().filter(FieldJob::deleted_at.is_null()).get().await?;
    let fuel_logs = FuelLog::query().get().await?;
    let entries = FinancialEntry::query()
        .with((FinancialEntry::machine, FinancialEntry::operator))
        .order_by(FinancialEntry::entry_date.desc())
        .get()
        .await?;
    let farmers = Farmer::query()
        .filter(Farmer::deleted_at.is_null())
        .with(Farmer::village)
        .get()
        .await?;

    let mut machine_rows = Vec::new();
    for m in &machines {
        let m_jobs: Vec<&FieldJob> = jobs.iter().filter(|j| j.machine_id == m.id).collect();
        let job_ids: Vec<u64> = m_jobs.iter().map(|j| j.id).collect();
        let income_paise: i64 = bills
            .iter()
            .filter(|b| b.field_job_id.is_some_and(|jid| job_ids.contains(&jid)))
            .map(|b| b.total_paise)
            .sum();
        let fuel_cost: i64 = fuel_logs
            .iter()
            .filter(|f| f.machine_id == m.id)
            .map(|f| f.cost_paise)
            .sum();
        let emi_cost: i64 = entries
            .iter()
            .filter(|e| e.machine_id == Some(m.id) && e.entry_type != "subsidy_claim")
            .map(|e| e.amount_paise)
            .sum();
        let busy_hours: f64 = m_jobs
            .iter()
            .map(|j| match (j.start_hour_meter, j.end_hour_meter) {
                (Some(s), Some(e)) => (e - s).max(0.5),
                _ => 2.0,
            })
            .sum();
        let idle_hours = (period_capacity_hours - busy_hours).max(0.0);

        machine_rows.push(MachineFinanceRow {
            code: m.code.clone(),
            name: m.name.clone(),
            category: m.category.clone(),
            income_paise,
            cost_paise: fuel_cost + emi_cost,
            busy_hours,
            idle_hours,
        });
    }

    let mut by_village: std::collections::BTreeMap<String, (usize, i64)> = std::collections::BTreeMap::new();
    for f in &farmers {
        if f.dues_paise > 0 {
            let vname = f
                .village
                .as_ref()
                .map(|v| v.name.clone())
                .or_else(|| f.custom_village_name.clone())
                .unwrap_or_else(|| "Unassigned".to_string());
            let entry = by_village.entry(vname).or_insert((0, 0));
            entry.0 += 1;
            entry.1 += f.dues_paise;
        }
    }
    let village_dues: Vec<VillageDueRow> = by_village
        .into_iter()
        .map(|(village_name, (farmers_with_dues, dues_paise))| VillageDueRow {
            village_name,
            farmers_with_dues,
            dues_paise,
        })
        .collect();

    let total_income_paise: i64 = bills.iter().map(|b| b.total_paise).sum();
    let total_collected_paise: i64 = bills.iter().map(|b| b.paid_paise).sum();
    let total_fuel_paise: i64 = fuel_logs.iter().map(|f| f.cost_paise).sum();
    let total_emi_pay_paise: i64 = entries
        .iter()
        .filter(|e| e.entry_type != "subsidy_claim")
        .map(|e| e.amount_paise)
        .sum();
    let total_subsidy_paise: i64 = entries
        .iter()
        .filter(|e| e.entry_type == "subsidy_claim")
        .map(|e| e.amount_paise)
        .sum();
    let total_dues_paise: i64 = farmers.iter().map(|f| f.dues_paise).sum();

    let summary = json!({
        "total_income_paise": total_income_paise,
        "total_collected_paise": total_collected_paise,
        "total_cost_paise": total_fuel_paise + total_emi_pay_paise,
        "net_margin_paise": total_income_paise - (total_fuel_paise + total_emi_pay_paise),
        "total_dues_paise": total_dues_paise,
        "total_subsidy_paise": total_subsidy_paise,
    });

    const OPERATOR_WAGE_PAISE_PER_HR: i64 = 25_000;
    let operator_pay: Vec<OperatorPayRow> = operators
        .iter()
        .map(|op| {
            let op_jobs: Vec<&FieldJob> = jobs.iter().filter(|j| j.operator_id == Some(op.id)).collect();
            let total_hours: f64 = op_jobs
                .iter()
                .map(|j| match (j.start_hour_meter, j.end_hour_meter) {
                    (Some(s), Some(e)) => (e - s).max(0.5),
                    _ => 2.0,
                })
                .sum();
            let payable_paise = (total_hours * OPERATOR_WAGE_PAISE_PER_HR as f64).round() as i64;
            let paid_entries_paise: i64 = entries
                .iter()
                .filter(|e| e.operator_id == Some(op.id) && e.entry_type == "operator_pay")
                .map(|e| e.amount_paise)
                .sum();
            OperatorPayRow {
                id: op.id,
                name: op.name.clone(),
                phone: op.phone.clone(),
                jobs_count: op_jobs.len(),
                total_hours: (total_hours * 10.0).round() / 10.0,
                wage_rate_paise: OPERATOR_WAGE_PAISE_PER_HR,
                payable_paise,
                paid_entries_paise,
            }
        })
        .collect();

    Ok((summary, machine_rows, village_dues, operator_pay, entries, machines, operators))
}
