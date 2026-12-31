import { useState } from "react";
import { supabase, BUSINESS_ID } from "../supabaseClient";

const IDEAS = [
  "What are my top 5 best-selling products last month?",
  "Which products are low on stock?",
  "Write marketing post ideas for my best-selling product",
  "How are my reviews looking?",
];

export default function Assistant() {
  const [question, setQuestion] = useState("");
  const [chat, setChat] = useState([]);
  const [busy, setBusy] = useState(false);

  async function ask(text) {
    const q = (text ?? question).trim();
    if (!q || busy) return;
    setBusy(true);
    setQuestion("");
    const history = chat.map((m) => ({ role: m.role, text: m.text }));
    setChat([...chat, { role: "user", text: q }]);
    const { data, error } = await supabase.functions.invoke("assistant", {
      body: { question: q, businessId: BUSINESS_ID, history },
    });
    const answer = error ? `Could not reach the assistant: ${error.message}` : data?.answer || "No answer.";
    setChat((c) => [...c, { role: "model", text: answer }]);
    setBusy(false);
  }

  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <div className="eyebrow">CUSTOMERS & COMMUNICATION</div>
          <h1>AI business assistant</h1>
          <p>Ask questions about your products, sales and reviews, or get marketing ideas.</p>
        </div>
      </div>

      <section className="content-card" style={{ padding: 20 }}>
        {chat.length === 0 && (
          <div style={{ marginBottom: 16 }}>
            <p className="subtle">Try one of these:</p>
            {IDEAS.map((idea) => (
              <button key={idea} className="button button-plain" style={{ margin: "0 8px 8px 0" }}
                onClick={() => ask(idea)}>{idea}</button>
            ))}
          </div>
        )}

        {chat.map((m, i) => (
          <div key={i} style={{ margin: "12px 0", whiteSpace: "pre-wrap" }}>
            <strong>{m.role === "user" ? "You" : "Assistant"}</strong>
            <div>{m.text}</div>
          </div>
        ))}
        {busy && <p className="subtle">Thinking...</p>}

        <form className="table-tools" style={{ padding: 0, marginTop: 16 }}
          onSubmit={(e) => { e.preventDefault(); ask(); }}>
          <div className="search-box" style={{ maxWidth: "none" }}>
            <input value={question} onChange={(e) => setQuestion(e.target.value)}
              placeholder="Ask about your business..." />
          </div>
          <button className="button button-primary" disabled={busy}>Ask</button>
        </form>
      </section>
    </div>
  );
}