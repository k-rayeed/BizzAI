
import { useEffect, useState } from "react";
import { supabase } from "../supabaseClient";

export default function PublicWebsite({ slug }) {
  const [website, setWebsite] = useState(null);
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    loadWebsite();
  }, [slug]);

  async function loadWebsite() {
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

    if (!productError) {
      setProducts(productData || []);
    }

    setLoading(false);
  }

  if (loading) return <p style={{ padding: "30px" }}>Loading website...</p>;

  if (error) {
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
  };

  function renderSection(section) {
    switch (section) {
      case "banner":
        return (
          <section style={styles.banner} key="banner">
            <h1 style={{ fontSize: "42px" }}>{website.banner_title}</h1>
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
                </div>
              ))}
              {products.length === 0 && <p>No products available.</p>}
            </div>
          </section>
        );

      case "contact":
        return (
          <section style={styles.section} key="contact">
            <h2 style={styles.heading}>Contact Us</h2>
            <p>{website.contact_text || "Contact us for more information."}</p>
          </section>
        );

      default:
        return null;
    }
  }

  return (
    <div style={styles.page}>
      {website.section_order.map(renderSection)}
      <footer style={{ ...styles.section, background: "#172033", color: "#fff" }}>
        <p>Powered by BizzAI</p>
      </footer>
    </div>
  );
}
  