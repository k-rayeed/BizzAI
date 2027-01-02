
import { useEffect, useState } from "react";
import { supabase, BUSINESS_ID, configError } from "../supabaseClient";
import { ShoppingCart, Plus, Minus, Store } from "lucide-react";

export default function Storefront() {
  const [products, setProducts] = useState([]);
  const [cart, setCart] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [showCart, setShowCart] = useState(false);
  const [showCheckout, setShowCheckout] = useState(false);
  const [placingOrder, setPlacingOrder] = useState(false);
  const [couponCode, setCouponCode] = useState("");
  const [appliedCoupon, setAppliedCoupon] = useState(null);
  const [couponMessage, setCouponMessage] = useState("");
  const [orderSuccess, setOrderSuccess] = useState("");
  const [checkoutForm, setCheckoutForm] = useState({
    customer_name: "",
    customer_phone: "",
    delivery_address: "",
  });

  useEffect(() => {
    loadProducts();
  }, []);

  async function loadProducts() {
    if (configError || !supabase || !BUSINESS_ID) {
      setError(configError || "Supabase is not configured.");
      setLoading(false);
      return;
    }

    const { data, error } = await supabase.rpc(
      "list_storefront_products",
      { p_business_id: BUSINESS_ID }
    );

    if (error) {
      setError(error.message);
    } else {
      setProducts(data || []);
    }

    setLoading(false);
  }

  function addToCart(product) {
    setCart((currentCart) => {
      const existing = currentCart.find(
        (item) => item.id === product.id
      );

      if (existing) {
        if (existing.quantity >= product.stock_quantity) {
          return currentCart;
        }

        return currentCart.map((item) =>
          item.id === product.id
            ? { ...item, quantity: item.quantity + 1 }
            : item
        );
      }

      return [
        ...currentCart,
        { ...product, quantity: 1 },
      ];
    });
  }

  function changeQuantity(productId, amount) {
    setCart((currentCart) =>
      currentCart
        .map((item) =>
          item.id === productId
            ? { ...item, quantity: item.quantity + amount }
            : item
        )
        .filter((item) => item.quantity > 0)
    );
  }
  async function applyCoupon() {
    if (!couponCode.trim()) {
      setCouponMessage("Enter coupon code");
      return;
    }

    const { data, error } = await supabase.rpc("validate_coupon", {
      p_business_id: BUSINESS_ID,
      p_code: couponCode.trim(),
      p_subtotal: cartTotal,
    });

    if (error) {
      setAppliedCoupon(null);
      setCouponMessage(error.message);
      return;
    }

    setAppliedCoupon(data);
    setCouponMessage(
      `Coupon applied! You save Taka${Number(data.discount_amount).toFixed(2)}`
    );
  }

  async function placeOrder(event) {
    event.preventDefault();

    if (cart.length === 0) {
      setError("Your cart is empty.");
      return;
    }

    setPlacingOrder(true);
    setError("");

    const { data, error } = await supabase.rpc("place_order", {
      p_business_id: BUSINESS_ID,
      p_customer_name: checkoutForm.customer_name,
      p_customer_phone: checkoutForm.customer_phone,
      p_delivery_address: checkoutForm.delivery_address,
      p_items: cart.map((item) => ({
        product_id: item.id,
        quantity: item.quantity,
      })),
      p_coupon_code: appliedCoupon?.code || null,
    });

    setPlacingOrder(false);

    if (error) {
      setError(error.message);
      return;
    }

    setOrderSuccess(
      `Order placed successfully! Order ID: ${data.order_id}`
    );

    setCart([]);
    setCouponCode("");
    setAppliedCoupon(null);
    setCouponMessage("");
    setShowCheckout(false);
    setShowCart(false);
    await loadProducts();
  }

  const cartCount = cart.reduce(
    (total, item) => total + item.quantity,
    0
  );

  const cartTotal = cart.reduce(
    (total, item) =>
      total + Number(item.price) * item.quantity,
    0
  );

  if (loading) {
    return <div style={{ padding: 30 }}>Loading products...</div>;
  }

  if (error) {
    return (
      <div style={{ padding: 30, color: "red" }}>
        Error loading products: {error}
      </div>
    );
  }

  return (
    <div style={styles.container}>
      <header style={styles.header}>
        <div style={styles.brand}>
          <Store size={25} />
          <h1>Online Store</h1>
        </div>

        <button
          style={styles.cartSummary}
          onClick={() => setShowCart(true)}
        >
          <ShoppingCart size={20} />
          <span>{cartCount} items</span>
          <strong>৳{cartTotal.toFixed(2)}</strong>
        </button>
      </header>

      {orderSuccess && (
        <div style={{
          padding: "15px",
          background: "#dcfce7",
          color: "#166534",
          borderRadius: "8px",
          marginBottom: "20px",
        }}>
          {orderSuccess}
          <button
            onClick={() => setOrderSuccess("")}
            style={{ marginLeft: "15px" }}
          >
            Close
          </button>
        </div>
      )}

      <section style={styles.intro}>
        <h2>Welcome to Our Store</h2>
        <p>Browse our products and add your favourites to the cart.</p>
      </section>

      <section style={styles.productSection}>
        <h2>Our Products</h2>

        {products.length === 0 ? (
          <p>No products are currently available.</p>
        ) : (
          <div style={styles.grid}>
            {products.map((product) => {
              const cartItem = cart.find(
                (item) => item.id === product.id
              );

              const quantity = cartItem?.quantity || 0;

              const primaryImage =
                product.images?.find((image) => image.is_primary) ||
                product.images?.[0];

              return (
                <div key={product.id} style={styles.card}>
                  {primaryImage?.image_url ? (
                    <img
                      src={primaryImage.image_url}
                      alt={product.name}
                      style={styles.image}
                    />
                  ) : (
                    <div style={styles.imagePlaceholder}>
                      No Image
                    </div>
                  )}

                  <div style={styles.cardContent}>
                    <h3>{product.name}</h3>

                    <p style={styles.description}>
                      {product.description || "No description available."}
                    </p>

                    <h3 style={styles.price}>
                      ৳{Number(product.price).toFixed(2)}
                    </h3>

                    <p style={styles.stock}>
                      {product.stock_quantity} available
                    </p>

                    {quantity === 0 ? (
                      <button
                        style={styles.addButton}
                        onClick={() => addToCart(product)}
                      >
                        <Plus size={17} /> Add to Cart
                      </button>
                    ) : (
                      <div style={styles.quantityControl}>
                        <button
                          onClick={() => changeQuantity(product.id, -1)}
                        >
                          <Minus size={16} />
                        </button>

                        <strong>{quantity}</strong>

                        <button
                          onClick={() => addToCart(product)}
                          disabled={quantity >= product.stock_quantity}
                        >
                          <Plus size={16} />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      
      </section>

      {showCart && (
        <div style={styles.cartOverlay}>
          <div style={styles.cartPanel}>
            <div style={styles.cartHeading}>
              <h2>Your Shopping Cart</h2>
              <button onClick={() => setShowCart(false)}>
                Continue Shopping
              </button>
            </div>

            {cart.length === 0 ? (
              <p>Your cart is empty.</p>
            ) : (
              cart.map((item) => (
                <div key={item.id} style={styles.cartItem}>
                  <div>
                    <strong>{item.name}</strong>
                    <p>৳{Number(item.price).toFixed(2)} each</p>
                    <strong>
                      ৳{(Number(item.price) * item.quantity).toFixed(2)}
                    </strong>
                  </div>

                  <div style={styles.quantityControl}>
                    <button
                      onClick={() => changeQuantity(item.id, -1)}
                    >
                      <Minus size={16} />
                    </button>

                    <strong>{item.quantity}</strong>

                    <button
                      onClick={() => addToCart(item)}
                      disabled={item.quantity >= item.stock_quantity}
                    >
                      <Plus size={16} />
                    </button>

                    <button
                      onClick={() =>
                        changeQuantity(item.id, -item.quantity)
                      }
                    >
                      Remove
                    </button>
                  </div>
                </div>
              ))
            )}

            <div style={styles.cartFooter}>
              <h3>Total: ৳{cartTotal.toFixed(2)}</h3>
              <button
                style={styles.addButton}
                disabled={cart.length === 0}
                onClick={() => {
                  setShowCart(false);
                  setShowCheckout(true);
                }}
              >
                Proceed to Checkout
              </button>
            </div>
          </div>
        </div>
      )}


      {showCheckout && (
        <div style={styles.cartOverlay}>
          <div style={styles.cartPanel}>
            <div style={styles.cartHeading}>
              <h2>Checkout</h2>
              <button onClick={() => setShowCheckout(false)}>
                Back to Store
              </button>
            </div>

            <form onSubmit={placeOrder}>
              <h3>Delivery Information</h3>

              <label style={styles.formLabel}>
                Full Name
                <input
                  style={styles.formInput}
                  type="text"
                  required
                  value={checkoutForm.customer_name}
                  onChange={(e) =>
                    setCheckoutForm({
                      ...checkoutForm,
                      customer_name: e.target.value,
                    })
                  }
                  placeholder="Enter your full name"
                />
              </label>

              <label style={styles.formLabel}>
                Phone Number
                <input
                  style={styles.formInput}
                  type="tel"
                  required
                  value={checkoutForm.customer_phone}
                  onChange={(e) =>
                    setCheckoutForm({
                      ...checkoutForm,
                      customer_phone: e.target.value,
                    })
                  }
                  placeholder="Enter your phone number"
                />
              </label>

              <label style={styles.formLabel}>
                Delivery Address
                <textarea
                  style={styles.formInput}
                  required
                  rows="3"
                  value={checkoutForm.delivery_address}
                  onChange={(e) =>
                    setCheckoutForm({
                      ...checkoutForm,
                      delivery_address: e.target.value,
                    })
                  }
                  placeholder="Enter your complete delivery address"
                />
              </label>

              <div style={{ margin: "20px 0" }}>
                <label style={styles.formLabel}>
                  Coupon Code
                  <input
                    style={styles.formInput}
                    type="text"
                    value={couponCode}
                    onChange={(e) => {
                      setCouponCode(e.target.value);
                      setAppliedCoupon(null);
                      setCouponMessage("");
                    }}
                    placeholder="Enter coupon code"
                  />
                </label>

                <button
                  type="button"
                  onClick={applyCoupon}
                  style={styles.addButton}
                >
                  Apply Coupon
                </button>

                {couponMessage && <p>{couponMessage}</p>}
              </div>

              <div style={styles.paymentBox}>
                <h3>Payment Method</h3>
                <p>Cash on Delivery (COD)</p>
                <small>Pay when your order arrives.</small>
              </div>

              <div style={{ margin: "20px 0" }}>
                <p>Subtotal: ৳{cartTotal.toFixed(2)}</p>

                {appliedCoupon && (
                  <p style={{ color: "#16a34a" }}>
                    Discount: -৳{Number(appliedCoupon.discount_amount).toFixed(2)}
                  </p>
                )}

                <h3>
                  Total: ৳
                  {(cartTotal - Number(appliedCoupon?.discount_amount || 0)).toFixed(2)}
                </h3>
              </div>

              <button
                type="submit"
                style={styles.addButton}
                disabled={placingOrder}
              >
                {placingOrder ? "Placing Order..." : "Place Order"}
              </button>
            </form>
          </div>
        </div>
      )}

    </div>

  );
}

const styles = {
  container: {
    padding: "30px",
    background: "#f8fafc",
    minHeight: "100vh",
    color: "#111827",
  },
  header: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: "15px",
    paddingBottom: "20px",
    borderBottom: "1px solid #e5e7eb",
  },
  brand: {
    display: "flex",
    alignItems: "center",
    gap: "10px",
  },
  cartSummary: {
    display: "flex",
    alignItems: "center",
    gap: "12px",
    background: "#fff",
    padding: "12px 18px",
    borderRadius: "10px",
    border: "1px solid #e5e7eb",
    cursor: "pointer",
    color: "#111827",
    fontSize: "14px",
  },
  intro: {
    padding: "35px 0",
  },
  productSection: {
    marginTop: "10px",
  },
  grid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fill, minmax(230px, 1fr))",
    gap: "22px",
    marginTop: "20px",
  },
  card: {
    background: "#fff",
    border: "1px solid #e5e7eb",
    borderRadius: "12px",
    overflow: "hidden",
  },
  image: {
    width: "100%",
    height: "190px",
    objectFit: "cover",
  },
  imagePlaceholder: {
    height: "190px",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    background: "#e5e7eb",
    color: "#6b7280",
  },
  cardContent: {
    padding: "18px",
  },
  description: {
    color: "#6b7280",
    minHeight: "40px",
  },
  price: {
    color: "#2563eb",
  },
  stock: {
    fontSize: "13px",
    color: "#16a34a",
  },
  addButton: {
    width: "100%",
    padding: "11px",
    background: "#2563eb",
    color: "#fff",
    border: "none",
    borderRadius: "7px",
    cursor: "pointer",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    gap: "7px",
  },
  quantityControl: {
    display: "flex",
    justifyContent: "center",
    alignItems: "center",
    gap: "20px",
    padding: "8px",
  },
  cartOverlay: {
    position: "fixed",
    inset: 0,
    background: "rgba(0,0,0,0.5)",
    display: "flex",
    justifyContent: "center",
    alignItems: "center",
    zIndex: 1000,
    padding: "20px",
  },
  cartPanel: {
    background: "#fff",
    color: "#111827",
    width: "100%",
    maxWidth: "650px",
    maxHeight: "85vh",
    overflowY: "auto",
    borderRadius: "12px",
    padding: "25px",
  },
  cartHeading: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: "10px",
    marginBottom: "20px",
  },
  cartItem: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: "15px",
    padding: "18px 0",
    borderBottom: "1px solid #e5e7eb",
    flexWrap: "wrap",
  },
  cartFooter: {
    marginTop: "20px",
  },
  formLabel: {
  display: "flex",
  flexDirection: "column",
  gap: "7px",
  marginBottom: "18px",
  fontWeight: "600",
},
formInput: {
  padding: "12px",
  border: "1px solid #d1d5db",
  borderRadius: "7px",
  fontSize: "14px",
  width: "100%",
  boxSizing: "border-box",
  color: "#111827",
  background: "#fff",
},
paymentBox: {
  background: "#f0fdf4",
  border: "1px solid #bbf7d0",
  padding: "15px",
  borderRadius: "8px",
  margin: "20px 0",
},

};
