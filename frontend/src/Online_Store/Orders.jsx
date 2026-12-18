
import { useEffect, useState } from "react";
import { supabase, BUSINESS_ID, configError } from "../supabaseClient";
import { RefreshCw, ClipboardList } from "lucide-react";

export default function Orders() {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [updatingId, setUpdatingId] = useState("");

  useEffect(() => {
    loadOrders();
  }, []);

  async function loadOrders() {
    if (configError || !supabase || !BUSINESS_ID) {
      setError(configError || "Supabase is not configured.");
      setLoading(false);
      return;
    }

    setLoading(true);

    const { data, error } = await supabase.rpc("list_business_orders", {
      p_business_id: BUSINESS_ID,
    });

    if (error) {
      setError(error.message);
    } else {
      setOrders(data || []);
      setError("");
    }

    setLoading(false);
  }

  async function changeStatus(orderId, status) {
    setUpdatingId(orderId);
    setError("");

    const { error } = await supabase.rpc("update_order_status", {
      p_business_id: BUSINESS_ID,
      p_order_id: orderId,
      p_status: status,
    });

    if (error) {
      setError(error.message);
    } else {
      setOrders((current) =>
        current.map((order) =>
          order.id === orderId ? { ...order, status } : order
        )
      );
    }

    setUpdatingId("");
  }

  function formatDate(value) {
    return new Date(value).toLocaleString();
  }

  if (loading) {
    return <div style={{ padding: 30 }}>Loading orders...</div>;
  }

  return (
    <div style={styles.container}>
      <div style={styles.header}>
        <div>
          <h1>Order Management</h1>
          <p>View customer orders and update their status.</p>
        </div>

        <button style={styles.refreshButton} onClick={loadOrders}>
          <RefreshCw size={16} />
          Refresh
        </button>
      </div>

      {error && <div style={styles.error}>{error}</div>}

      {orders.length === 0 ? (
        <div style={styles.empty}>
          <ClipboardList size={35} />
          <h3>No orders yet</h3>
          <p>New customer orders will appear here.</p>
        </div>
      ) : (
        <div style={styles.list}>
          {orders.map((order) => (
            <article key={order.id} style={styles.card}>
              <div style={styles.orderHeader}>
                <div>
                  <h3>
                    Order ID: {order.id}
                  </h3>
                  <small>{formatDate(order.created_at)}</small>
                </div>

                <span style={styles.status}>
                  {order.status}
                </span>
              </div>

              <div style={styles.customer}>
                <strong>{order.customer_name}</strong>
                <p>{order.customer_phone}</p>
                <p>{order.delivery_address}</p>
              </div>

              <div style={styles.items}>
                <strong>Order items</strong>

                {order.items?.map((item, index) => (
                  <div key={index} style={styles.itemRow}>
                    <span>
                      {item.product_name} × {item.quantity}
                    </span>
                    <span>
                      ৳{Number(item.line_total).toFixed(2)}
                    </span>
                  </div>
                ))}
              </div>

              <div style={styles.totalRow}>
                <span>Cash on Delivery · Payment pending</span>
                <strong>
                  ৳{Number(order.total_amount).toFixed(2)}
                </strong>
              </div>

              <div style={styles.statusControls}>
                <label>Update status</label>

                <select
                    value={order.status}
                    disabled={updatingId === order.id}
                    onChange={(e) => changeStatus(order.id, e.target.value)}
                >
                    <option value="new">New</option>
                    <option value="confirmed">Confirmed</option>
                    <option value="packed">Packed</option>
                    <option value="shipped">Shipped</option>
                    <option value="delivered">Delivered</option>
                    <option value="cancelled">Cancelled</option>
                </select>

                {updatingId === order.id && (
                  <small>Updating...</small>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

const styles = {
  container: {
    padding: "30px",
    color: "#111827",
    background: "#f8fafc",
    minHeight: "100vh",
  },
  header: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 15,
    flexWrap: "wrap",
    marginBottom: 25,
  },
  refreshButton: {
    display: "flex",
    alignItems: "center",
    gap: 8,
    padding: "10px 15px",
    background: "#fff",
    border: "1px solid #e5e7eb",
    borderRadius: 8,
    cursor: "pointer",
    color: "#111827",
  },
  error: {
    background: "#fee2e2",
    color: "#991b1b",
    padding: 12,
    borderRadius: 8,
    marginBottom: 15,
  },
  empty: {
    textAlign: "center",
    padding: 50,
    background: "#fff",
    borderRadius: 12,
    color: "#6b7280",
  },
  list: {
    display: "grid",
    gap: 18,
  },
  card: {
    background: "#fff",
    border: "1px solid #e5e7eb",
    borderRadius: 12,
    padding: 20,
  },
  orderHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 10,
    flexWrap: "wrap",
    borderBottom: "1px solid #e5e7eb",
    paddingBottom: 12,
  },
  status: {
    background: "#eff6ff",
    color: "#1d4ed8",
    padding: "6px 10px",
    borderRadius: 20,
    textTransform: "capitalize",
    fontSize: 13,
  },
  customer: {
    padding: "15px 0",
    lineHeight: 1.5,
  },
  items: {
    borderTop: "1px solid #e5e7eb",
    borderBottom: "1px solid #e5e7eb",
    padding: "14px 0",
  },
  itemRow: {
    display: "flex",
    justifyContent: "space-between",
    gap: 10,
    paddingTop: 8,
  },
  totalRow: {
    display: "flex",
    justifyContent: "space-between",
    gap: 10,
    padding: "15px 0",
    flexWrap: "wrap",
  },
  statusControls: {
    display: "flex",
    alignItems: "center",
    gap: 12,
    flexWrap: "wrap",
  },
};
