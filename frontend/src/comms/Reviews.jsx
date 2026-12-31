
import { useEffect, useState } from "react";
import { supabase, BUSINESS_ID } from "../supabaseClient";

export default function Reviews() {
  const isCustomerView =
    new URLSearchParams(window.location.search).get("review") === "1";

  const [reviews, setReviews] = useState([]);
  const [products, setProducts] = useState([]);
  const [publicReviews, setPublicReviews] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const [form, setForm] = useState({
    product: "",
    customer_email: "",
    rating: "5",
    comment: "",
  });

  async function loadProducts() {
    const { data, error } = await supabase.rpc("list_products", {
      p_business_id: BUSINESS_ID,
    });

    if (error) throw error;
    setProducts(data || []);
  }

  async function loadPublicReviews() {
    const { data } = await supabase
      .from("cc_reviews")
      .select("*")
      .eq("business_id", BUSINESS_ID)
      .eq("hidden", false)
      .order("created_at", { ascending: false });
    setPublicReviews(data || []);
  }

  async function loadReviews() {
    setLoading(true);
    setError("");

    const { data, error } = await supabase
      .from("cc_reviews")
      .select("*")
      .eq("business_id", BUSINESS_ID)
      .order("created_at", { ascending: false });

    if (error) {
      setError(error.message);
    } else {
      setReviews(data || []);
    }

    setLoading(false);
  }

  useEffect(() => {
    if (!supabase || !BUSINESS_ID) {
      setError("Supabase or Business ID is not configured.");
      setLoading(false);
      return;
    }

    if (isCustomerView) {
      loadPublicReviews();
      loadProducts()
        .catch((err) => setError(err.message))
        .finally(() => setLoading(false));
    } else {
      loadReviews();
    }
  }, []);

  async function submitReview(e) {
    e.preventDefault();
    setError("");
    setMessage("");

        const { inserterror } = await supabase.rpc("submit_review", {
      p_business_id: BUSINESS_ID,
      p_product: form.product,
      p_email: form.customer_email,
      p_phone: form.customer_phone,
      p_rating: Number(form.rating),
      p_comment: form.comment.trim(),
    });
    if (!customers?.some((c) => c.email === form.customer_email.trim().toLowerCase())) {
      setError("Only existing customers can review.");
      return;
    }

    const { error } = await supabase.from("cc_reviews").insert({
      business_id: BUSINESS_ID,
      product: form.product,
      customer_email: form.customer_email.trim().toLowerCase(),
      rating: Number(form.rating),
      comment: form.comment.trim(),
    });

    if (error) {
      setError(error.message);
      return;
    }

    setMessage("Your review has been submitted!");
    loadPublicReviews();
    setForm({
      product: "",
      customer_email: "",
      rating: "5",
      comment: "",
    });
  }

  async function saveReply(reviewId, reply) {
    const { error } = await supabase
      .from("cc_reviews")
      .update({ reply })
      .eq("id", reviewId)
      .eq("business_id", BUSINESS_ID);

    if (error) {
      setError(error.message);
      return;
    }

    loadReviews();
  }

  async function toggleHidden(review) {
    const { error } = await supabase
      .from("cc_reviews")
      .update({ hidden: !review.hidden })
      .eq("id", review.id)
      .eq("business_id", BUSINESS_ID);

    if (error) {
      setError(error.message);
      return;
    }

    loadReviews();
  }

  if (loading) {
    return <div style={{ padding: 30 }}>Loading reviews...</div>;
  }

  // CUSTOMER REVIEW FORM
  if (isCustomerView) {
    return (
      <div style={{ padding: 30, maxWidth: 600 }}>
        <h1>Write a Review</h1>
        <p>Share your experience with this product.</p>

        {error && <p style={{ color: "red" }}>{error}</p>}
        {message && <p style={{ color: "green" }}>{message}</p>}

        {publicReviews.map((r) => (
          <div key={r.id} style={{ borderBottom: "1px solid #eee", padding: "10px 0" }}>
            <strong>{r.product}</strong> · {"★".repeat(r.rating)}
            <p>{r.comment}</p>
            {r.reply && <p><em>Business reply: {r.reply}</em></p>}
          </div>
        ))}

        <form onSubmit={submitReview}>
          <label>Product</label>
          <select
            required
            value={form.product}
            onChange={(e) =>
              setForm({ ...form, product: e.target.value })
            }
            style={fieldStyle}
          >
            <option value="">Select a product</option>
            {products.map((product) => (
              <option key={product.id} value={product.name}>
                {product.name}
              </option>
            ))}
          </select>

          <label>Your email</label>
          <input
            required
            type="email"
            value={form.customer_email}
            onChange={(e) =>
              setForm({ ...form, customer_email: e.target.value })
            }
            style={fieldStyle}
          />

          <label>Phone number you ordered with</label>
          <input
            required
            value={form.customer_phone}
            onChange={(e) => setForm({ ...form, customer_phone: e.target.value })}
            style={fieldStyle}
          />

          <label>Rating</label>
          <select
            value={form.rating}
            onChange={(e) =>
              setForm({ ...form, rating: e.target.value })
            }
            style={fieldStyle}
          >
            <option value="5">5 - Excellent</option>
            <option value="4">4 - Good</option>
            <option value="3">3 - Average</option>
            <option value="2">2 - Poor</option>
            <option value="1">1 - Very poor</option>
          </select>

          <label>Your review</label>
          <textarea
            required
            maxLength={1000}
            value={form.comment}
            onChange={(e) =>
              setForm({ ...form, comment: e.target.value })
            }
            placeholder="Write your experience..."
            style={{ ...fieldStyle, minHeight: 120 }}
          />

          <button type="submit">Submit Review</button>
        </form>
      </div>
    );
  }

  // BUSINESS REVIEW MANAGEMENT
  return (
    <div style={{ padding: 30 }}>
      <div style={{
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
      }}>
        <div>
          <h1>Customer Reviews</h1>
          <p>View and manage customer feedback.</p>
        </div>

        <button onClick={loadReviews}>Refresh</button>
      </div>

      {error && <p style={{ color: "red" }}>{error}</p>}

      {reviews.length === 0 ? (
        <p>No reviews have been submitted yet.</p>
      ) : (
        reviews.map((review) => (
          <ReviewCard
            key={review.id}
            review={review}
            onReply={saveReply}
            onToggleHidden={toggleHidden}
          />
        ))
      )}
    </div>
  );
}

function ReviewCard({ review, onReply, onToggleHidden }) {
  const [reply, setReply] = useState(review.reply || "");

  return (
    <div style={{
      border: "1px solid #ddd",
      borderRadius: 10,
      padding: 20,
      marginTop: 20,
      maxWidth: 800,
      opacity: review.hidden ? 0.6 : 1,
    }}>
      <h3>{review.product}</h3>

      <p>
        <strong>{review.customer_email}</strong>
      </p>

      <p style={{ color: "#d69e00" }}>
        {"★".repeat(review.rating)}
        {"☆".repeat(5 - review.rating)}
      </p>

      <p>{review.comment}</p>

      <small>
        {review.created_at
          ? new Date(review.created_at).toLocaleDateString()
          : ""}
      </small>

      <div style={{ marginTop: 15 }}>
        <label>Business reply</label>
        <textarea
          value={reply}
          onChange={(e) => setReply(e.target.value)}
          placeholder="Write a response..."
          style={{ ...fieldStyle, minHeight: 80 }}
        />

        <button onClick={() => onReply(review.id, reply)}>
          Save Reply
        </button>

        <button
          onClick={() => onToggleHidden(review)}
          style={{ marginLeft: 10 }}
        >
          {review.hidden ? "Unhide Review" : "Hide Review"}
        </button>
      </div>
    </div>
  );
}

const fieldStyle = {
  display: "block",
  width: "100%",
  boxSizing: "border-box",
  padding: 10,
  margin: "8px 0 18px",
  border: "1px solid #ccc",
  borderRadius: 6,
};
