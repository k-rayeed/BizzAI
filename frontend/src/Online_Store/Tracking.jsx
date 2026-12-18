
import { useState } from "react";
import { supabase } from "../supabaseClient";
import { PackageSearch, Truck } from "lucide-react";

export default function Tracking() {
  const [orderId, setOrderId] = useState("");
  const [order, setOrder] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function trackOrder(e) {
    e.preventDefault();
    setLoading(true);
    setError("");
    setOrder(null);

    const { data, error } = await supabase.rpc(
      "track_customer_order",
      {
        p_order_id: orderId.trim(),
      }
    );

    if (error) {
      setError("Unable to find this order. Please check your Order ID.");
    } else if (!data?.found) {
      setError("No order found with this ID. Please check and try again.");
    } else {
      setOrder(data);
    }

    setLoading(false);
  }

  return (
    <div style={styles.container}>
      <div style={styles.card}>
        <PackageSearch size={40} color="#2563eb" />

        <h1>Track Your Order</h1>
        <p>Enter your Order ID to check your order status.</p>

        <form onSubmit={trackOrder}>
          <label>Order ID</label>
          <input
            value={orderId}
            onChange={(e) => setOrderId(e.target.value)}
            placeholder="Enter your order ID"
            required
          />

          <button type="submit" disabled={loading}>
            {loading ? "Checking..." : "Track Order"}
          </button>
        </form>

        {error && <p style={styles.error}>{error}</p>}

        {order && (
          <div style={styles.result}>
            <Truck size={30} color="#2563eb" />
            <h3>Order Found!</h3>
            <p>Order ID: {order.order_id}</p>

            <h2 style={{ textTransform: "capitalize" }}>
              {order.status}
            </h2>

            <p>Total: ৳{Number(order.total_amount).toFixed(2)}</p>

            <h4>Ordered Products</h4>
            {order.items?.map((item, index) => (
              <p key={index}>
                {item.product_name} × {item.quantity}
              </p>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

const styles = {
  container: {
    minHeight: "100vh",
    background: "#f8fafc",
    padding: 30,
    display: "flex",
    justifyContent: "center",
    alignItems: "flex-start",
  },
  card: {
    background: "#fff",
    padding: 30,
    borderRadius: 12,
    width: "100%",
    maxWidth: 500,
    color: "#111827",
    boxShadow: "0 2px 10px rgba(0,0,0,0.06)",
  },
  error: {
    color: "#dc2626",
    marginTop: 15,
  },
  result: {
    marginTop: 25,
    padding: 20,
    background: "#f1f5f9",
    borderRadius: 10,
  },
};
