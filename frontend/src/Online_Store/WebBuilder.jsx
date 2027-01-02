
import { useEffect, useState } from "react";
import { supabase, BUSINESS_ID, configError } from "../supabaseClient";

const DEFAULT_ORDER = ["banner", "about", "products", "contact"];

const SECTION_NAMES = {
  banner: "Banner",
  about: "About",
  products: "Products",
  contact: "Contact",
};

export default function WebBuilder() {
  const [slug, setSlug] = useState("acme-workspace");
  const [template, setTemplate] = useState("modern");
  const [bannerTitle, setBannerTitle] = useState("Welcome to our store");
  const [bannerText, setBannerText] = useState("Discover our products.");
  const [aboutText, setAboutText] = useState("");
  const [contactText, setContactText] = useState("");
  const [sectionOrder, setSectionOrder] = useState(DEFAULT_ORDER);
  const [isPublished, setIsPublished] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    loadWebsite();
  }, []);

  async function loadWebsite() {
    if (configError || !supabase) {
      setMessage(configError || "Supabase is not configured.");
      setLoading(false);
      return;
    }

    const { data, error } = await supabase.rpc(
      "get_business_website",
      { p_business_id: BUSINESS_ID }
    );

    if (error) {
      setMessage(error.message);
    } else if (data && data.length > 0) {
      const site = data[0];

      setSlug(site.slug || "acme-workspace");
      setTemplate(site.template || "modern");
      setBannerTitle(site.banner_title || "");
      setBannerText(site.banner_text || "");
      setAboutText(site.about_text || "");
      setContactText(site.contact_text || "");
      setSectionOrder(site.section_order || DEFAULT_ORDER);
      setIsPublished(site.is_published || false);
    }

    setLoading(false);
  }

  function moveSection(index, direction) {
    const newOrder = [...sectionOrder];
    const newIndex = index + direction;

    if (newIndex < 0 || newIndex >= newOrder.length) return;

    [newOrder[index], newOrder[newIndex]] = [
      newOrder[newIndex],
      newOrder[index],
    ];

    setSectionOrder(newOrder);
  }

  async function saveWebsite(publish = isPublished) {
    if (!slug.trim()) {
      setMessage("Please enter a website name.");
      return;
    }

    setSaving(true);
    setMessage("");

    const cleanSlug = slug.trim().toLowerCase().replace(/[^a-z0-9-]/g, "-");

    const { error } = await supabase.rpc("save_business_website", {
      p_business_id: BUSINESS_ID,
      p_slug: cleanSlug,
      p_template: template,
      p_banner_title: bannerTitle,
      p_banner_text: bannerText,
      p_about_text: aboutText,
      p_contact_text: contactText,
      p_section_order: sectionOrder,
      p_is_published: publish,
    });

    if (error) {
      setMessage(error.message);
    } else {
      setSlug(cleanSlug);
      setIsPublished(publish);
      setMessage(publish ? "Website published successfully!" : "Website saved successfully!");
    }

    setSaving(false);
  }

  const publicLink =
    `${window.location.origin}${window.location.pathname}?site=${slug}`;

  if (loading) return <p>Loading website builder...</p>;

  const inputStyle = {
    width: "100%",
    padding: "10px",
    marginTop: "6px",
    marginBottom: "16px",
    border: "1px solid #ccc",
    borderRadius: "6px",
    boxSizing: "border-box",
  };

  return (
    <div style={{ padding: "24px", maxWidth: "850px" }}>
      <h2>Website & Online Store Builder</h2>
      <p>Customize your business website and publish it online.</p>

      <h3>Website Settings</h3>

      <label>Website URL name</label>
      <input
        style={inputStyle}
        value={slug}
        onChange={(e) => setSlug(e.target.value)}
        placeholder="my-business"
      />

      <label>Choose Template</label>
      <select
        style={inputStyle}
        value={template}
        onChange={(e) => setTemplate(e.target.value)}
      >
        <option value="modern">Modern</option>
        <option value="classic">Classic</option>
      </select>

      <h3>Customize Sections</h3>

      <label>Banner Title</label>
      <input
        style={inputStyle}
        value={bannerTitle}
        onChange={(e) => setBannerTitle(e.target.value)}
      />

      <label>Banner Description</label>
      <textarea
        style={inputStyle}
        rows="3"
        value={bannerText}
        onChange={(e) => setBannerText(e.target.value)}
      />

      <label>About Your Business</label>
      <textarea
        style={inputStyle}
        rows="4"
        value={aboutText}
        onChange={(e) => setAboutText(e.target.value)}
        placeholder="Tell customers about your business..."
      />

      <label>Contact Information</label>
      <textarea
        style={inputStyle}
        rows="3"
        value={contactText}
        onChange={(e) => setContactText(e.target.value)}
        placeholder="Enter your business contact details..."
      />

      <h3>Arrange Website Sections</h3>
      <p>Use the arrows to change the order of sections.</p>

      {sectionOrder.map((section, index) => (
        <div
          key={section}
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "12px",
            marginBottom: "8px",
            border: "1px solid #ddd",
            borderRadius: "6px",
          }}
        >
          <strong>{SECTION_NAMES[section]}</strong>

          <div>
            <button
              onClick={() => moveSection(index, -1)}
              disabled={index === 0}
            >
              ↑
            </button>

            <button
              onClick={() => moveSection(index, 1)}
              disabled={index === sectionOrder.length - 1}
              style={{ marginLeft: "8px" }}
            >
              ↓
            </button>
          </div>
        </div>
      ))}

      <p style={{ marginTop: "24px" }}>
        <button
          onClick={() => saveWebsite(isPublished)}
          disabled={saving}
        >
          {saving ? "Saving..." : "Save Changes"}
        </button>

        <button
          onClick={() => saveWebsite(true)}
          disabled={saving}
          style={{ marginLeft: "10px" }}
        >
          {saving ? "Please wait..." : "Publish Website"}
        </button>
      </p>

      {message && <p>{message}</p>}

      {isPublished && (
        <div style={{ marginTop: "16px" }}>
          <strong>Your website is published:</strong>
          <p>
            <a href={publicLink} target="_blank" rel="noreferrer">
              {publicLink}
            </a>
          </p>
        </div>
      )}
    </div>
  );
}
