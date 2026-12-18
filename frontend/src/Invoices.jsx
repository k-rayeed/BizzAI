import { useEffect, useMemo, useState } from "react";
import { supabase, BUSINESS_ID, configError } from "./supabaseClient";
import { Plus, RefreshCw, Printer, X, FileText, Download } from "lucide-react";
import "./invoices.css";

const today = () => new Date().toLocaleDateString("en-CA", {
  timeZone: "Asia/Dhaka",
});

const emptyItem = {
  product_id: "",
  product_name: "",
  description: "",
  quantity: 1,
  unit_price: 0,
};

const money = (value, currency = "BDT") =>
  `${currency} ${Number(value || 0).toFixed(2)}`;

const displayStatus = (invoice) => {
  const status = String(invoice.status || "draft").toLowerCase();
  const paid = Number(invoice.amount_paid || 0);
  const total = Number(invoice.total_amount || 0);

  if (status === "paid" || (total > 0 && paid >= total)) return "Paid";
  if (
    invoice.due_date &&
    invoice.due_date < today() &&
    paid < total &&
    !["cancelled", "void"].includes(status)
  ) return "Overdue";
  if (paid > 0) return "Partially paid";
  if (status === "draft") return "Draft";
  return "Unpaid";
};

export default function Invoices() {
  const [invoices, setInvoices] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [products, setProducts] = useState([]);
  const [business, setBusiness] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [canWrite, setCanWrite] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [paymentEdit, setPaymentEdit] = useState(null);
  const [updatingPayment, setUpdatingPayment] = useState(false);

  const [form, setForm] = useState({
    customer_id: "",
    issue_date: today(),
    due_date: "",
    discount_amount: 0,
    tax_amount: 0,
    currency: "BDT",
    payment_method: "Bank transfer",
    notes: "",
  });

  const [items, setItems] = useState([{ ...emptyItem }]);

  const subtotal = useMemo(
    () => items.reduce(
      (sum, item) =>
        sum + Number(item.quantity || 0) * Number(item.unit_price || 0),
      0
    ),
    [items]
  );

  const total = Math.max(
    0,
    subtotal -
      Number(form.discount_amount || 0) +
      Number(form.tax_amount || 0)
  );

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
        throw new Error("Please sign in through the Financial Dashboard first.");
      }

      const [
        readAccess,
        writeAccess,
        customerResult,
        productResult,
        invoiceResult,
        businessResult,
      ] = await Promise.all([
        supabase.rpc("finance_access", {
          p_business_id: BUSINESS_ID,
          p_write: false,
        }),
        supabase.rpc("finance_access", {
          p_business_id: BUSINESS_ID,
          p_write: true,
        }),
        supabase
          .from("customers")
          .select("*")
          .eq("business_id", BUSINESS_ID)
          .order("full_name", { ascending: true }),
        supabase
          .from("products")
          .select("*")
          .eq("business_id", BUSINESS_ID)
          .order("name", { ascending: true }),
        supabase
          .from("invoices")
          .select("*")
          .eq("business_id", BUSINESS_ID)
          .order("created_at", { ascending: false }),
        supabase
          .from("businesses")
          .select("*")
          .eq("id", BUSINESS_ID)
          .limit(1)
          .maybeSingle(),
      ]);

      if (readAccess.error) throw readAccess.error;
      if (!readAccess.data) {
        throw new Error("You need VIEW_FINANCES permission.");
      }
      if (customerResult.error) throw customerResult.error;
      if (productResult.error) throw productResult.error;
      if (invoiceResult.error) throw invoiceResult.error;
      if (businessResult.error) throw businessResult.error;
      if (!businessResult.data) {
        throw new Error(
          "No business record was found for the configured BUSINESS_ID. Check the business ID in supabaseClient."
        );
      }

      setCanWrite(Boolean(writeAccess.data));
      setCustomers(customerResult.data || []);
      setProducts(productResult.data || []);
      setInvoices(invoiceResult.data || []);
      setBusiness(businessResult.data || null);
    } catch (err) {
      setError(err.message || "Could not load invoices.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
  }, []);

  function updateItem(index, key, value) {
    setItems((current) =>
      current.map((item, i) => {
        if (i !== index) return item;

        if (key === "product_id") {
          const product = products.find((p) => p.id === value);
          return {
            ...item,
            product_id: value,
            product_name: product?.name || "",
            description: product?.description || "",
            unit_price: Number(product?.price || 0),
          };
        }

        return { ...item, [key]: value };
      })
    );
  }

  function addItem() {
    setItems((current) => [...current, { ...emptyItem }]);
  }

  function removeItem(index) {
    setItems((current) => current.filter((_, i) => i !== index));
  }

  function resetForm() {
    setForm({
      customer_id: "",
      issue_date: today(),
      due_date: "",
      discount_amount: 0,
      tax_amount: 0,
      currency: "BDT",
      payment_method: "Bank transfer",
      notes: "",
    });
    setItems([{ ...emptyItem }]);
    setShowForm(false);
  }

  async function createInvoice(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");

    try {
      if (!canWrite) {
        throw new Error("You do not have permission to create invoices.");
      }

      const customer = customers.find((c) => c.id === form.customer_id);
      if (!customer) throw new Error("Select a valid customer.");

      if (
        items.length === 0 ||
        items.some(
          (item) =>
            !item.product_name ||
            !Number.isFinite(Number(item.quantity)) ||
            Number(item.quantity) <= 0 ||
            !Number.isFinite(Number(item.unit_price)) ||
            Number(item.unit_price) < 0
        )
      ) {
        throw new Error("Add valid products, quantities and prices.");
      }

      if (Number(form.discount_amount || 0) < 0 || Number(form.tax_amount || 0) < 0) {
        throw new Error("Discount and tax cannot be negative.");
      }

      const invoiceNumber = `INV-${Date.now().toString().slice(-10)}`;
      const payload = {
        business_id: BUSINESS_ID,
        customer_id: customer.id,
        customer_name: customer.name || customer.full_name || "",
        customer_email: customer.email || null,
        customer_phone: customer.phone || null,
        invoice_number: invoiceNumber,
        issue_date: form.issue_date,
        due_date: form.due_date || null,
        subtotal,
        discount_amount: Number(form.discount_amount || 0),
        tax_amount: Number(form.tax_amount || 0),
        total_amount: total,
        currency: form.currency,
        amount_paid: 0,
        payment_method: form.payment_method || null,
        status: "draft",
        notes: form.notes || null,
      };

      const { data: invoice, error: invoiceError } = await supabase
        .from("invoices")
        .insert(payload)
        .select()
        .single();

      if (invoiceError) throw invoiceError;

      const invoiceItems = items.map((item) => ({
        invoice_id: invoice.id,
        product_id: item.product_id || null,
        product_name: item.product_name,
        description: item.description || null,
        quantity: Number(item.quantity),
        unit_price: Number(item.unit_price),
      }));

      const { error: itemsError } = await supabase
        .from("invoice_items")
        .insert(invoiceItems);

      if (itemsError) {
        await supabase
          .from("invoices")
          .delete()
          .eq("id", invoice.id)
          .eq("business_id", BUSINESS_ID);
        throw itemsError;
      }

      setNotice(`Invoice ${invoiceNumber} created successfully.`);
      resetForm();
      await loadData();
    } catch (err) {
      setError(err.message || "Could not create invoice.");
    } finally {
      setSaving(false);
    }
  }

  async function savePayment(invoice) {
    if (!canWrite) {
      setError("You do not have permission to update invoice payments.");
      return;
    }

    const amountPaid = Number(paymentEdit?.amount_paid);
    const totalAmount = Number(invoice.total_amount || 0);

    if (!Number.isFinite(amountPaid) || amountPaid < 0 || amountPaid > totalAmount) {
      setError(`Enter an amount between 0 and ${money(totalAmount, invoice.currency)}.`);
      return;
    }

    setUpdatingPayment(true);
    setError("");
    setNotice("");

    try {
      const fullyPaid = totalAmount > 0 && amountPaid >= totalAmount;
      const nextStatus = fullyPaid
        ? "paid"
        : (invoice.status === "draft" ? "sent" : invoice.status);

      const { error: updateError } = await supabase
        .from("invoices")
        .update({
          amount_paid: amountPaid,
          payment_method: paymentEdit.payment_method || null,
          status: nextStatus,
          paid_at: fullyPaid ? new Date().toISOString() : null,
        })
        .eq("id", invoice.id)
        .eq("business_id", BUSINESS_ID);

      if (updateError) throw updateError;

      setPaymentEdit(null);
      setNotice(fullyPaid ? "Invoice marked as paid." : "Payment information updated.");
      await loadData();
    } catch (err) {
      setError(err.message || "Could not update payment information.");
    } finally {
      setUpdatingPayment(false);
    }
  }

  function safe(value) {
    return String(value ?? "").replace(/[&<>"']/g, (char) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    })[char]);
  }

  async function printInvoice(invoice) {
    try {
      const [itemsResult, businessResult] = await Promise.all([
        supabase
          .from("invoice_items")
          .select("*")
          .eq("invoice_id", invoice.id),
        supabase
          .from("businesses")
          .select("*")
          .eq("id", BUSINESS_ID)
          .limit(1)
          .maybeSingle(),
      ]);

      if (itemsResult.error) throw itemsResult.error;
      if (businessResult.error) throw businessResult.error;

      const currentBusiness = businessResult.data;
      const customer = customers.find((c) => c.id === invoice.customer_id);
      const rows = (itemsResult.data || []).map((item) => {
        const lineTotal = Number(item.quantity || 0) * Number(item.unit_price || 0);
        return `
          <tr>
            <td>
              <strong>${safe(item.product_name)}</strong>
              ${item.description ? `<div class="muted">${safe(item.description)}</div>` : ""}
            </td>
            <td class="number">${Number(item.quantity).toLocaleString()}</td>
            <td class="number">${money(item.unit_price, invoice.currency)}</td>
            <td class="number">${money(lineTotal, invoice.currency)}</td>
          </tr>`;
      }).join("");
      const invoiceTotal = Number(invoice.total_amount || 0);
      const amountPaid = Number(invoice.amount_paid || 0);
      const balanceDue = Math.max(invoiceTotal - amountPaid, 0);
      const logo = currentBusiness.logo_url
        ? `<img class="business-logo" src="${safe(currentBusiness.logo_url)}" alt="Business logo" />`
        : "";

      const html = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${safe(invoice.invoice_number)}</title>
  <style>
            * {
              box-sizing: border-box;
            }

            @page {
              size: A4;
              margin: 14mm;
            }

            body {
              margin: 0;
              padding: 0;
              color: #202638;
              font-family: Arial, sans-serif;
              background: white;
            }

           
            .sheet {
              width: calc(100% - 40px);
              max-width: 850px;
              margin: 30px auto;
              padding: 40px;
              background: #ffffff;
              border-radius: 10px;
              box-shadow: 0 3px 15px rgba(0, 0, 0, 0.06);
            }

            
            .top {
              display: flex;
              justify-content: space-between;
              align-items: flex-start;
              gap: 25px;
              border-bottom: 3px solid #6655d9;
              padding-bottom: 22px;
            }

            .brand {
              display: flex;
              align-items: center;
              gap: 18px;
            }

            .business-logo {
              width: 95px;
              height: 85px;
              object-fit: contain;
              display: block;
            }

            h1 {
              margin: 0 0 8px;
              color: #5545c3;
              font-size: 25px;
            }

            h2 {
              margin: 0;
              font-size: 30px;
              color: #5545c3;
            }

            p {
              margin: 5px 0;
              line-height: 1.5;
            }

            .muted {
              color: #72798a;
              font-size: 12px;
              margin-top: 4px;
            }

            .meta {
              text-align: right;
            }

            .parties {
              display: grid;
              grid-template-columns: 1fr 1fr;
              gap: 22px;
              margin: 25px 0;
            }

            .label {
              color: #777f90;
              text-transform: uppercase;
              letter-spacing: 1px;
              font-size: 10px;
              font-weight: bold;
              margin-bottom: 9px;
            }

            .party,
            .payment-details {
              background: #f7f7fc;
              padding: 18px;
              border-radius: 9px;
            }

            table {
              width: 100%;
              border-collapse: collapse;
              margin-top: 22px;
            }

            th {
              background: #f0effb;
              color: #4e45a6;
              text-align: left;
              font-size: 11px;
              text-transform: uppercase;
            }

            th, td {
              padding: 13px 11px;
              border-bottom: 1px solid #e7e8ef;
              font-size: 12px;
            }

            .number {
              text-align: right;
              white-space: nowrap;
            }

            .totals {
              width: 320px;
              max-width: 100%;
              margin: 22px 0 0 auto;
            }

            .total-row {
              display: flex;
              justify-content: space-between;
              padding: 8px 0;
              font-size: 13px;
            }

            .grand {
              border-top: 2px solid #6655d9;
              margin-top: 8px;
              padding-top: 13px;
              font-size: 19px;
              font-weight: bold;
              color: #5143b9;
            }

            .status {
              display: inline-block;
              padding: 6px 11px;
              border-radius: 20px;
              background: #f0effb;
              color: #5143b9;
              font-size: 11px;
              font-weight: bold;
            }

            .payment-details {
              margin-top: 28px;
            }

            .payment-details p {
              font-size: 12px;
            }

            .footer {
              margin-top: 35px;
              padding-top: 18px;
              border-top: 1px solid #e7e8ef;
              color: #777f90;
              font-size: 11px;
            }

            .print-action {
              margin-top: 25px;
              padding: 11px 18px;
              border: 0;
              border-radius: 7px;
              color: white;
              background: #6655d9;
              cursor: pointer;
            }

            @media print {
              .print-action {
                display: none;
              }
            }

            @media (max-width: 600px) {
              .top {
                flex-direction: column;
              }

              .meta {
                text-align: left;
              }

              .parties {
                grid-template-columns: 1fr;
              }
            }
    
            @media print {
              body {
                background: white;
              }

              .sheet {
                width: 100%;
                max-width: none;
                margin: 0;
                padding: 0;
                box-shadow: none;
                border-radius: 0;
              }

              .print-action {
                display: none;
              }
            }


  </style>
</head>
<body>
  <main class="sheet">
    <header class="top">
      <div class="brand">
        ${logo}
        <div>
          <h1>${safe(currentBusiness.name || "Your Business")}</h1>
          <p>${safe(currentBusiness.address || "")}</p>
          <p>${safe(currentBusiness.email || "")}${currentBusiness.phone ? ` · ${safe(currentBusiness.phone)}` : ""}</p>
          ${currentBusiness.website_url ? `<p>${safe(currentBusiness.website_url)}</p>` : ""}
        </div>
      </div>
      <div class="meta">
        <h2>INVOICE</h2>
        <p><strong>${safe(invoice.invoice_number)}</strong></p>
        <p>Issue date: ${safe(invoice.issue_date)}</p>
        <p>Due date: ${safe(invoice.due_date || "Not specified")}</p>
        <span class="status">${safe(displayStatus(invoice))}</span>
      </div>
    </header>

    <section class="parties">
      <div class="party">
        <div class="label">Billed to</div>
        <strong>${safe(invoice.customer_name || customer?.name || customer?.full_name || "Customer")}</strong>
        <p>${safe(invoice.customer_email || customer?.email || "")}</p>
        <p>${safe(invoice.customer_phone || customer?.phone || "")}</p>
        ${customer?.address ? `<p>${safe(customer.address)}</p>` : ""}
      </div>
      <div class="party">
        <div class="label">Payment summary</div>
        <p>Total: <strong>${money(invoice.total_amount, invoice.currency)}</strong></p>
        <p>Paid: ${money(invoice.amount_paid || 0, invoice.currency)}</p>
        <p>Balance: ${money(Math.max(0, Number(invoice.total_amount || 0) - Number(invoice.amount_paid || 0)), invoice.currency)}</p>
      </div>
    </section>

    <table>
      <thead><tr><th>Item / Description</th><th class="number">Qty</th><th class="number">Unit price</th><th class="number">Line total</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>

            
    <section class="totals">
        <div class="total-row">
          <span>Subtotal</span>
          <strong>${money(invoice.subtotal, invoice.currency)}</strong>
        </div>

        <div class="total-row">
          <span>Discount</span>
          <strong>− ${money(invoice.discount_amount, invoice.currency)}</strong>
        </div>

        <div class="total-row">
          <span>Tax</span>
          <strong>${money(invoice.tax_amount, invoice.currency)}</strong>
        </div>

        <div class="total-row">
          <span>Invoice total</span>
          <strong>${money(invoiceTotal, invoice.currency)}</strong>
        </div>

        <div class="total-row">
          <span>Amount paid</span>
          <strong>${money(amountPaid, invoice.currency)}</strong>
        </div>

        <div class="total-row grand">
          <span>Balance due</span>
          <span>${money(balanceDue, invoice.currency)}</span>
        </div>
    </section>


    ${(currentBusiness.bank_name || currentBusiness.account_number || currentBusiness.mobile_payment_number || invoice.payment_method || currentBusiness.payment_instructions) ? `
      <section class="payment-details">
        <div class="label">Payment information</div>
        <p><strong>Preferred method:</strong> ${safe(invoice.payment_method || currentBusiness.payment_method || "Contact business")}</p>
        ${currentBusiness.bank_name ? `<p><strong>Bank:</strong> ${safe(currentBusiness.bank_name)}</p>` : ""}
        ${currentBusiness.account_name ? `<p><strong>Account holder:</strong> ${safe(currentBusiness.account_name)}</p>` : ""}
        ${currentBusiness.account_number ? `<p><strong>Account number:</strong> ${safe(currentBusiness.account_number)}</p>` : ""}
        ${currentBusiness.branch_name ? `<p><strong>Branch:</strong> ${safe(currentBusiness.branch_name)}</p>` : ""}
        ${currentBusiness.routing_number ? `<p><strong>Routing number:</strong> ${safe(currentBusiness.routing_number)}</p>` : ""}
        ${currentBusiness.mobile_payment_provider ? `<p><strong>Mobile payment:</strong> ${safe(currentBusiness.mobile_payment_provider)}</p>` : ""}
        ${currentBusiness.mobile_payment_number ? `<p><strong>Payment number:</strong> ${safe(currentBusiness.mobile_payment_number)}</p>` : ""}
        ${currentBusiness.payment_instructions ? `<p class="muted">${safe(currentBusiness.payment_instructions)}</p>` : ""}
      </section>` : ""}

    ${invoice.notes ? `<p style="margin-top:28px"><strong>Notes:</strong> ${safe(invoice.notes)}</p>` : ""}
    <footer class="footer">Thank you for your business.</footer>
    <button class="print-action" onclick="window.print()"><span>Print / Save as PDF</span></button>
  </main>
</body>
</html>`;

      const win = window.open("", "_blank");
      if (!win) throw new Error("Allow pop-ups to print or save the invoice as PDF.");
      win.document.open();
      win.document.write(html);
      win.document.close();
    } catch (err) {
      setError(err.message || "Could not prepare invoice.");
    }
  }

  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <div className="eyebrow">FINANCE & PAYMENTS</div>
          <h1>Invoice Management</h1>
          <p>Create, manage and print customer invoices.</p>
        </div>

        <div className="finance-actions">
          <button className="button button-plain" onClick={loadData} disabled={loading || saving}>
            <RefreshCw size={15} /> Refresh
          </button>
          {canWrite && (
            <button className="button button-primary" onClick={() => setShowForm(true)}>
              <Plus size={16} /> Create invoice
            </button>
          )}
        </div>
      </div>

      {error && <div className="alert alert-error" role="alert">{error}</div>}
      {notice && <div className="alert alert-success" role="status">{notice}</div>}

      {showForm && (
        <div className="content-card invoice-form">
          <div className="section-heading">
            <h2>New invoice</h2>
            <button type="button" className="icon-button" onClick={resetForm} aria-label="Close invoice form">
              <X size={18} />
            </button>
          </div>

          <form onSubmit={createInvoice} className="invoice-fields">
            <div className="form-grid">
              <label>
                Customer
                <select required value={form.customer_id} onChange={(e) => setForm({ ...form, customer_id: e.target.value })}>
                  <option value="">Select customer</option>
                  {customers.map((c) => <option key={c.id} value={c.id}>{c.name || c.full_name}</option>)}
                </select>
              </label>

              <label>
                Currency
                <select value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })}>
                  <option value="BDT">BDT</option>
                  <option value="USD">USD</option>
                  <option value="EUR">EUR</option>
                </select>
              </label>

              <label>
                Payment method
                <select value={form.payment_method} onChange={(e) => setForm({ ...form, payment_method: e.target.value })}>
                  <option value="Bank transfer">Bank transfer</option>
                  <option value="Cash">Cash</option>
                  <option value="bKash">bKash</option>
                  <option value="Nagad">Nagad</option>
                  <option value="Rocket">Rocket</option>
                  <option value="Card">Card</option>
                  <option value="Other">Other</option>
                </select>
              </label>

              <label>
                Issue date
                <input type="date" required value={form.issue_date} onChange={(e) => setForm({ ...form, issue_date: e.target.value })} />
              </label>

              <label>
                Due date
                <input type="date" min={form.issue_date} value={form.due_date} onChange={(e) => setForm({ ...form, due_date: e.target.value })} />
              </label>
            </div>

            <h3>Invoice products</h3>
            {items.map((item, index) => (
              <div className="invoice-item-row" key={index}>
                <label>
                  Product
                  <select required value={item.product_id} onChange={(e) => updateItem(index, "product_id", e.target.value)}>
                    <option value="">Select product</option>
                    {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                </label>
                <label>
                  Quantity
                  <input type="number" min="0.01" step="0.01" required value={item.quantity} onChange={(e) => updateItem(index, "quantity", e.target.value)} />
                </label>
                <label>
                  Unit price
                  <input type="number" min="0" step="0.01" required value={item.unit_price} onChange={(e) => updateItem(index, "unit_price", e.target.value)} />
                </label>
                <button type="button" className="icon-button" onClick={() => removeItem(index)} disabled={items.length === 1} aria-label="Remove product">
                  <X size={17} />
                </button>
              </div>
            ))}

            <button type="button" className="button button-plain" onClick={addItem}>
              <Plus size={15} /> Add product
            </button>

            <div className="form-grid invoice-adjustments">
              <label>
                Discount amount
                <input type="number" min="0" step="0.01" value={form.discount_amount} onChange={(e) => setForm({ ...form, discount_amount: e.target.value })} />
              </label>
              <label>
                Tax amount
                <input type="number" min="0" step="0.01" value={form.tax_amount} onChange={(e) => setForm({ ...form, tax_amount: e.target.value })} />
              </label>
            </div>

            <label className="invoice-notes">
              Notes
              <textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
            </label>

            <div className="invoice-total">
              <p>Subtotal: {money(subtotal, form.currency)}</p>
              <p>Discount: {money(form.discount_amount, form.currency)}</p>
              <p>Tax: {money(form.tax_amount, form.currency)}</p>
              <h2>Total: {money(total, form.currency)}</h2>
            </div>

            <div className="modal-actions">
              <button type="button" className="button button-plain" onClick={resetForm}>Cancel</button>
              <button className="button button-primary" disabled={saving || !canWrite}>
                {saving ? "Saving..." : "Save invoice"}
              </button>
            </div>
          </form>
        </div>
      )}

      <section className="content-card">
        <div className="section-heading">
          <div>
            <h2>All invoices</h2>
            <p>Your business invoice records.</p>
          </div>
          <span className="record-count">{invoices.length} invoices</span>
        </div>

        <div className="table-scroll">
          <table className="employee-table">
            <thead>
              <tr>
                <th>INVOICE</th>
                <th>CUSTOMER</th>
                <th>ISSUED</th>
                <th>DUE DATE</th>
                <th>TOTAL</th>
                <th>STATUS</th>
                <th>ACTIONS</th>
              </tr>
            </thead>
            <tbody> 
                    {invoices.map((invoice) => [
                      <tr key={invoice.id}>
                        <td>{invoice.invoice_number}</td>
                        <td>{invoice.customer_name}</td>
                        <td>{invoice.issue_date}</td>
                        <td>{invoice.due_date || "—"}</td>
                        <td>{money(invoice.total_amount, invoice.currency)}</td>
                        <td>
                          <span className={`invoice-status status-${displayStatus(invoice).toLowerCase().replace(/\s+/g, "-")}`}>
                            {displayStatus(invoice)}
                          </span>
                        </td>
                        <td>
                          <div className="invoice-row-actions">
                            <button
                              className="button button-plain"
                              onClick={() => printInvoice(invoice)}
                            >
                              <Printer size={14} /> PDF / Print
                            </button>

                            {canWrite && (
                              <button
                                className="button button-plain"
                                onClick={() =>
                                  setPaymentEdit({
                                    id: invoice.id,
                                    amount_paid: String(invoice.amount_paid || 0),
                                    payment_method: invoice.payment_method || "Bank transfer",
                                  })
                                }
                              >
                                Record payment
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>,

                      paymentEdit?.id === invoice.id && (
                        <tr key={`${invoice.id}-payment`} className="invoice-payment-row">
                          <td colSpan="7">
                            <div className="invoice-payment-editor">
                              <label>
                                Total amount received
                                <input
                                  type="number"
                                  min="0"
                                  max={invoice.total_amount}
                                  step="0.01"
                                  value={paymentEdit.amount_paid}
                                  onChange={(e) =>
                                    setPaymentEdit({
                                      ...paymentEdit,
                                      amount_paid: e.target.value,
                                    })
                                  }
                                />
                              </label>

                              <label>
                                Payment method
                                <select
                                  value={paymentEdit.payment_method}
                                  onChange={(e) =>
                                    setPaymentEdit({
                                      ...paymentEdit,
                                      payment_method: e.target.value,
                                    })
                                  }
                                >
                                  <option value="Bank transfer">Bank transfer</option>
                                  <option value="Cash">Cash</option>
                                  <option value="bKash">bKash</option>
                                  <option value="Nagad">Nagad</option>
                                  <option value="Rocket">Rocket</option>
                                  <option value="Card">Card</option>
                                  <option value="Other">Other</option>
                                </select>
                              </label>

                              <div className="invoice-payment-editor-actions">
                                <button
                                  className="button button-primary"
                                  disabled={updatingPayment}
                                  onClick={() => savePayment(invoice)}
                                >
                                  {updatingPayment ? "Saving..." : "Save payment"}
                                </button>

                                <button
                                  className="button button-plain"
                                  onClick={() => setPaymentEdit(null)}
                                >
                                  Cancel
                                </button>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )
                    ])}

            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

