import { useEffect, useMemo, useState } from "react";
import { supabase, BUSINESS_ID, configError } from "./supabaseClient";
import "./hr-features.css";

const initialForm = {
  leave_type: "casual",
  start_date: "",
  end_date: "",
  reason: "",
};

const leaveLabel = (value) =>
  ({
    annual: "Annual leave",
    sick: "Sick leave",
    casual: "Casual leave",
    unpaid: "Unpaid leave",
    maternity: "Maternity leave",
    paternity: "Paternity leave",
    other: "Other leave",
  }[value] || value || "Leave");

const prettyDate = (value) => {
  if (!value) return "—";
  return new Date(`${value}T00:00:00`).toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
};

const dayCount = (start, end) => {
  if (!start || !end) return 0;
  const a = new Date(`${start}T00:00:00Z`);
  const b = new Date(`${end}T00:00:00Z`);
  return Math.floor((b - a) / 86400000) + 1;
};

export default function LeaveManagement() {
  const [user, setUser] = useState(null);
  const [employeeId, setEmployeeId] = useState(null);
  const [employees, setEmployees] = useState([]);
  const [requests, setRequests] = useState([]);
  const [canManage, setCanManage] = useState(false);
  const [canViewAll, setCanViewAll] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [filter, setFilter] = useState("all");
  const [form, setForm] = useState(initialForm);

  async function loadData() {
    setLoading(true);
    setError("");
    try {
      if (!supabase || !BUSINESS_ID) {
        throw new Error(configError || "Business configuration is missing.");
      }

      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!authData.user) throw new Error("Please sign in to use leave management.");
      setUser(authData.user);

      const [viewResult, manageResult, employeeManageResult, ownEmployeeResult] =
        await Promise.all([
          supabase.rpc("hr_has_permission", {
            p_business_id: BUSINESS_ID,
            p_permission_name: "VIEW_LEAVE",
          }),
          supabase.rpc("hr_has_permission", {
            p_business_id: BUSINESS_ID,
            p_permission_name: "MANAGE_LEAVE",
          }),
          supabase.rpc("hr_has_permission", {
            p_business_id: BUSINESS_ID,
            p_permission_name: "MANAGE_EMPLOYEES",
          }),
          supabase.rpc("hr_my_employee_id", { p_business_id: BUSINESS_ID }),
        ]);

      if (viewResult.error) throw viewResult.error;
      if (manageResult.error) throw manageResult.error;
      if (employeeManageResult.error) throw employeeManageResult.error;
      if (ownEmployeeResult.error) throw ownEmployeeResult.error;

      const manager = Boolean(manageResult.data || employeeManageResult.data);
      const viewAll = Boolean(viewResult.data || manager);
      setCanManage(manager);
      setCanViewAll(viewAll);
      setEmployeeId(ownEmployeeResult.data || null);

      const { data: leaveData, error: leaveError } = await supabase
        .from("leave_requests")
        .select("*")
        .eq("business_id", BUSINESS_ID)
        .order("created_at", { ascending: false });
      if (leaveError) throw leaveError;
      setRequests(leaveData || []);

      if (viewAll) {
        const { data: employeeData, error: employeeError } = await supabase.rpc(
          "list_employees",
          { p_business_id: BUSINESS_ID }
        );
        // Leave permissions may be granted without employee-directory access.
        // In that case the request still works; the ID is shown as a fallback.
        if (!employeeError) setEmployees(employeeData || []);
        else setEmployees([]);
      } else {
        setEmployees([]);
      }
    } catch (err) {
      setError(err.message || "Could not load leave requests.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const employeeNames = useMemo(
    () => new Map(employees.map((employee) => [employee.id, employee.name])),
    [employees]
  );

  const visibleRequests = useMemo(
    () => requests.filter((request) => filter === "all" || request.status === filter),
    [requests, filter]
  );

  async function submitRequest(event) {
    event.preventDefault();
    setError("");
    setNotice("");

    if (!employeeId || !user) {
      setError("Your login is not linked to an employee profile. Ask your business owner to link your employee account.");
      return;
    }
    if (!form.start_date || !form.end_date || !form.reason.trim()) {
      setError("Complete the leave type, dates and reason.");
      return;
    }
    if (form.end_date < form.start_date) {
      setError("The end date cannot be earlier than the start date.");
      return;
    }

    const overlaps = requests.some((request) =>
      request.employee_id === employeeId &&
      ["pending", "approved"].includes(request.status) &&
      form.start_date <= request.end_date &&
      form.end_date >= request.start_date
    );
    if (overlaps) {
      setError("These dates overlap an existing pending or approved leave request.");
      return;
    }

    setSaving(true);
    try {
      const { error: insertError } = await supabase.from("leave_requests").insert({
        business_id: BUSINESS_ID,
        employee_id: employeeId,
        leave_type: form.leave_type,
        start_date: form.start_date,
        end_date: form.end_date,
        reason: form.reason.trim(),
        status: "pending",
        requested_by: user.id,
      });
      if (insertError) throw insertError;

      setForm(initialForm);
      setNotice("Your leave request has been submitted for approval.");
      await loadData();
    } catch (err) {
      setError(err.message || "Could not submit the leave request.");
    } finally {
      setSaving(false);
    }
  }

  async function reviewRequest(request, status) {
    if (!canManage || !user) return;
    const promptText = status === "approved" ? "Optional approval note:" : "Reason for rejection (optional):";
    const note = window.prompt(promptText, request.manager_notes || "");
    if (note === null) return;

    setSaving(true);
    setError("");
    setNotice("");
    try {
      const { error: updateError } = await supabase
        .from("leave_requests")
        .update({
          status,
          reviewed_by: user.id,
          reviewed_at: new Date().toISOString(),
          manager_notes: note.trim() || null,
        })
        .eq("id", request.id)
        .eq("business_id", BUSINESS_ID);
      if (updateError) throw updateError;
      setNotice(`Leave request ${status}.`);
      await loadData();
    } catch (err) {
      setError(err.message || "Could not update the leave request.");
    } finally {
      setSaving(false);
    }
  }

  const pendingCount = requests.filter((item) => item.status === "pending").length;
  const approvedCount = requests.filter((item) => item.status === "approved").length;

  return (
    <div className="hr-page">
      <div className="hr-page-heading">
        <div>
          <div className="hr-eyebrow">TEAM WORKSPACE</div>
          <h1>Leave Management</h1>
          <p>Submit leave requests and manage approvals in one place.</p>
        </div>
        <button className="hr-button hr-button-light" onClick={loadData} disabled={loading || saving}>
          Refresh
        </button>
      </div>

      {error && <div className="hr-alert hr-alert-error">{error}</div>}
      {notice && <div className="hr-alert hr-alert-success">{notice}</div>}

      <div className="hr-stat-grid">
        <div className="hr-stat-card"><span>Total requests</span><strong>{requests.length}</strong></div>
        <div className="hr-stat-card"><span>Pending approval</span><strong>{pendingCount}</strong></div>
        <div className="hr-stat-card"><span>Approved</span><strong>{approvedCount}</strong></div>
      </div>

      {employeeId && (
        <section className="hr-card">
          <div className="hr-card-heading">
            <div><h2>Request leave</h2><p>Submit your dates for review by the business owner or manager.</p></div>
            <span className="hr-pill">Employee self-service</span>
          </div>
          <form onSubmit={submitRequest} className="hr-form">
            <label>Leave type
              <select value={form.leave_type} onChange={(event) => setForm({ ...form, leave_type: event.target.value })}>
                <option value="casual">Casual leave</option>
                <option value="annual">Annual leave</option>
                <option value="sick">Sick leave</option>
                <option value="unpaid">Unpaid leave</option>
                <option value="maternity">Maternity leave</option>
                <option value="paternity">Paternity leave</option>
                <option value="other">Other</option>
              </select>
            </label>
            <label>Start date
              <input type="date" required value={form.start_date} onChange={(event) => setForm({ ...form, start_date: event.target.value })} />
            </label>
            <label>End date
              <input type="date" required min={form.start_date || undefined} value={form.end_date} onChange={(event) => setForm({ ...form, end_date: event.target.value })} />
            </label>
            <label className="hr-form-wide">Reason
              <textarea required rows="3" maxLength="1000" value={form.reason} onChange={(event) => setForm({ ...form, reason: event.target.value })} placeholder="Explain why you need leave..." />
            </label>
            <div className="hr-form-footer">
              <span>{dayCount(form.start_date, form.end_date)} day(s) requested</span>
              <button className="hr-button hr-button-primary" disabled={saving}>{saving ? "Submitting..." : "Submit request"}</button>
            </div>
          </form>
        </section>
      )}

      {!employeeId && !canManage && (
        <div className="hr-alert hr-alert-warning">Your account is not linked to an employee profile, so you cannot submit a leave request yet.</div>
      )}

      <section className="hr-card">
        <div className="hr-card-heading hr-card-heading-wrap">
          <div><h2>{canViewAll ? "Leave requests" : "My leave history"}</h2><p>{canViewAll ? "Review and track employee leave requests." : "Track the status of your submitted requests."}</p></div>
          <select className="hr-filter" value={filter} onChange={(event) => setFilter(event.target.value)} aria-label="Filter leave requests">
            <option value="all">All statuses</option>
            <option value="pending">Pending</option>
            <option value="approved">Approved</option>
            <option value="rejected">Rejected</option>
            <option value="cancelled">Cancelled</option>
          </select>
        </div>
        <div className="hr-table-wrap">
          <table className="hr-table">
            <thead><tr>
              {canViewAll && <th>EMPLOYEE</th>}
              <th>LEAVE TYPE</th><th>DATES</th><th>DAYS</th><th>REASON</th><th>STATUS</th>
              {canManage && <th>ACTIONS</th>}
            </tr></thead>
            <tbody>
              {visibleRequests.map((request) => (
                <tr key={request.id}>
                  {canViewAll && <td>{employeeNames.get(request.employee_id) || `Employee ${request.employee_id.slice(0, 8)}`}</td>}
                  <td>{leaveLabel(request.leave_type)}</td>
                  <td>{prettyDate(request.start_date)} – {prettyDate(request.end_date)}</td>
                  <td>{dayCount(request.start_date, request.end_date)}</td>
                  <td className="hr-reason-cell" title={request.reason}>{request.reason}</td>
                  <td><span className={`hr-status hr-status-${request.status}`}>{request.status}</span></td>
                  {canManage && <td>
                    {request.status === "pending" ? (
                      <div className="hr-row-actions">
                        <button className="hr-button hr-button-small hr-button-approve" disabled={saving} onClick={() => reviewRequest(request, "approved")}>Approve</button>
                        <button className="hr-button hr-button-small hr-button-reject" disabled={saving} onClick={() => reviewRequest(request, "rejected")}>Reject</button>
                      </div>
                    ) : <span className="hr-muted">Reviewed</span>}
                  </td>}
                </tr>
              ))}
              {!loading && visibleRequests.length === 0 && <tr><td colSpan={canViewAll ? (canManage ? 7 : 6) : 5} className="hr-empty">No leave requests found.</td></tr>}
              {loading && <tr><td colSpan={canViewAll ? (canManage ? 7 : 6) : 5} className="hr-empty">Loading leave requests...</td></tr>}
            </tbody>
          </table>
        </div>
        {!canManage && requests.length > 0 && <p className="hr-footnote">Approval and rejection are handled by an authorized manager.</p>}
      </section>
    </div>
  );
}
