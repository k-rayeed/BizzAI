import { useEffect, useState } from "react";
import { supabase, BUSINESS_ID } from "../supabaseClient";
import useRows from "./useRows";

const TYPES = {
  order: "New orders",
  payment: "Payments received",
  stock: "Low stock",
  invoice: "Overdue invoices",
  task: "Task deadlines",
  leave: "Leave requests",
  chat: "Chat messages",
  review: "Reviews",
};

export default function Notifications() {
  const [rows, reload, error] = useRows("cc_notifications");
  const [employees, setEmployees] = useState([]);
  const [me, setMe] = useState(() => localStorage.getItem("notifyUser") || "");
  const [prefs, setPrefs] = useState({});

  useEffect(() => {
    supabase?.rpc("list_employees", { p_business_id: BUSINESS_ID }).then(({ data }) => setEmployees(data || []));
  }, []);

  useEffect(() => {
    if (!me || !supabase) return setPrefs({});
    supabase.from("cc_notification_prefs").select("*").eq("user_key", me)
      .then(({ data }) => setPrefs(Object.fromEntries((data || []).map((p) => [p.type, p]))));
  }, [me]);

  const pref = (type) => prefs[type] || { in_app: true, email: false };

  const NEEDS = {
    order: ["MANAGE_ORDERS"],
    payment: ["VIEW_FINANCES", "MANAGE_FINANCES"],
    invoice: ["VIEW_FINANCES", "MANAGE_FINANCES"],
    stock: ["MANAGE_INVENTORY"],
    task: ["MANAGE_TASKS"],
    leave: ["MANAGE_EMPLOYEES"],
    chat: ["MANAGE_CUSTOMERS"],
    review: ["MANAGE_CUSTOMERS"],
  };
  const person = employees.find((e) => e.id === me);
  const allowed = (type) =>
    !person ||
    person.role === "ADMIN" ||
    (NEEDS[type] || []).some((p) => (person.permissions || []).includes(p));

  async function setPref(type, patch) {
    const next = { ...pref(type), ...patch };
    setPrefs({ ...prefs, [type]: next });
    const { error } = await supabase.from("cc_notification_prefs").upsert(
      { user_key: me, business_id: BUSINESS_ID, type, in_app: next.in_app, email: next.email },
      { onConflict: "user_key,type" },
    );
    if (error) alert(error.message);
  }

  async function markRead(id) {
    await supabase.from("cc_notifications").update({ is_read: true }).eq("id", id);
    reload();
  }

  const shown = rows.filter((n) => allowed(n.type) && pref(n.type).in_app).reverse();

  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <h1>Notifications</h1>
          <p>{shown.filter((n) => !n.is_read).length} unread</p>
        </div>
        <select className="filter-select" value={me}
          onChange={(e) => { setMe(e.target.value); localStorage.setItem("notifyUser", e.target.value); }}>
          <option value="">Choose who you are</option>
          {employees.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
        </select>
      </div>
      {error && <div className="alert alert-error">{error}</div>}

      {me ? (
        <section className="content-card section-heading" style={{ display: "block" }}>
          <h2>Your preferences</h2>
          <table className="employee-table">
            <thead><tr><th>ALERT</th><th>IN-APP</th><th>EMAIL</th></tr></thead>
            <tbody>
              {Object.entries(TYPES).filter(([type]) => allowed(type)).map(([type, label]) => (
                <tr key={type}>
                  <td>{label}</td>
                  <td><input type="checkbox" checked={pref(type).in_app} onChange={(e) => setPref(type, { in_app: e.target.checked })} /></td>
                  <td><input type="checkbox" checked={pref(type).email} onChange={(e) => setPref(type, { email: e.target.checked })} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ) : (
        <p>Choose who you are to set your own preferences. All alerts show until you do.</p>
      )}

      {shown.length === 0 && <p>No notifications yet.</p>}
      {shown.map((n) => (
        <section key={n.id} className="content-card section-heading">
          <p>
            {n.is_read ? n.message : <strong>{n.message}</strong>}
            <br />
            <small>{TYPES[n.type] || n.type} · {new Date(n.created_at).toLocaleString()}</small>
          </p>
          {!n.is_read && <button className="button button-plain" onClick={() => markRead(n.id)}>Mark read</button>}
        </section>
      ))}
    </div>
  );
}