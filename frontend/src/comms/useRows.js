import { useCallback, useEffect, useState } from "react";
import { supabase, BUSINESS_ID, configError } from "../supabaseClient";

export default function useRows(table) {
  const [rows, setRows] = useState([]);
  const [error, setError] = useState(configError);
  const load = useCallback(async () => {
    if (!supabase) return;
    const { data, error } = await supabase.from(table).select("*")
      .eq("business_id", BUSINESS_ID).order("created_at");
    if (error) setError(error.message);
    else { setRows(data); setError(""); }
  }, [table]);
  useEffect(() => {
    if (!supabase) return;
    load();
    const ch = supabase.channel(`${table}-${Math.random()}`)
      .on("postgres_changes", { event: "*", schema: "public", table }, load).subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [table, load]);
  return [rows, load, error];
}