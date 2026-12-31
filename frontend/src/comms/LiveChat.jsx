import { useEffect, useState } from "react";
import { supabase, BUSINESS_ID } from "../supabaseClient";
import useRows from "./useRows";

const digits = (s) => (s || "").replace(/\D/g, "").slice(-10);

async function sendMessage(conversation_id, sender, body) {
  const { error } = await supabase.from("cc_messages")
    .insert({ business_id: BUSINESS_ID, conversation_id, sender, body });
  if (error) alert(error.message);
  return !error;
}

// Loads one conversation's messages and updates live
function useThread(id) {
  const [messages, setMessages] = useState([]);
  useEffect(() => {
    if (!id || !supabase) return setMessages([]);
    const load = async () => {
      const { data } = await supabase.from("cc_messages").select("*")
        .eq("conversation_id", id).order("created_at");
      setMessages(data || []);
    };
    load();
    const ch = supabase.channel(`thread-${id}-${Math.random()}`)
      .on("postgres_changes",
        { event: "INSERT", schema: "public", table: "cc_messages", filter: `conversation_id=eq.${id}` }, load)
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [id]);
  return messages;
}

function Thread({ messages, onSend, disabled, placeholder }) {
  const [text, setText] = useState("");
  async function submit(e) {
    e.preventDefault();
    if (text.trim() && (await onSend(text.trim()))) setText("");
  }
  return (
    <>
      <div style={{ margin: "12px 0" }}>
        {messages.length === 0 && <p className="subtle">No messages yet.</p>}
        {messages.map((m) => (
          <p key={m.id}><strong>{m.sender === "visitor" ? "Customer" : "Staff"}:</strong> {m.body}</p>
        ))}
      </div>
      <form className="table-tools" onSubmit={submit} style={{ padding: 0 }}>
        <div className="search-box">
          <input value={text} disabled={disabled} placeholder={placeholder || "Type a message"}
            onChange={(e) => setText(e.target.value)} />
        </div>
        <button className="button button-primary" disabled={disabled}>Send</button>
      </form>
    </>
  );
}

export default function LiveChat() {
  const [convos, reload, error] = useRows("cc_conversations");
  const [employees, setEmployees] = useState([]);
  const [orders, setOrders] = useState([]);
  const [id, setId] = useState(null);
  const [me, setMe] = useState(() => localStorage.getItem("chatAgent") || "");
  const messages = useThread(id);

  useEffect(() => {
    if (!supabase) return;
    supabase.rpc("list_employees", { p_business_id: BUSINESS_ID }).then(({ data }) => setEmployees(data || []));
    supabase.rpc("list_business_orders", { p_business_id: BUSINESS_ID }).then(({ data }) => setOrders(data || []));
  }, []);

  const c = convos.find((x) => x.id === id);
  const history = c?.phone ? orders.filter((o) => digits(o.customer_phone) === digits(c.phone)) : [];
  const mine = c && c.assigned_to === me;

  async function claim() {
    if (!me) return alert("Choose who you are first.");
    const { data, error } = await supabase.from("cc_conversations")
      .update({ assigned_to: me }).eq("id", id).is("assigned_to", null).select();
    if (error) return alert(error.message);
    if (!data.length) alert("Someone else just claimed this chat.");
    reload();
  }

  async function release() {
    await supabase.from("cc_conversations").update({ assigned_to: null }).eq("id", id).eq("assigned_to", me);
    reload();
  }

  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <div className="eyebrow">CUSTOMERS & COMMUNICATION</div>
          <h1>Live chat</h1>
          <p>Customer chat link: <a href="?chat=1" target="_blank" rel="noreferrer">open</a></p>
        </div>
        <select className="filter-select" value={me}
          onChange={(e) => { setMe(e.target.value); localStorage.setItem("chatAgent", e.target.value); }}>
          <option value="">Choose who you are</option>
          {employees.map((e) => <option key={e.id} value={e.name}>{e.name}</option>)}
        </select>
      </div>
      {error && <div className="alert alert-error">{error}</div>}

      <div style={{ display: "grid", gridTemplateColumns: "280px 1fr", gap: 16 }}>
        <section className="content-card">
          <div className="section-heading"><h2>Inbox</h2><span className="record-count">{convos.length}</span></div>
          {convos.length === 0 && <p className="table-message">No conversations yet.</p>}
          {[...convos].reverse().map((x) => (
            <button key={x.id} className="nav-item" style={{ width: "100%", border: 0, background: x.id === id ? "#f0efff" : "transparent" }}
              onClick={() => setId(x.id)}>
              <span>
                <strong>{x.name}</strong><br />
                <small>{x.assigned_to ? `${x.assigned_to} is responding` : "Unclaimed"}</small>
              </span>
            </button>
          ))}
        </section>

        <section className="content-card" style={{ padding: 20 }}>
          {!c ? <p className="subtle">Select a conversation.</p> : (
            <>
              <h2 style={{ margin: 0 }}>{c.name}</h2>
              <p className="subtle">{[c.email, c.phone].filter(Boolean).join(" · ") || "No contact details"}</p>

              {c.assigned_to
                ? <p><strong>{c.assigned_to}</strong> is responding {mine && <button className="button button-plain" onClick={release}>Release</button>}</p>
                : <button className="button button-primary" onClick={claim}>Claim this chat</button>}

              <Thread messages={messages} disabled={!mine}
                placeholder={mine ? "Type a reply" : "Claim the chat to reply"}
                onSend={(t) => sendMessage(id, "staff", t)} />

              <h3>Order history</h3>
              {!c.phone && <p className="subtle">The customer gave no phone number, so orders can't be matched.</p>}
              {c.phone && history.length === 0 && <p className="subtle">No orders found for this phone number.</p>}
              {history.map((o) => (
                <p key={o.id}>
                  #{String(o.id).slice(0, 8)} · {o.status} · {o.total_amount} · {new Date(o.created_at).toLocaleDateString()}
                </p>
              ))}
            </>
          )}
        </section>
      </div>
    </div>
  );
}

export function VisitorChat() {
  const [id, setId] = useState(() => localStorage.getItem("chatId"));
  const messages = useThread(id);

  async function start(e) {
    e.preventDefault();
    const f = new FormData(e.target);
    const { data, error } = await supabase.from("cc_conversations")
      .insert({
        business_id: BUSINESS_ID,
        name: f.get("name"),
        email: f.get("email") || null,
        phone: f.get("phone") || null,
      }).select().single();
    if (error) return alert(error.message);
    localStorage.setItem("chatId", data.id);
    setId(data.id);
  }

  return (
    <div style={{ maxWidth: 560, margin: "40px auto", padding: 20 }}>
      <h1>Chat with us</h1>
      {id ? (
        <>
          <Thread messages={messages} onSend={(t) => sendMessage(id, "visitor", t)} />
          <p><button className="button button-plain" onClick={() => { localStorage.removeItem("chatId"); setId(null); }}>Start a new chat</button></p>
        </>
      ) : (
        <form className="form-grid" onSubmit={start}>
          <label>Name<input name="name" required /></label>
          <label>Email<input name="email" type="email" /></label>
          <label>Phone (used to find your orders)<input name="phone" /></label>
          <button className="button button-primary">Start chat</button>
        </form>
      )}
    </div>
  );
}