import { useCallback, useEffect, useMemo, useState } from "react";
import { CalendarClock, MessageCircle, Plus, Search, Trash2, X } from "lucide-react";
import { supabase, BUSINESS_ID, configError } from "../supabaseClient";
import { WhoAmI, initials, useLiveReload, useWorkspaceUser } from "./useWorkspace";
import "./workspace.css";

const COLUMNS = [
  ["todo", "To Do"],
  ["doing", "Doing"],
  ["done", "Done"],
];

const REMINDER_EVERY_MS = 5 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

const emptyTask = { title: "", description: "", status: "todo", assigneeId: "", dueAt: "" };

// ISO time -> value for <input type="datetime-local"> in local time
function toLocalInput(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function dueState(task, now) {
  if (!task.dueAt || task.status === "done") return "";
  const due = new Date(task.dueAt).getTime();
  if (due < now) return "overdue";
  if (due - now <= DAY_MS) return "soon";
  return "";
}

function formatDue(iso) {
  return new Date(iso).toLocaleString(undefined, {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
}

export default function TaskBoard() {
  const { employees, me, setMe, can, nameOf } = useWorkspaceUser();
  const [tasks, setTasks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(configError);
  const [notice, setNotice] = useState("");
  const [scope, setScope] = useState("all");
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState(null); // task object, or {} for new
  const [dragOver, setDragOver] = useState("");
  const [now, setNow] = useState(() => Date.now());

  const canManage = can("MANAGE_TASKS");
  const canMove = (task) => canManage || (me && task.assigneeId === me);

  const load = useCallback(async () => {
    if (!supabase) return setLoading(false);
    const { data, error } = await supabase.rpc("list_tasks", { p_business_id: BUSINESS_ID });
    if (error) setError(`Could not load tasks: ${error.message}`);
    else {
      setTasks(data || []);
      setError("");
    }
    setLoading(false);
  }, []);

  const notifyOthers = useLiveReload("tasks", load);

  async function changed(message) {
    await load();
    notifyOthers();
    if (message) setNotice(message);
  }

  useEffect(() => {
    load();
  }, [load]);

  // Reminders: check now and every few minutes while the board is open.
  useEffect(() => {
    if (!supabase) return;
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
    const check = () => {
      setNow(Date.now());
      supabase
        .rpc("send_task_reminders", { p_business_id: BUSINESS_ID, p_timezone: timeZone })
        .then(({ error }) => {
          if (error) console.warn("Task reminders:", error.message);
        });
    };
    check();
    const timer = setInterval(check, REMINDER_EVERY_MS);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 3000);
    return () => clearTimeout(timer);
  }, [notice]);

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tasks.filter((t) => {
      if (scope === "mine" && t.assigneeId !== me) return false;
      if (scope === "unassigned" && t.assigneeId) return false;
      if (!q) return true;
      return [t.title, t.description, nameOf(t.assigneeId)].some((v) =>
        (v || "").toLowerCase().includes(q),
      );
    });
  }, [tasks, scope, search, me, nameOf]);

  async function moveTask(taskId, status) {
    const task = tasks.find((t) => t.id === taskId);
    if (!task || task.status === status) return;
    if (!canMove(task)) {
      setError("You can only move tasks assigned to you.");
      return;
    }
    setTasks((all) => all.map((t) => (t.id === taskId ? { ...t, status } : t)));
    const { error } = await supabase.rpc("move_task", {
      p_business_id: BUSINESS_ID,
      p_task_id: taskId,
      p_status: status,
    });
    if (error) setError(`Could not move task: ${error.message}`);
    await changed();
  }

  const counts = {
    open: tasks.filter((t) => t.status !== "done").length,
    overdue: tasks.filter((t) => dueState(t, now) === "overdue").length,
    soon: tasks.filter((t) => dueState(t, now) === "soon").length,
    mine: me ? tasks.filter((t) => t.assigneeId === me && t.status !== "done").length : null,
  };

  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <div className="eyebrow">TEAM WORKSPACE</div>
          <h1>Task board</h1>
          <p>Plan work, assign it to your team, and move cards as it gets done.</p>
        </div>
        <div className="ws-heading-actions">
          <WhoAmI employees={employees} me={me} setMe={setMe} />
          {canManage && (
            <button className="button button-primary" onClick={() => setEditing({})}>
              <Plus size={17} /> New task
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="alert alert-error">
          {error}
          <button onClick={() => setError("")}>Dismiss</button>
        </div>
      )}
      {notice && <div className="alert alert-success">{notice}</div>}

      <section className="ws-summary">
        <span><strong>{counts.open}</strong> open</span>
        <span className="ws-overdue"><strong>{counts.overdue}</strong> overdue</span>
        <span className="ws-soon"><strong>{counts.soon}</strong> due in 24h</span>
        {counts.mine !== null && <span><strong>{counts.mine}</strong> assigned to you</span>}
      </section>

      <div className="table-tools ws-tools">
        <div className="search-box">
          <Search size={17} />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search tasks or people..."
          />
        </div>
        <select className="filter-select" value={scope} onChange={(e) => setScope(e.target.value)}>
          <option value="all">All tasks</option>
          {me && <option value="mine">My tasks</option>}
          <option value="unassigned">Unassigned</option>
        </select>
      </div>

      {loading ? (
        <p className="ws-empty">Loading tasks...</p>
      ) : (
        <div className="ws-board">
          {COLUMNS.map(([status, label]) => {
            const columnTasks = shown.filter((t) => t.status === status);
            return (
              <section
                key={status}
                className={`ws-column ${dragOver === status ? "ws-drop" : ""}`}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOver(status);
                }}
                onDragLeave={() => setDragOver("")}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOver("");
                  moveTask(e.dataTransfer.getData("text/plain"), status);
                }}
              >
                <header className="ws-column-head">
                  <span className={`ws-dot ${status}`} />
                  <h2>{label}</h2>
                  <span className="record-count">{columnTasks.length}</span>
                </header>
                {columnTasks.length === 0 && <p className="ws-column-empty">Drop tasks here</p>}
                {columnTasks.map((task) => {
                  const state = dueState(task, now);
                  return (
                    <article
                      key={task.id}
                      className={`ws-card ${canMove(task) ? "" : "ws-locked"}`}
                      draggable={canMove(task)}
                      onDragStart={(e) => e.dataTransfer.setData("text/plain", task.id)}
                      onClick={() => setEditing(task)}
                      tabIndex={0}
                      onKeyDown={(e) => e.key === "Enter" && setEditing(task)}
                    >
                      <strong>{task.title}</strong>
                      {task.description && <p>{task.description}</p>}
                      <div className="ws-card-meta">
                        <span className="ws-person" title={nameOf(task.assigneeId)}>
                          {task.assigneeId ? (
                            <>
                              <span className="ws-avatar">{initials(nameOf(task.assigneeId))}</span>
                              {nameOf(task.assigneeId)}
                            </>
                          ) : (
                            <span className="subtle">Unassigned</span>
                          )}
                        </span>
                        {task.dueAt && (
                          <span className={`ws-due ${state}`}>
                            <CalendarClock size={12} /> {formatDue(task.dueAt)}
                          </span>
                        )}
                        {task.comments?.length > 0 && (
                          <span className="ws-comments">
                            <MessageCircle size={12} /> {task.comments.length}
                          </span>
                        )}
                      </div>
                    </article>
                  );
                })}
              </section>
            );
          })}
        </div>
      )}

      <div className="bottom-note">
        Changes appear for everyone instantly. Assigned employees get a reminder in Notifications
        when a task is due within 24 hours.
      </div>

      {editing && (
        <TaskModal
          task={editing.id ? tasks.find((t) => t.id === editing.id) || editing : null}
          employees={employees}
          me={me}
          canManage={canManage}
          canMove={editing.id ? canMove(editing) : true}
          nameOf={nameOf}
          onClose={() => setEditing(null)}
          onChanged={changed}
        />
      )}
    </div>
  );
}

function TaskModal({ task, employees, me, canManage, canMove, nameOf, onClose, onChanged }) {
  const [form, setForm] = useState(() =>
    task
      ? {
          ...emptyTask,
          ...task,
          description: task.description || "",
          assigneeId: task.assigneeId || "",
          dueAt: toLocalInput(task.dueAt),
        }
      : { ...emptyTask, assigneeId: me || "" },
  );
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const update = (key, value) => setForm((f) => ({ ...f, [key]: value }));
  const readOnly = !canManage;

  async function save(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const { error } = readOnly
      ? await supabase.rpc("move_task", {
          p_business_id: BUSINESS_ID,
          p_task_id: task.id,
          p_status: form.status,
        })
      : await supabase.rpc("save_task", {
          p_business_id: BUSINESS_ID,
          p_task: {
            id: task?.id || null,
            title: form.title,
            description: form.description,
            status: form.status,
            assigneeId: form.assigneeId || null,
            dueAt: form.dueAt ? new Date(form.dueAt).toISOString() : null,
            createdBy: me || null,
          },
        });
    setBusy(false);
    if (error) return setError(error.message);
    await onChanged(task ? "Task updated." : "Task added.");
    onClose();
  }

  async function remove() {
    if (!window.confirm(`Delete the task "${task.title}"? Its comments will be deleted too.`)) return;
    const { error } = await supabase.rpc("delete_task", {
      p_business_id: BUSINESS_ID,
      p_task_id: task.id,
    });
    if (error) return setError(error.message);
    await onChanged("Task deleted.");
    onClose();
  }

  async function addComment(event) {
    event.preventDefault();
    if (!comment.trim()) return;
    setBusy(true);
    const { error } = await supabase.rpc("add_task_comment", {
      p_business_id: BUSINESS_ID,
      p_task_id: task.id,
      p_author_id: me || null,
      p_body: comment,
    });
    setBusy(false);
    if (error) return setError(error.message);
    setComment("");
    await onChanged();
  }

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="employee-modal">
        <div className="modal-heading">
          <div>
            <div className="eyebrow">{task ? "TASK DETAILS" : "NEW TASK"}</div>
            <h2>{task ? task.title : "Add a task"}</h2>
            <p>
              {task
                ? `Created ${new Date(task.createdAt).toLocaleDateString()}${
                    task.createdBy ? ` by ${nameOf(task.createdBy)}` : ""
                  }`
                : "Give it a title, an owner and a deadline."}
            </p>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close">
            <X size={19} />
          </button>
        </div>
        {error && <div className="alert alert-error compact">{error}</div>}

        <form onSubmit={save}>
          <div className="form-grid">
            <label className="ws-span">
              Title
              <input
                required
                maxLength="200"
                disabled={readOnly}
                value={form.title}
                onChange={(e) => update("title", e.target.value)}
                placeholder="e.g. Pack today's orders"
              />
            </label>
            <label className="ws-span">
              Description
              <textarea
                rows="3"
                disabled={readOnly}
                value={form.description}
                onChange={(e) => update("description", e.target.value)}
                placeholder="Details, links or steps (optional)"
              />
            </label>
            <label>
              Assigned to
              <select
                disabled={readOnly}
                value={form.assigneeId}
                onChange={(e) => update("assigneeId", e.target.value)}
              >
                <option value="">Unassigned</option>
                {employees.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Deadline
              <input
                type="datetime-local"
                disabled={readOnly}
                value={form.dueAt}
                onChange={(e) => update("dueAt", e.target.value)}
              />
            </label>
            <label>
              Column
              <select
                disabled={!canMove}
                value={form.status}
                onChange={(e) => update("status", e.target.value)}
              >
                {COLUMNS.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {readOnly && (
            <p className="permission-help ws-help">
              You need the "Manage tasks" permission to edit task details.
              {canMove ? " You can still move this task because it is assigned to you." : ""}
            </p>
          )}
          <div className="modal-actions">
            {task && canManage && (
              <button type="button" className="button button-plain ws-danger" onClick={remove}>
                <Trash2 size={15} /> Delete
              </button>
            )}
            <span style={{ flex: 1 }} />
            <button type="button" className="button button-plain" onClick={onClose}>
              Cancel
            </button>
            {(canManage || canMove) && (
              <button className="button button-primary" disabled={busy}>
                {busy ? "Saving..." : task ? "Save changes" : "Add task"}
              </button>
            )}
          </div>
        </form>

        {task && (
          <div className="ws-comment-box">
            <div className="form-section-title">Comments ({task.comments?.length || 0})</div>
            {(task.comments || []).map((c) => (
              <div key={c.id} className="ws-comment">
                <span className="ws-avatar">{initials(nameOf(c.authorId))}</span>
                <div>
                  <strong>{nameOf(c.authorId)}</strong>{" "}
                  <small>{new Date(c.createdAt).toLocaleString()}</small>
                  <p>{c.body}</p>
                </div>
              </div>
            ))}
            <form className="ws-comment-form" onSubmit={addComment}>
              <input
                value={comment}
                maxLength="2000"
                onChange={(e) => setComment(e.target.value)}
                placeholder={`Comment as ${nameOf(me || null)}...`}
              />
              <button className="button button-primary" disabled={busy || !comment.trim()}>
                Post
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
