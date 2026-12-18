import { useCallback, useEffect, useRef, useState } from "react";
import { supabase, BUSINESS_ID } from "../supabaseClient";

// There is no login yet, so each page lets you pick "who you are".
// The choice is shared with the Notifications page (same storage key).
const ME_KEY = "notifyUser";

function readMe() {
  try {
    return localStorage.getItem(ME_KEY) || "";
  } catch {
    return "";
  }
}

export function useWorkspaceUser() {
  const [employees, setEmployees] = useState([]);
  const [me, setMeState] = useState(readMe);

  useEffect(() => {
    if (!supabase) return;
    supabase
      .rpc("list_employees", { p_business_id: BUSINESS_ID })
      .then(({ data }) => setEmployees(data || []));
  }, []);

  const setMe = useCallback((id) => {
    setMeState(id);
    try {
      localStorage.setItem(ME_KEY, id);
    } catch {
      /* storage can be unavailable; the choice still works for this visit */
    }
  }, []);

  // "" = the business owner (sees and manages everything).
  const person = employees.find((e) => e.id === me) || null;
  const can = useCallback(
    (permission) =>
      !person ||
      person.role === "ADMIN" ||
      (person.permissions || []).includes(permission),
    [person],
  );
  const nameOf = useCallback(
    (id) =>
      id ? employees.find((e) => e.id === id)?.name || "Former employee" : "Business owner",
    [employees],
  );

  return { employees, me: person ? me : "", setMe, person, can, nameOf };
}

// Live updates without opening the tables: after a change, a page sends
// a small "changed" message on a Realtime broadcast channel, and every
// other open copy of that page reloads.
export function useLiveReload(topic, reload) {
  const channelRef = useRef(null);
  const reloadRef = useRef(reload);
  reloadRef.current = reload;

  useEffect(() => {
    if (!supabase) return;
    const channel = supabase
      .channel(`${topic}:${BUSINESS_ID}`, { config: { broadcast: { self: false } } })
      .on("broadcast", { event: "changed" }, () => reloadRef.current())
      .subscribe();
    channelRef.current = channel;
    return () => {
      channelRef.current = null;
      supabase.removeChannel(channel);
    };
  }, [topic]);

  return useCallback(() => {
    channelRef.current?.send({ type: "broadcast", event: "changed", payload: {} });
  }, []);
}

export function initials(name = "") {
  return (
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join("") || "BO"
  );
}

export function WhoAmI({ employees, me, setMe }) {
  return (
    <label className="ws-whoami">
      <span>Acting as</span>
      <select className="filter-select" value={me} onChange={(e) => setMe(e.target.value)}>
        <option value="">Business owner</option>
        {employees.map((e) => (
          <option key={e.id} value={e.id}>
            {e.name}
          </option>
        ))}
      </select>
    </label>
  );
}
