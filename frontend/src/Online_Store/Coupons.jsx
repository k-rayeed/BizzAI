
import { useEffect, useState } from "react";
import { supabase, BUSINESS_ID, configError } from "../supabaseClient";
import { Plus, Trash2, TicketPercent, RefreshCw } from "lucide-react";

export default function Coupons() {
  const [coupons, setCoupons] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const [form, setForm] = useState({
    code: "",
    discount_type: "PERCENTAGE",
    discount_value: "",
    minimum_order_amount: "0",
    usage_limit: "",
    start_date: "",
    expiry_date: "",
  });

  async function loadCoupons() {
    if (configError) {
      setError(configError);
      setLoading(false);
      return;
    }

    const { data, error } = await supabase.rpc(
      "list_business_coupons",
      { p_business_id: BUSINESS_ID }
    );

    if (error) setError(error.message);
    else setCoupons(data || []);

    setLoading(false);
  }

  useEffect(() => {
    loadCoupons();
  }, []);

  async function createCoupon(e) {
    e.preventDefault();
    setError("");
    setMessage("");

    if (!form.code.trim() || Number(form.discount_value) <= 0) {
      setError("Enter a coupon code and a valid discount value.");
      return;
    }

    if (
      form.discount_type === "PERCENTAGE" &&
      Number(form.discount_value) > 100
    ) {
      setError("Percentage discount cannot exceed 100%.");
      return;
    }

    setSaving(true);

    const { error } = await supabase.rpc("save_business_coupon", {
      p_business_id: BUSINESS_ID,
      p_code: form.code.trim().toUpperCase(),
      p_discount_type: form.discount_type,
      p_discount_value: Number(form.discount_value),
      p_minimum_order_amount: Number(form.minimum_order_amount || 0),
      p_usage_limit: form.usage_limit ? Number(form.usage_limit) : null,
      p_start_date: form.start_date
        ? new Date(form.start_date).toISOString()
        : null,
      p_expiry_date: form.expiry_date
        ? new Date(form.expiry_date).toISOString()
        : null,
      p_is_active: true,
    });

    if (error) {
      setError(error.message);
    } else {
      setMessage("Coupon created successfully!");
      setForm({
        code: "",
        discount_type: "PERCENTAGE",
        discount_value: "",
        minimum_order_amount: "0",
        usage_limit: "",
        start_date: "",
        expiry_date: "",
      });
      await loadCoupons();
    }

    setSaving(false);
  }

  async function toggleCoupon(coupon) {
    const { error } = await supabase
      .from("coupons")
      .update({ is_active: !coupon.is_active })
      .eq("id", coupon.id)
      .eq("business_id", BUSINESS_ID);

    if (error) setError(error.message);
    else await loadCoupons();
  }

  async function deleteCoupon(id) {
    if (!window.confirm("Delete this coupon?")) return;

    const { data, error } = await supabase.rpc(
      "delete_business_coupon",
      {
        p_business_id: BUSINESS_ID,
        p_coupon_id: id,
      }
    );

    if (error) setError(error.message);
    else if (!data) setError("Coupon could not be found.");
    else {
      setMessage("Coupon deleted.");
      await loadCoupons();
    }
  }

  const inputStyle = {
    width: "100%",
    padding: "11px 12px",
    border: "1px solid #dfe3eb",
    borderRadius: "8px",
    marginTop: "6px",
    fontSize: "14px",
    boxSizing: "border-box",
  };

  const labelStyle = {
    display: "block",
    fontSize: "13px",
    fontWeight: 600,
    marginBottom: "14px",
  };

  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <div className="eyebrow">ONLINE STORE</div>
          <h1>Coupons & Discounts</h1>
          <p>Create and manage promotional coupons for your customers.</p>
        </div>
        <TicketPercent size={28} />
      </div>

      {error && <div className="alert alert-error">{error}</div>}
      {message && <div className="alert alert-success">{message}</div>}

      <section className="content-card" style={{ padding: "24px", marginBottom: "24px" }}>
        <div className="section-heading">
          <div>
            <h2>Create a coupon</h2>
            <p>Set the discount and conditions for your promotion.</p>
          </div>
        </div>

        <form onSubmit={createCoupon}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "16px" }}>
            <label style={labelStyle}>
              Coupon code
              <input
                style={inputStyle}
                value={form.code}
                onChange={(e) => setForm({ ...form, code: e.target.value })}
                placeholder="e.g. SUMMER10"
                required
              />
            </label>

            <label style={labelStyle}>
              Discount type
              <select
                style={inputStyle}
                value={form.discount_type}
                onChange={(e) => setForm({ ...form, discount_type: e.target.value })}
              >
                <option value="PERCENTAGE">Percentage (%)</option>
                <option value="FIXED">Fixed amount (৳)</option>
              </select>
            </label>

            <label style={labelStyle}>
              Discount value
              <input
                style={inputStyle}
                type="number"
                min="0.01"
                step="0.01"
                value={form.discount_value}
                onChange={(e) => setForm({ ...form, discount_value: e.target.value })}
                placeholder="10"
                required
              />
            </label>

            <label style={labelStyle}>
              Minimum order amount (৳)
              <input
                style={inputStyle}
                type="number"
                min="0"
                step="0.01"
                value={form.minimum_order_amount}
                onChange={(e) => setForm({ ...form, minimum_order_amount: e.target.value })}
              />
            </label>

            <label style={labelStyle}>
              Usage limit
              <input
                style={inputStyle}
                type="number"
                min="1"
                value={form.usage_limit}
                onChange={(e) => setForm({ ...form, usage_limit: e.target.value })}
                placeholder="Unlimited"
              />
            </label>

            <label style={labelStyle}>
              Start date
              <input
                style={inputStyle}
                type="datetime-local"
                value={form.start_date}
                onChange={(e) => setForm({ ...form, start_date: e.target.value })}
              />
            </label>

            <label style={labelStyle}>
              Expiry date
              <input
                style={inputStyle}
                type="datetime-local"
                value={form.expiry_date}
                onChange={(e) => setForm({ ...form, expiry_date: e.target.value })}
              />
            </label>
          </div>

          <button className="button button-primary" type="submit" disabled={saving}>
            <Plus size={17} />
            {saving ? "Creating..." : "Create coupon"}
          </button>
        </form>
      </section>

      <section className="content-card" style={{ padding: "24px" }}>
        <div className="section-heading">
          <div>
            <h2>Existing coupons</h2>
            <p>{coupons.length} coupon(s) in your workspace.</p>
          </div>
          <button className="icon-button" onClick={loadCoupons} title="Refresh">
            <RefreshCw size={17} />
          </button>
        </div>

        {loading ? (
          <p>Loading coupons...</p>
        ) : coupons.length === 0 ? (
          <p>No coupons created yet.</p>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table className="employee-table">
              <thead>
                <tr>
                  <th>CODE</th>
                  <th>DISCOUNT</th>
                  <th>MINIMUM ORDER</th>
                  <th>USAGE</th>
                  <th>STATUS</th>
                  <th>ACTIONS</th>
                </tr>
              </thead>
              <tbody>
                {coupons.map((coupon) => (
                  <tr key={coupon.id}>
                    <td><strong>{coupon.code}</strong></td>
                    <td>
                      {coupon.discount_type === "PERCENTAGE"
                        ? `${coupon.discount_value}%`
                        : `৳${coupon.discount_value}`}
                    </td>
                    <td>৳{Number(coupon.minimum_order_amount || 0).toLocaleString()}</td>
                    <td>
                      {coupon.usage_count || 0} / {coupon.usage_limit ?? "∞"}
                    </td>
                    <td>
                      <button
                        type="button"
                        onClick={() => toggleCoupon(coupon)}
                        className="button"
                        style={{
                          padding: "6px 10px",
                          background: coupon.is_active ? "#dcfce7" : "#fee2e2",
                          color: coupon.is_active ? "#166534" : "#991b1b",
                        }}
                      >
                        {coupon.is_active ? "Active" : "Inactive"}
                      </button>
                    </td>
                    <td>
                      <button
                        className="icon-button delete-action"
                        title="Delete coupon"
                        onClick={() => deleteCoupon(coupon.id)}
                      >
                        <Trash2 size={16} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
