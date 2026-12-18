import { useEffect, useState } from "react";
import { supabase, BUSINESS_ID, configError } from "./supabaseClient";
import "./attendance.css";

const today = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Dhaka",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());

const toTimestamp = (date, time) =>
  time ? new Date(`${date}T${time}:00+06:00`).toISOString() : null;

const formatTime = (value) => {
  if (!value) return "—";
  return new Date(value).toLocaleTimeString("en-GB", {
    timeZone: "Asia/Dhaka",
    hour: "2-digit",
    minute: "2-digit",
  });
};

const monthBounds = (month) => {
  const [year, monthNumber] = month.split("-").map(Number);
  const lastDay = new Date(Date.UTC(year, monthNumber, 0))
    .toISOString()
    .slice(0, 10);

  return {
    firstDay: `${month}-01`,
    lastDay,
  };
};

export default function Attendance() {
  const [employees, setEmployees] = useState([]);
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [canManage, setCanManage] = useState(false);
  const [selfService, setSelfService] = useState(false);
  const [todayRecord, setTodayRecord] = useState(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [month, setMonth] = useState(today().slice(0, 7));

  const [form, setForm] = useState({
    employee_id: "",
    attendance_date: today(),
    check_in: "09:00",
    check_out: "",
    status: "present",
    notes: "",
  });

  async function loadData() {
    setLoading(true);
    setError("");

    try {
      if (!supabase || !BUSINESS_ID) {
        throw new Error(configError || "Business ID is missing.");
      }

      const { data: sessionData, error: sessionError } =
        await supabase.auth.getSession();

      if (sessionError) throw sessionError;

      if (!sessionData.session) {
        throw new Error("Please sign in to view attendance.");
      }

      // Employees do not need VIEW_ATTENDANCE just to see their own records.
      // VIEW_ATTENDANCE grants business-wide read access; the two manage
      // permissions retain the existing manager/admin behaviour.
      const [viewResult, manageResult, employeeManageResult] =
        await Promise.all([
          supabase.rpc("hr_has_permission", {
            p_business_id: BUSINESS_ID,
            p_permission_name: "VIEW_ATTENDANCE",
          }),
          supabase.rpc("hr_has_permission", {
            p_business_id: BUSINESS_ID,
            p_permission_name: "MANAGE_ATTENDANCE",
          }),
          supabase.rpc("hr_has_permission", {
            p_business_id: BUSINESS_ID,
            p_permission_name: "MANAGE_EMPLOYEES",
          }),
        ]);

      if (viewResult.error) throw viewResult.error;
      if (manageResult.error) throw manageResult.error;
      if (employeeManageResult.error) throw employeeManageResult.error;

      const managerAccess = Boolean(
        manageResult.data || employeeManageResult.data
      );
      const businessViewAccess = Boolean(viewResult.data || managerAccess);

      setCanManage(managerAccess);
      setSelfService(!businessViewAccess);

      if (businessViewAccess) {
        // Managers and users explicitly granted VIEW_ATTENDANCE keep the
        // existing business-wide attendance view.
        const { firstDay, lastDay } = monthBounds(month);

        const [employeeResult, attendanceResult] = await Promise.all([
          supabase.rpc("list_employees", {
            p_business_id: BUSINESS_ID,
          }),
          supabase
            .from("attendance_records")
            .select("*")
            .eq("business_id", BUSINESS_ID)
            .gte("attendance_date", firstDay)
            .lte("attendance_date", lastDay)
            .order("attendance_date", { ascending: false }),
        ]);

        if (employeeResult.error) throw employeeResult.error;
        if (attendanceResult.error) throw attendanceResult.error;

        const employeeList = employeeResult.data || [];
        const attendanceList = attendanceResult.data || [];

        setEmployees(employeeList);
        setRecords(attendanceList);
        setTodayRecord(
          attendanceList.find((record) => record.attendance_date === today()) ||
            null
        );

        setForm((current) => ({
          ...current,
          employee_id:
            current.employee_id || employeeList[0]?.id || "",
        }));
      } else {
        // Employees use a SECURITY DEFINER RPC which returns only their own
        // records. No employee list or business-wide attendance query is used.
        const selectedMonthResult = await supabase.rpc("hr_my_attendance", {
          p_business_id: BUSINESS_ID,
          p_month_start: `${month}-01`,
        });

        if (selectedMonthResult.error) throw selectedMonthResult.error;

        let currentMonthRecords = selectedMonthResult.data || [];

        // Keep today's check-in/check-out buttons accurate even when the
        // employee is browsing a different month in the history filter.
        const currentMonth = today().slice(0, 7);
        if (month !== currentMonth) {
          const todayMonthResult = await supabase.rpc("hr_my_attendance", {
            p_business_id: BUSINESS_ID,
            p_month_start: `${currentMonth}-01`,
          });

          if (todayMonthResult.error) throw todayMonthResult.error;
          currentMonthRecords = todayMonthResult.data || [];
        }

        setEmployees([]);
        setRecords(selectedMonthResult.data || []);
        setTodayRecord(
          currentMonthRecords.find(
            (record) => record.attendance_date === today()
          ) || null
        );
      }
    } catch (err) {
      setError(err.message || "Could not load attendance.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
    // loadData intentionally reloads when the selected month changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [month]);

  async function saveAttendance(event) {
    event.preventDefault();
    setError("");
    setNotice("");

    if (!canManage) {
      setError("You do not have permission to record attendance.");
      return;
    }

    if (!form.employee_id) {
      setError("Please select an employee.");
      return;
    }

    if (
      form.status !== "absent" &&
      form.check_out &&
      !form.check_in
    ) {
      setError("Enter check-in time before check-out time.");
      return;
    }

    const checkIn =
      form.status === "absent"
        ? null
        : toTimestamp(form.attendance_date, form.check_in);

    const checkOut =
      form.status === "absent"
        ? null
        : toTimestamp(form.attendance_date, form.check_out);

    if (checkIn && checkOut && checkOut < checkIn) {
      setError("Check-out time cannot be earlier than check-in.");
      return;
    }

    setSaving(true);

    try {
      const { error: saveError } = await supabase
        .from("attendance_records")
        .insert({
          business_id: BUSINESS_ID,
          employee_id: form.employee_id,
          attendance_date: form.attendance_date,
          check_in: checkIn,
          check_out: checkOut,
          status: form.status,
          notes: form.notes.trim() || null,
        });

      if (saveError) throw saveError;

      setNotice("Attendance recorded successfully.");

      setMonth(form.attendance_date.slice(0, 7));

      setForm((current) => ({
        ...current,
        attendance_date: today(),
        check_in: "09:00",
        check_out: "",
        status: "present",
        notes: "",
      }));

      await loadData();
    } catch (err) {
      setError(
        err.code === "23505"
          ? "Attendance has already been recorded for this employee on this date."
          : err.message || "Could not save attendance."
      );
    } finally {
      setSaving(false);
    }
  }

  async function recordSelfAttendance(action) {
    setError("");
    setNotice("");
    setSaving(true);

    try {
      const { error: actionError } = await supabase.rpc(action, {
        p_business_id: BUSINESS_ID,
      });

      if (actionError) throw actionError;

      setNotice(
        action === "hr_employee_check_in"
          ? "You have checked in successfully."
          : "You have checked out successfully."
      );

      await loadData();
    } catch (err) {
      setError(err.message || "Could not update your attendance.");
    } finally {
      setSaving(false);
    }
  }

  const hasCheckedIn = Boolean(todayRecord?.check_in);
  const hasCheckedOut = Boolean(todayRecord?.check_out);

  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <div className="eyebrow">TEAM WORKSPACE</div>
          <h1>{selfService ? "My Attendance" : "Attendance Management"}</h1>
          <p>
            {selfService
              ? "Check in, check out and review your own attendance."
              : "Track employee attendance and working hours."}
          </p>
        </div>

        <button
          className="button button-plain"
          onClick={loadData}
          disabled={loading}
        >
          Refresh
        </button>
      </div>

      {error && <div className="alert alert-error">{error}</div>}
      {notice && <div className="alert alert-success">{notice}</div>}

      {selfService && (
        <section className="content-card attendance-self-card">
          <div className="section-heading attendance-self-heading">
            <div>
              <h2>Today's attendance</h2>
              <p>{today()} · Bangladesh time</p>
            </div>
            <span
              className={`attendance-status ${
                hasCheckedOut
                  ? "is-complete"
                  : hasCheckedIn
                    ? "is-checked-in"
                    : "is-pending"
              }`}
            >
              {hasCheckedOut
                ? "Completed"
                : hasCheckedIn
                  ? "Checked in"
                  : "Not checked in"}
            </span>
          </div>

          <div className="attendance-metrics">
            <div className="attendance-metric">
              <span className="attendance-metric-label">Check-in</span>
              <strong className="attendance-metric-value">
                {formatTime(todayRecord?.check_in)}
              </strong>
            </div>
            <div className="attendance-metric">
              <span className="attendance-metric-label">Check-out</span>
              <strong className="attendance-metric-value">
                {formatTime(todayRecord?.check_out)}
              </strong>
            </div>
          </div>

          <div className="attendance-actions">
            <button
              type="button"
              className="button button-primary attendance-action"
              disabled={loading || saving || hasCheckedIn}
              onClick={() => recordSelfAttendance("hr_employee_check_in")}
            >
              {saving && !hasCheckedIn ? "Processing..." : "Check in"}
            </button>

            <button
              type="button"
              className="button button-primary attendance-action"
              disabled={loading || saving || !hasCheckedIn || hasCheckedOut}
              onClick={() => recordSelfAttendance("hr_employee_check_out")}
            >
              {saving && hasCheckedIn && !hasCheckedOut
                ? "Processing..."
                : "Check out"}
            </button>
          </div>
        </section>
      )}

      {canManage && (
        <section className="content-card">
          <div className="section-heading">
            <div>
              <h2>Record attendance</h2>
              <p>Enter an employee's daily attendance.</p>
            </div>
          </div>

          <form onSubmit={saveAttendance}>
            <div className="form-grid">
              <label>
                Employee
                <select
                  required
                  value={form.employee_id}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      employee_id: e.target.value,
                    })
                  }
                >
                  <option value="">Select employee</option>
                  {employees.map((employee) => (
                    <option key={employee.id} value={employee.id}>
                      {employee.name}
                    </option>
                  ))}
                </select>
              </label>

              <label>
                Attendance date
                <input
                  type="date"
                  required
                  value={form.attendance_date}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      attendance_date: e.target.value,
                    })
                  }
                />
              </label>

              <label>
                Check-in time
                <input
                  type="time"
                  disabled={form.status === "absent"}
                  value={form.check_in}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      check_in: e.target.value,
                    })
                  }
                />
              </label>

              <label>
                Check-out time
                <input
                  type="time"
                  disabled={form.status === "absent"}
                  value={form.check_out}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      check_out: e.target.value,
                    })
                  }
                />
              </label>

              <label>
                Attendance status
                <select
                  value={form.status}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      status: e.target.value,
                    })
                  }
                >
                  <option value="present">Present</option>
                  <option value="late">Late</option>
                  <option value="half_day">Half day</option>
                  <option value="absent">Absent</option>
                </select>
              </label>

              <label>
                Notes
                <input
                  value={form.notes}
                  maxLength={500}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      notes: e.target.value,
                    })
                  }
                  placeholder="Optional notes"
                />
              </label>
            </div>

            <div className="modal-actions">
              <button
                className="button button-primary"
                disabled={saving || employees.length === 0}
              >
                {saving ? "Saving..." : "Save attendance"}
              </button>
            </div>
          </form>
        </section>
      )}

      <section className="content-card">
        <div className="section-heading">
          <div>
            <h2>{selfService ? "My attendance history" : "Attendance records"}</h2>
            <p>
              {selfService
                ? "Your attendance records for the selected month."
                : "Monthly employee attendance history."}
            </p>
          </div>

          <span className="record-count">{records.length} records</span>
        </div>

        <div className="table-tools">
          <label>
            Select month
            <input
              type="month"
              value={month}
              onChange={(e) => setMonth(e.target.value)}
            />
          </label>
        </div>

        <div className="table-scroll">
          <table className="employee-table">
            <thead>
              <tr>
                <th>EMPLOYEE</th>
                <th>DATE</th>
                <th>CHECK IN</th>
                <th>CHECK OUT</th>
                <th>STATUS</th>
                <th>NOTES</th>
              </tr>
            </thead>

            <tbody>
              {records.map((record) => {
                const employee = employees.find(
                  (item) => item.id === record.employee_id
                );

                return (
                  <tr key={record.id}>
                    <td>{selfService ? "You" : employee?.name || "Employee"}</td>
                    <td>{record.attendance_date}</td>
                    <td>{formatTime(record.check_in)}</td>
                    <td>{formatTime(record.check_out)}</td>
                    <td>
                      <span className="role-badge employee">
                        {(record.status || "present").replace("_", " ")}
                      </span>
                    </td>
                    <td>{record.notes || "—"}</td>
                  </tr>
                );
              })}

              {!loading && records.length === 0 && (
                <tr>
                  <td colSpan="6" className="table-message">
                    No attendance records for this month.
                  </td>
                </tr>
              )}

              {loading && (
                <tr>
                  <td colSpan="6" className="table-message">
                    Loading attendance records...
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
