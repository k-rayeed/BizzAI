
import { useEffect, useState } from "react";
import { supabase } from "../supabaseClient";

export default function PublicWebsite({ slug }) {
  const [website, setWebsite] = useState(null);
  const [products, setProducts] = useState([]);
  const [cart, setCart] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [customer, setCustomer] = useState({
    customer_name: "",
    customer_phone: "",
    delivery_address: "",
  });

  const [couponCode, setCouponCode] = useState("");
  const [appliedCoupon, setAppliedCoupon] = useState(null);
  const [couponMessage, setCouponMessage] = useState("");
  const [placingOrder, setPlacingOrder] = useState(false);
  const [orderSuccess, setOrderSuccess] = useState("");

  useEffect(() => {
    loadWebsite();
  }, [slug]);

  async function loadWebsite() {
    setLoading(true);
    setError("");

    const { data, error } = await supabase.rpc(
      "get_published_website",
      { p_slug: slug }
    );

    if (error || !data || data.length === 0) {
      setError(error?.message || "Website not found or not published.");
      setLoading(false);
      return;
    }

    const site = data[0];
    setWebsite(site);

    const { data: productData, error: productError } =
      await supabase.rpc("list_storefront_products", {
        p_business_id: site.business_id,
      });

    if (productError) {
      setError(productError.message);
    } else {
      setProducts(productData || []);
    }

    setLoading(false);
  }

  const cartTotal = cart.reduce(
    (total, item) => total + Number(item.price) * item.quantity,
    0
  );

  const discountAmount = Number(
    appliedCoupon?.discount_amount || 0
  );

  const finalTotal = Math.max(0, cartTotal - discountAmount);

  function addToCart(product) {
    if (Number(product.stock_quantity) <= 0) return;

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

      return [...currentCart, { ...product, quantity: 1 }];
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

    setAppliedCoupon(null);
    setCouponMessage("");
  }

  async function applyCoupon() {
    if (!couponCode.trim()) {
      setCouponMessage("Enter a coupon code.");
      return;
    }

    const { data, error } = await supabase.rpc("validate_coupon", {
      p_business_id: website.business_id,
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
      `Coupon applied! You save ৳${Number(data.discount_amount).toFixed(2)}`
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
    setOrderSuccess("");

    const { data, error } = await supabase.rpc("place_order", {
      p_business_id: website.business_id,
      p_customer_name: customer.customer_name,
      p_customer_phone: customer.customer_phone,
      p_delivery_address: customer.delivery_address,
      p_items: cart.map((item) => ({
        product_id: item.id,
        quantity: item.quantity,
      })),
      p_coupon_code: appliedCoupon?.code || null,
    });

    if (error) {
      setError(error.message);
      setPlacingOrder(false);
      return;
    }

    setOrderSuccess(
      `Order placed successfully! Your Order ID is ${data.order_id}`
    );

    setCart([]);
    setCustomer({
      customer_name: "",
      customer_phone: "",
      delivery_address: "",
    });
    setCouponCode("");
    setAppliedCoupon(null);
    setCouponMessage("");

    await loadWebsite();
    setPlacingOrder(false);
  }

  if (loading) {
    return <p style={{ padding: "30px" }}>Loading website...</p>;
  }

  if (error && !website) {
    return <h2 style={{ padding: "30px" }}>{error}</h2>;
  }

  const classic = website.template === "classic";

  const styles = {
    page: {
      minHeight: "100vh",
      background: classic ? "#f7f3eb" : "#f8fafc",
      color: classic ? "#342b22" : "#172033",
      fontFamily: classic ? "Georgia, serif" : "Arial, sans-serif",
    },
    section: {
      padding: "55px 8%",
      textAlign: "center",
    },
    banner: {
      padding: "100px 8%",
      textAlign: "center",
      background: classic ? "#e8d9c3" : "#172033",
      color: classic ? "#342b22" : "#ffffff",
    },
    heading: {
      fontSize: "32px",
      marginBottom: "15px",
    },
    productGrid: {
      display: "grid",
      gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
      gap: "20px",
      marginTop: "30px",
    },
    product: {
      background: "#ffffff",
      color: "#172033",
      padding: "20px",
      borderRadius: "8px",
      border: "1px solid #e5e7eb",
    },
    button: {
      padding: "10px 16px",
      background: "#172033",
      color: "#ffffff",
      border: "none",
      borderRadius: "6px",
      cursor: "pointer",
      marginTop: "10px",
    },
    input: {
      width: "100%",
      padding: "11px",
      margin: "7px 0 14px",
      border: "1px solid #ccc",
      borderRadius: "6px",
      boxSizing: "border-box",
    },
    cartBox: {
      maxWidth: "650px",
      margin: "35px auto 0",
      padding: "24px",
      background: "#ffffff",
      color: "#172033",
      borderRadius: "10px",
      border: "1px solid #e5e7eb",
      textAlign: "left",
    },
  };

  function renderSection(section) {
    switch (section) {
      case "banner":
        return (
          <section style={styles.banner} key="banner">
            <h1 style={{ fontSize: "42px" }}>
              {website.banner_title}
            </h1>
            <p>{website.banner_text}</p>
          </section>
        );

      case "about":
        return (
          <section style={styles.section} key="about">
            <h2 style={styles.heading}>About Us</h2>
            <p>{website.about_text || "Welcome to our business."}</p>
          </section>
        );

      case "products":
        return (
          <section style={styles.section} key="products">
            <h2 style={styles.heading}>Our Products</h2>

            <div style={styles.productGrid}>
              {products.map((product) => (
                <div style={styles.product} key={product.id}>
                  <h3>{product.name}</h3>
                  <p>{product.description}</p>

                  <strong>
                    ৳{Number(product.price).toFixed(2)}
                  </strong>

                  <p>
                    {Number(product.stock_quantity) > 0
                      ? `Stock: ${product.stock_quantity}`
                      : "Out of stock"}
                  </p>

                  <button
                    style={{
                      ...styles.button,
                      opacity:
                        Number(product.stock_quantity) <= 0 ? 0.5 : 1,
                    }}
                    disabled={Number(product.stock_quantity) <= 0}
                    onClick={() => addToCart(product)}
                  >
                    Add to Cart
                  </button>
                </div>
              ))}

              {products.length === 0 && (
                <p>No products available.</p>
              )}
            </div>

            <div style={styles.cartBox}>
              <h2>Your Shopping Cart ({cart.length})</h2>

              {cart.length === 0 ? (
                <p>Your cart is empty.</p>
              ) : (
                <>
                  {cart.map((item) => (
                    <div
                      key={item.id}
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: "12px",
                        borderBottom: "1px solid #eee",
                        padding: "12px 0",
                      }}
                    >
                      <div>
                        <strong>{item.name}</strong>
                        <p>
                          ৳{Number(item.price).toFixed(2)} ×{" "}
                          {item.quantity}
                        </p>
                      </div>

                      <div>
                        <button
                          onClick={() => changeQuantity(item.id, -1)}
                        >
                          −
                        </button>

                        <strong style={{ margin: "0 10px" }}>
                          {item.quantity}
                        </strong>

                        <button
                          disabled={item.quantity >= item.stock_quantity}
                          onClick={() => changeQuantity(item.id, 1)}
                        >
                          +
                        </button>
                      </div>
                    </div>
                  ))}

                  <h3>
                    Subtotal: ৳{cartTotal.toFixed(2)}
                  </h3>

                  <div>
                    <input
                      style={styles.input}
                      value={couponCode}
                      onChange={(e) => setCouponCode(e.target.value)}
                      placeholder="Enter coupon code"
                    />

                    <button
                      style={styles.button}
                      onClick={applyCoupon}
                    >
                      Apply Coupon
                    </button>

                    {couponMessage && <p>{couponMessage}</p>}
                  </div>

                  {discountAmount > 0 && (
                    <p>
                      Discount: -৳{discountAmount.toFixed(2)}
                    </p>
                  )}

                  <h2>Total: ৳{finalTotal.toFixed(2)}</h2>

                  <h3>Checkout</h3>

                  <form onSubmit={placeOrder}>
                    <label>Full Name</label>
                    <input
                      style={styles.input}
                      required
                      value={customer.customer_name}
                      onChange={(e) =>
                        setCustomer({
                          ...customer,
                          customer_name: e.target.value,
                        })
                      }
                      placeholder="Your full name"
                    />

                    <label>Phone Number</label>
                    <input
                      style={styles.input}
                      required
                      value={customer.customer_phone}
                      onChange={(e) =>
                        setCustomer({
                          ...customer,
                          customer_phone: e.target.value,
                        })
                      }
                      placeholder="Your phone number"
                    />

                    <label>Delivery Address</label>
                    <textarea
                      style={styles.input}
                      required
                      rows="3"
                      value={customer.delivery_address}
                      onChange={(e) =>
                        setCustomer({
                          ...customer,
                          delivery_address: e.target.value,
                        })
                      }
                      placeholder="Your delivery address"
                    />

                    <p>
                      **Payment Method:** Cash on Delivery (COD)
                    </p>

                    <button
                      type="submit"
                      style={styles.button}
                      disabled={placingOrder}
                    >
                      {placingOrder ? "Placing Order..." : "Place Order"}
                    </button>
                  </form>
                </>
              )}
            </div>
          </section>
        );

      case "contact":
        return (
          <section style={styles.section} key="contact">
            <h2 style={styles.heading}>Contact Us</h2>
            <p>
              {website.contact_text ||
                "Contact us for more information."}
            </p>
          </section>
        );

      default:
        return null;
    }
  }

  return (
    <div style={styles.page}>
      {orderSuccess && (
        <div
          style={{
            padding: "20px",
            background: "#dcfce7",
            color: "#166534",
            textAlign: "center",
          }}
        >
          <strong>{orderSuccess}</strong>
        </div>
      )}

      {error && (
        <p style={{ padding: "15px", color: "red", textAlign: "center" }}>
          {error}
        </p>
      )}

      {(website.section_order || [
        "banner",
        "about",
        "products",
        "contact",
      ]).map(renderSection)}

      <footer
        style={{
          ...styles.section,
          background: "#172033",
          color: "#fff",
        }}
      >
        <p>Powered by BizzAI</p>
      </footer>
    </div>
  );
}
