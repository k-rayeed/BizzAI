import { useEffect, useMemo, useState } from "react";
import { supabase, BUSINESS_ID, configError } from "./supabaseClient";
import "./hr-features.css";

const todayDhaka = () => new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Dhaka", year: "numeric", month: "2-digit", day: "2-digit",
}).format(new Date());

const currentMonth = () => todayDhaka().slice(0, 7);
const monthStart = (month) => `${month}-01`;
const money = (value, currency = "BDT") => `${currency} ${Number(value || 0).toLocaleString("en-BD", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const roundMoney = (value) => Math.round((Number(value) + Number.EPSILON) * 100) / 100;
const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
const dateLabel = (value) => value ? new Date(`${value}T00:00:00`).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) : "—";

function buildPayslipHtml(record, employeeName, employeeEmail) {
  const currency = record.currency || "BDT";
  const line = (label, amount, strong = false) => `<div class="line ${strong ? "strong" : ""}"><span>${label}</span><b>${money(amount, currency)}</b></div>`;
  return `<!doctype html><html><head><meta charset="utf-8"><title>Payslip - ${esc(employeeName)}</title><style>
    *{box-sizing:border-box}body{font-family:Arial,sans-serif;color:#202538;margin:0;padding:40px;background:#fff}.sheet{max-width:780px;margin:auto;border:1px solid #e5e7eb;padding:42px}.top{display:flex;justify-content:space-between;gap:24px;border-bottom:3px solid #6d55df;padding-bottom:24px}.brand{font-size:26px;font-weight:800;color:#6d55df}.muted{color:#687386;font-size:13px;line-height:1.6}.title{text-align:right}.title h1{margin:0;color:#6d55df;font-size:28px}.title p{margin:8px 0 0}.details{display:grid;grid-template-columns:1fr 1fr;gap:18px;margin:28px 0}.panel{background:#f7f7fb;padding:18px;border-radius:8px}.panel h3{font-size:11px;letter-spacing:1px;color:#778094;margin:0 0 10px}.panel p{margin:5px 0}.section{font-size:12px;font-weight:700;color:#6d55df;letter-spacing:1px;margin:26px 0 10px}.line{display:flex;justify-content:space-between;padding:11px 0;border-bottom:1px solid #edf0f4}.line.strong{font-size:18px;border-top:2px solid #6d55df;border-bottom:0;margin-top:8px;padding-top:16px;color:#5d49c7}.footer{margin-top:34px;color:#7a8392;font-size:12px;border-top:1px solid #e5e7eb;padding-top:16px}@media print{body{padding:0}.sheet{border:0;max-width:none;padding:20mm}}
    </style></head><body><main class="sheet"><header class="top"><div><div class="brand">BizzAI</div><div class="muted">Employee payroll statement</div></div><div class="title"><h1>PAYSLIP</h1><p>${esc(record.payroll_month)}</p><div class="muted">Status: ${esc(record.status)}</div></div></header><section class="details"><div class="panel"><h3>EMPLOYEE</h3><p><b>${esc(employeeName || "Employee")}</b></p><p>${esc(employeeEmail || "")}</p></div><div class="panel"><h3>PAYROLL PERIOD</h3><p><b>${esc(record.payroll_month)}</b></p><p>Payment date: ${esc(dateLabel(record.payment_date))}</p><p>Payment method: ${esc(record.payment_method || "Not recorded")}</p></div></section><div class="section">EARNINGS</div>${line("Basic salary", record.base_salary)}${line("Allowances", record.allowances)}${line("Bonus", record.bonus)}${line("Gross salary", record.gross_salary, true)}<div class="section">DEDUCTIONS</div>${line("Total deductions", record.deductions)}${line("Net salary", record.net_salary, true)}<div class="details"><div class="panel"><h3>ATTENDANCE SUMMARY</h3><p>Days present: <b>${esc(record.days_present)}</b></p><p>Days absent: <b>${esc(record.days_absent)}</b></p></div><div class="panel"><h3>PAYMENT SUMMARY</h3><p>Net payable: <b>${money(record.net_salary, currency)}</b></p><p>Status: <b>${esc(record.status)}</b></p></div></div><div class="footer">This is a computer-generated payslip from BizzAI. Please contact your business administrator if you have questions about this statement.</div></main><script>window.onload=()=>{window.focus();window.print();};</script></body></html>`;
}

export default function Payroll() {
  const [user, setUser] = useState(null);
  const [employeeId, setEmployeeId] = useState(null);
  const [employees, setEmployees] = useState([]);
  const [records, setRecords] = useState([]);
  const [attendanceInputs, setAttendanceInputs] = useState([]);
  const [canManage, setCanManage] = useState(false);
  const [canViewBusiness, setCanViewBusiness] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [month, setMonth] = useState(currentMonth());
  const [workingDays, setWorkingDays] = useState("26");
  const [paymentMethod, setPaymentMethod] = useState("Bank transfer");
  const [adjustments, setAdjustments] = useState({});

  async function loadData() {
    setLoading(true);
    setError("");
    try {
      if (!supabase || !BUSINESS_ID) throw new Error(configError || "Business configuration is missing.");
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!authData.user) throw new Error("Please sign in to view payroll.");
      setUser(authData.user);

      const [viewResult, manageResult, employeeManageResult, ownEmployeeResult] = await Promise.all([
        supabase.rpc("hr_has_permission", { p_business_id: BUSINESS_ID, p_permission_name: "VIEW_PAYROLL" }),
        supabase.rpc("hr_has_permission", { p_business_id: BUSINESS_ID, p_permission_name: "MANAGE_PAYROLL" }),
        supabase.rpc("hr_has_permission", { p_business_id: BUSINESS_ID, p_permission_name: "MANAGE_EMPLOYEES" }),
        supabase.rpc("hr_my_employee_id", { p_business_id: BUSINESS_ID }),
      ]);
      if (viewResult.error) throw viewResult.error;
      if (manageResult.error) throw manageResult.error;
      if (employeeManageResult.error) throw employeeManageResult.error;
      if (ownEmployeeResult.error) throw ownEmployeeResult.error;

      const manager = Boolean(manageResult.data || employeeManageResult.data);
      const businessView = Boolean(viewResult.data || manager);
      setCanManage(manager);
      setCanViewBusiness(businessView);
      setEmployeeId(ownEmployeeResult.data || null);

      const { data: payrollData, error: payrollError } = await supabase
        .from("payroll_records")
        .select("*")
        .eq("business_id", BUSINESS_ID)
        .order("payroll_month", { ascending: false });
      if (payrollError) throw payrollError;
      setRecords(payrollData || []);

      if (manager) {
        const [employeeResult, inputResult] = await Promise.all([
          supabase.rpc("list_employees", { p_business_id: BUSINESS_ID }),
          supabase.rpc("hr_payroll_inputs", { p_business_id: BUSINESS_ID, p_month_start: monthStart(month) }),
        ]);
        if (employeeResult.error) throw employeeResult.error;
        if (inputResult.error) throw inputResult.error;
        setEmployees(employeeResult.data || []);
        setAttendanceInputs(inputResult.data || []);
      } else {
        setEmployees([]);
        setAttendanceInputs([]);
      }
    } catch (err) {
      setError(err.message || "Could not load payroll.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [month]);

  const inputByEmployee = useMemo(() => new Map(attendanceInputs.map((item) => [item.employee_id, item])), [attendanceInputs]);
  const recordByEmployee = useMemo(() => new Map(records.filter((item) => item.payroll_month === monthStart(month)).map((item) => [item.employee_id, item])), [records, month]);
  const visibleRecords = useMemo(() => records.filter((item) => item.payroll_month.startsWith(month)), [records, month]);

  function updateAdjustment(employeeIdValue, field, value) {
    setAdjustments((current) => ({
      ...current,
      [employeeIdValue]: { ...(current[employeeIdValue] || {}), [field]: value },
    }));
  }

  function estimate(employee) {
    const attendance = inputByEmployee.get(employee.id) || {};
    const base = Number(employee.salary || 0);
    const days = Math.max(1, Number(workingDays) || 1);
    const adjustment = adjustments[employee.id] || {};
    const allowances = Math.max(0, Number(adjustment.allowances || 0));
    const bonus = Math.max(0, Number(adjustment.bonus || 0));
    const manualDeduction = Math.max(0, Number(adjustment.manualDeduction || 0));
    const deductionUnits = Number(attendance.absent_days || 0) + Number(attendance.unpaid_leave_days || 0) + Number(attendance.half_days || 0) * 0.5;
    const attendanceDeduction = roundMoney((base / days) * deductionUnits);
    const gross = base + allowances + bonus;
    const deductions = Math.min(gross, roundMoney(attendanceDeduction + manualDeduction));
    return {
      base,
      allowances,
      bonus,
      manualDeduction,
      attendanceDeduction,
      deductions,
      gross,
      net: roundMoney(gross - deductions),
      present: Number(attendance.present_days || 0) + Number(attendance.paid_leave_days || 0) + Number(attendance.half_days || 0),
      absent: Number(attendance.absent_days || 0) + Number(attendance.unpaid_leave_days || 0),
      halfDays: Number(attendance.half_days || 0),
      paidLeave: Number(attendance.paid_leave_days || 0),
      unpaidLeave: Number(attendance.unpaid_leave_days || 0),
    };
  }

  async function generatePayroll() {
    if (!canManage) return;
    const days = Number(workingDays);
    if (!Number.isInteger(days) || days < 1 || days > 31) {
      setError("Enter a valid number of working days between 1 and 31.");
      return;
    }
    setSaving(true);
    setError("");
    setNotice("");
    try {
      let generated = 0;
      let skipped = 0;
      for (const employee of employees) {
        const salary = Number(employee.salary || 0);
        if (!Number.isFinite(salary) || salary <= 0) {
          skipped += 1;
          continue;
        }
        const existing = recordByEmployee.get(employee.id);
        if (existing && existing.status !== "draft") {
          skipped += 1;
          continue;
        }
        const calc = estimate(employee);
        const currency = employee.salaryCurrency || "BDT";
        const note = [
          `Working days: ${days}`,
          `Recorded absent days: ${Number(inputByEmployee.get(employee.id)?.absent_days || 0)}`,
          `Approved unpaid leave days: ${calc.unpaidLeave}`,
          `Half days: ${calc.halfDays}`,
          `Attendance deduction: ${calc.attendanceDeduction.toFixed(2)} ${currency}`,
          `Manual deduction: ${calc.manualDeduction.toFixed(2)} ${currency}`,
          `Approved paid leave days: ${calc.paidLeave}`,
        ].join("; ");
        const payload = {
          business_id: BUSINESS_ID,
          employee_id: employee.id,
          payroll_month: monthStart(month),
          currency,
          base_salary: roundMoney(calc.base),
          allowances: roundMoney(calc.allowances),
          bonus: roundMoney(calc.bonus),
          deductions: roundMoney(calc.deductions),
          days_present: Math.round(calc.present),
          days_absent: Math.round(calc.absent),
          status: "draft",
          notes: note,
          created_by: user?.id || null,
        };
        const { error: saveError } = await supabase
          .from("payroll_records")
          .upsert(payload, { onConflict: "employee_id,payroll_month" });
        if (saveError) throw saveError;
        generated += 1;
      }
      setNotice(`Payroll generated for ${generated} employee(s). ${skipped} skipped (missing salary or already approved/paid).`);
      await loadData();
    } catch (err) {
      setError(err.message || "Could not generate payroll.");
    } finally {
      setSaving(false);
    }
  }

  async function changeStatus(record, nextStatus) {
    if (!canManage) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const update = { status: nextStatus };
      if (nextStatus === "paid") {
        update.payment_date = todayDhaka();
        update.payment_method = paymentMethod;
      }
      const { error: updateError } = await supabase
        .from("payroll_records")
        .update(update)
        .eq("id", record.id)
        .eq("business_id", BUSINESS_ID);
      if (updateError) throw updateError;
      setNotice(nextStatus === "approved" ? "Payroll approved." : "Payment marked as paid.");
      await loadData();
    } catch (err) {
      setError(err.message || "Could not update payroll status.");
    } finally {
      setSaving(false);
    }
  }

  function printPayslip(record) {
    const employee = employees.find((item) => item.id === record.employee_id);
    const employeeName = employee?.name || user?.email || "Employee";
    const html = buildPayslipHtml(record, employeeName, employee?.email || user?.email || "");
    const printWindow = window.open("", "_blank", "width=900,height=900");
    if (!printWindow) {
      setError("Your browser blocked the payslip window. Allow pop-ups for this site and try again.");
      return;
    }
    printWindow.document.open();
    printWindow.document.write(html);
    printWindow.document.close();
  }

  const totalNet = visibleRecords.reduce((sum, record) => sum + Number(record.net_salary || 0), 0);
  const displayRecords = canViewBusiness ? visibleRecords : visibleRecords.filter((record) => record.employee_id === employeeId);

  return (
    <div className="hr-page">
      <div className="hr-page-heading">
        <div>
          <div className="hr-eyebrow">TEAM WORKSPACE</div>
          <h1>{canManage || canViewBusiness ? "Payroll Management" : "My Payslips"}</h1>
          <p>{canManage ? "Generate monthly payroll from salary, attendance and approved leave." : "View your salary statements and download your payslips."}</p>
        </div>
        <button className="hr-button hr-button-light" onClick={loadData} disabled={loading || saving}>Refresh</button>
      </div>

      {error && <div className="hr-alert hr-alert-error">{error}</div>}
      {notice && <div className="hr-alert hr-alert-success">{notice}</div>}

      <section className="hr-card hr-toolbar-card">
        <div className="hr-toolbar-fields">
          <label>Payroll month<input type="month" value={month} onChange={(event) => setMonth(event.target.value)} /></label>
          {canManage && <label>Working days in month<input type="number" min="1" max="31" value={workingDays} onChange={(event) => setWorkingDays(event.target.value)} /></label>}
          {canManage && <label>Payment method<select value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value)}><option>Bank transfer</option><option>Cash</option><option>bKash</option><option>Nagad</option><option>Rocket</option><option>Card</option><option>Other</option></select></label>}
          {canManage && <button className="hr-button hr-button-primary hr-generate-button" onClick={generatePayroll} disabled={saving || loading || employees.length === 0}>{saving ? "Processing..." : "Generate payroll"}</button>}
        </div>
        {canManage && <p className="hr-footnote">Salary deduction uses recorded absent days, approved unpaid leave and half-days. Approved paid leave is counted as paid. Set working days according to your business policy; the default is 26 and can be changed.</p>}
      </section>

      {canManage && (
        <section className="hr-card">
          <div className="hr-card-heading"><div><h2>Payroll calculation</h2><p>Review allowances and adjustments before generating this month's draft payroll.</p></div><span className="hr-pill">{employees.length} employees</span></div>
          <div className="hr-table-wrap">
            <table className="hr-table hr-payroll-table">
              <thead><tr><th>EMPLOYEE</th><th>BASE SALARY</th><th>PRESENT</th><th>ABSENT</th><th>ALLOWANCES</th><th>BONUS</th><th>EXTRA DEDUCTION</th><th>EST. NET</th><th>STATUS</th></tr></thead>
              <tbody>
                {employees.map((employee) => {
                  const calc = estimate(employee);
                  const existing = recordByEmployee.get(employee.id);
                  return <tr key={employee.id}>
                    <td><strong>{employee.name}</strong><small className="hr-cell-subtitle">{employee.email}</small></td>
                    <td>{money(calc.base, employee.salaryCurrency || "BDT")}</td>
                    <td>{calc.present}</td>
                    <td>{calc.absent}</td>
                    <td><input className="hr-inline-number" type="number" min="0" step="0.01" value={adjustments[employee.id]?.allowances ?? existing?.allowances ?? "0"} onChange={(event) => updateAdjustment(employee.id, "allowances", event.target.value)} /></td>
                    <td><input className="hr-inline-number" type="number" min="0" step="0.01" value={adjustments[employee.id]?.bonus ?? existing?.bonus ?? "0"} onChange={(event) => updateAdjustment(employee.id, "bonus", event.target.value)} /></td>
                    <td><input className="hr-inline-number" type="number" min="0" step="0.01" value={adjustments[employee.id]?.manualDeduction ?? "0"} onChange={(event) => updateAdjustment(employee.id, "manualDeduction", event.target.value)} /></td>
                    <td><strong>{money(calc.net, employee.salaryCurrency || "BDT")}</strong></td>
                    <td>{existing ? <span className={`hr-status hr-status-${existing.status}`}>{existing.status}</span> : <span className="hr-status hr-status-pending">Not generated</span>}</td>
                  </tr>;
                })}
                {!loading && employees.length === 0 && <tr><td colSpan="9" className="hr-empty">No employee profiles found.</td></tr>}
                {loading && <tr><td colSpan="9" className="hr-empty">Loading payroll data...</td></tr>}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section className="hr-card">
        <div className="hr-card-heading"><div><h2>{canViewBusiness ? "Payroll records" : "My payslip history"}</h2><p>{canViewBusiness ? "Review, approve and record monthly salary payments." : "Your approved payroll statements are shown here."}</p></div><span className="hr-pill">{displayRecords.length} record(s)</span></div>
        <div className="hr-table-wrap">
          <table className="hr-table">
            <thead><tr>{canViewBusiness && <th>EMPLOYEE</th>}<th>MONTH</th><th>GROSS</th><th>DEDUCTIONS</th><th>NET SALARY</th><th>STATUS</th><th>PAYMENT</th><th>ACTIONS</th></tr></thead>
            <tbody>
              {displayRecords.map((record) => {
                const employee = employees.find((item) => item.id === record.employee_id);
                return <tr key={record.id}>
                  {canViewBusiness && <td>{employee?.name || `Employee ${record.employee_id.slice(0, 8)}`}</td>}
                  <td>{record.payroll_month}</td>
                  <td>{money(record.gross_salary, record.currency)}</td>
                  <td>{money(record.deductions, record.currency)}</td>
                  <td><strong>{money(record.net_salary, record.currency)}</strong></td>
                  <td><span className={`hr-status hr-status-${record.status}`}>{record.status}</span></td>
                  <td>{record.payment_date ? `${dateLabel(record.payment_date)} · ${record.payment_method || "Paid"}` : "—"}</td>
                  <td><div className="hr-row-actions">
                    <button className="hr-button hr-button-small hr-button-light" onClick={() => printPayslip(record)}>PDF payslip</button>
                    {canManage && record.status === "draft" && <button className="hr-button hr-button-small hr-button-approve" disabled={saving} onClick={() => changeStatus(record, "approved")}>Approve</button>}
                    {canManage && record.status === "approved" && <button className="hr-button hr-button-small hr-button-primary" disabled={saving} onClick={() => changeStatus(record, "paid")}>Mark paid</button>}
                  </div></td>
                </tr>;
              })}
              {!loading && displayRecords.length === 0 && <tr><td colSpan={canViewBusiness ? 8 : 7} className="hr-empty">No payroll records for this month.</td></tr>}
              {loading && <tr><td colSpan={canViewBusiness ? 8 : 7} className="hr-empty">Loading payroll records...</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="hr-summary-line"><span>Total net payroll for this month</span><strong>{money(totalNet, visibleRecords[0]?.currency || "BDT")}</strong></div>
      </section>

      {!canManage && !canViewBusiness && !employeeId && <div className="hr-alert hr-alert-warning">Your account is not linked to an employee profile. Contact your business administrator.</div>}
      {!canManage && canViewBusiness && <p className="hr-footnote">You have view-only payroll access. Only authorized payroll managers can generate, approve or mark payments as paid.</p>}
    </div>
  );
}
