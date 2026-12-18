import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Download,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  Pencil,
  Plus,
  Search,
  Share2,
  StickyNote,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { supabase, BUSINESS_ID, configError } from "../supabaseClient";
import { WhoAmI, useLiveReload, useWorkspaceUser } from "./useWorkspace";
import "./workspace.css";

const BUCKET = "business-documents";
const MAX_BYTES = 20 * 1024 * 1024;
const ALL = "__all";
const UNFILED = "__unfiled";

function formatSize(bytes) {
  if (bytes == null) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function safeFileName(name) {
  return name.replace(/[^\w.-]+/g, "_").slice(-100) || "file";
}

function fileKind(doc) {
  const ext = (doc.name.split(".").pop() || "").toLowerCase();
  if (["xls", "xlsx", "csv", "ods"].includes(ext)) return "Spreadsheet";
  if (ext === "pdf") return "PDF";
  if (["doc", "docx", "odt", "txt", "rtf"].includes(ext)) return "Document";
  if (["png", "jpg", "jpeg", "webp", "gif"].includes(ext)) return "Image";
  return ext ? ext.toUpperCase() : "File";
}

export default function Documents() {
  const { employees, me, setMe, can, nameOf } = useWorkspaceUser();
  const [data, setData] = useState({ folders: [], documents: [], notes: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(configError);
  const [notice, setNotice] = useState("");
  const [tab, setTab] = useState("files");
  const [folder, setFolder] = useState(ALL);
  const [scope, setScope] = useState("all");
  const [search, setSearch] = useState("");
  const [modal, setModal] = useState(null); // {type: 'upload'|'doc'|'note', item}

  const canSeeAll = can("MANAGE_DOCUMENTS");

  const load = useCallback(async () => {
    if (!supabase) return setLoading(false);
    const { data, error } = await supabase.rpc("list_documents_and_notes", {
      p_business_id: BUSINESS_ID,
    });
    if (error) setError(`Could not load documents: ${error.message}`);
    else {
      setData(data || { folders: [], documents: [], notes: [] });
      setError("");
    }
    setLoading(false);
  }, []);

  const notifyOthers = useLiveReload("documents", load);

  async function changed(message) {
    await load();
    notifyOthers();
    if (message) setNotice(message);
  }

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 3000);
    return () => clearTimeout(timer);
  }, [notice]);

  const isMine = (item) => (item.ownerId || "") === me;
  const isSharedWithMe = (item) => Boolean(me) && (item.sharedWith || []).includes(me);
  const visible = (item) => canSeeAll || isMine(item) || isSharedWithMe(item);
  const canEdit = (item) => canSeeAll || isMine(item);

  const filterItems = (items, text) => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (!visible(item)) return false;
      if (folder === UNFILED && item.folderId) return false;
      if (folder !== ALL && folder !== UNFILED && item.folderId !== folder) return false;
      if (scope === "mine" && !isMine(item)) return false;
      if (scope === "shared" && !isSharedWithMe(item)) return false;
      return !q || text(item).toLowerCase().includes(q);
    });
  };

  const files = filterItems(data.documents, (d) => d.name);
  const notes = filterItems(data.notes, (n) => `${n.title} ${n.body}`);
  const folderName = (id) => data.folders.find((f) => f.id === id)?.name || "Unfiled";

  const folderCounts = useMemo(() => {
    const counts = {};
    [...data.documents, ...data.notes].forEach((item) => {
      if (!(canSeeAll || (item.ownerId || "") === me || (item.sharedWith || []).includes(me))) return;
      const key = item.folderId || UNFILED;
      counts[key] = (counts[key] || 0) + 1;
      counts[ALL] = (counts[ALL] || 0) + 1;
    });
    return counts;
  }, [data, canSeeAll, me]);

  async function addFolder() {
    const name = window.prompt("New folder name");
    if (!name?.trim()) return;
    const { data: id, error } = await supabase.rpc("save_doc_folder", {
      p_business_id: BUSINESS_ID,
      p_name: name,
    });
    if (error) return setError(error.message);
    setFolder(id);
    await changed("Folder created.");
  }

  async function removeFolder(f) {
    if (
      !window.confirm(
        `Delete the folder "${f.name}"? Files and notes inside are kept and moved to Unfiled.`,
      )
    )
      return;
    const { error } = await supabase.rpc("delete_doc_folder", {
      p_business_id: BUSINESS_ID,
      p_folder_id: f.id,
    });
    if (error) return setError(error.message);
    setFolder(ALL);
    await changed("Folder deleted.");
  }

  async function download(doc) {
    const { data: link, error } = await supabase.storage
      .from(BUCKET)
      .createSignedUrl(doc.filePath, 60, { download: doc.name });
    if (error) return setError(`Could not download: ${error.message}`);
    window.open(link.signedUrl, "_blank", "noopener");
  }

  async function removeDocument(doc) {
    if (!window.confirm(`Delete "${doc.name}"? This cannot be undone.`)) return;
    const { data: path, error } = await supabase.rpc("delete_document", {
      p_business_id: BUSINESS_ID,
      p_document_id: doc.id,
    });
    if (error) return setError(error.message);
    const cleanup = await supabase.storage.from(BUCKET).remove([path]);
    await changed(
      cleanup.error ? "File deleted, but the stored copy could not be removed." : "File deleted.",
    );
  }

  const currentFolderId = folder === ALL || folder === UNFILED ? "" : folder;

  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <div className="eyebrow">TEAM WORKSPACE</div>
          <h1>Documents &amp; notes</h1>
          <p>Keep business files and notes in folders and share them with your team.</p>
        </div>
        <div className="ws-heading-actions">
          <WhoAmI employees={employees} me={me} setMe={setMe} />
          <button className="button button-plain" onClick={() => setModal({ type: "note" })}>
            <StickyNote size={16} /> New note
          </button>
          <button className="button button-primary" onClick={() => setModal({ type: "upload" })}>
            <Upload size={16} /> Upload file
          </button>
        </div>
      </div>

      {error && (
        <div className="alert alert-error">
          {error}
          <button onClick={() => setError("")}>Dismiss</button>
        </div>
      )}
      {notice && <div className="alert alert-success">{notice}</div>}

      <div className="ws-docs">
        <aside className="content-card ws-folders">
          <div className="ws-folders-head">
            <h2>Folders</h2>
            <button className="icon-button" title="New folder" onClick={addFolder}>
              <FolderPlus size={17} />
            </button>
          </div>
          {[
            [ALL, "All items"],
            [UNFILED, "Unfiled"],
          ].map(([id, label]) => (
            <button
              key={id}
              className={`ws-folder ${folder === id ? "active" : ""}`}
              onClick={() => setFolder(id)}
            >
              {folder === id ? <FolderOpen size={16} /> : <Folder size={16} />}
              <span>{label}</span>
              <small>{folderCounts[id] || 0}</small>
            </button>
          ))}
          {data.folders.map((f) => (
            <div key={f.id} className={`ws-folder ${folder === f.id ? "active" : ""}`}>
              <button className="ws-folder-name" onClick={() => setFolder(f.id)}>
                {folder === f.id ? <FolderOpen size={16} /> : <Folder size={16} />}
                <span>{f.name}</span>
              </button>
              <small>{folderCounts[f.id] || 0}</small>
              {canSeeAll && (
                <button
                  className="icon-button delete-action ws-folder-delete"
                  title={`Delete folder ${f.name}`}
                  onClick={() => removeFolder(f)}
                >
                  <Trash2 size={13} />
                </button>
              )}
            </div>
          ))}
        </aside>

        <section className="content-card ws-docs-main">
          <div className="ws-tabs">
            <button className={tab === "files" ? "active" : ""} onClick={() => setTab("files")}>
              <FileText size={15} /> Files <span>{files.length}</span>
            </button>
            <button className={tab === "notes" ? "active" : ""} onClick={() => setTab("notes")}>
              <StickyNote size={15} /> Notes <span>{notes.length}</span>
            </button>
          </div>
          <div className="table-tools ws-tools-inner">
            <div className="search-box">
              <Search size={17} />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={tab === "files" ? "Search file names..." : "Search notes..."}
              />
            </div>
            <select className="filter-select" value={scope} onChange={(e) => setScope(e.target.value)}>
              <option value="all">Everything I can see</option>
              <option value="mine">Created by me</option>
              {me && <option value="shared">Shared with me</option>}
            </select>
          </div>

          {loading ? (
            <p className="ws-empty">Loading...</p>
          ) : tab === "files" ? (
            <div className="table-scroll">
              <table className="employee-table">
                <thead>
                  <tr>
                    <th>NAME</th>
                    <th>FOLDER</th>
                    <th>OWNER</th>
                    <th>SHARED WITH</th>
                    <th>SIZE</th>
                    <th>UPLOADED</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {files.length === 0 ? (
                    <tr>
                      <td colSpan="7" className="table-message">
                        No files here yet. Use "Upload file" to add one.
                      </td>
                    </tr>
                  ) : (
                    files.map((doc) => (
                      <tr key={doc.id}>
                        <td>
                          <div className="employee-cell">
                            <div className="employee-avatar">
                              <FileText size={15} />
                            </div>
                            <div>
                              <strong>{doc.name}</strong>
                              <small>{fileKind(doc)}</small>
                            </div>
                          </div>
                        </td>
                        <td>{folderName(doc.folderId)}</td>
                        <td>{nameOf(doc.ownerId)}</td>
                        <td>
                          <SharedList ids={doc.sharedWith} nameOf={nameOf} />
                        </td>
                        <td>{formatSize(doc.sizeBytes)}</td>
                        <td>{new Date(doc.createdAt).toLocaleDateString()}</td>
                        <td>
                          <div className="row-actions">
                            <button className="icon-button" title="Download" onClick={() => download(doc)}>
                              <Download size={16} />
                            </button>
                            {canEdit(doc) && (
                              <>
                                <button
                                  className="icon-button"
                                  title="Rename, move or share"
                                  onClick={() => setModal({ type: "doc", item: doc })}
                                >
                                  <Share2 size={16} />
                                </button>
                                <button
                                  className="icon-button delete-action"
                                  title="Delete file"
                                  onClick={() => removeDocument(doc)}
                                >
                                  <Trash2 size={16} />
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="ws-notes">
              {notes.length === 0 && (
                <p className="ws-empty">No notes here yet. Use "New note" to write one.</p>
              )}
              {notes.map((note) => (
                <button
                  key={note.id}
                  className="ws-note"
                  onClick={() => setModal({ type: "note", item: note })}
                >
                  <strong>{note.title}</strong>
                  <p>{note.body || <span className="subtle">Empty note</span>}</p>
                  <small>
                    {nameOf(note.ownerId)} · {folderName(note.folderId)} ·{" "}
                    {new Date(note.updatedAt).toLocaleDateString()}
                    {note.sharedWith?.length > 0 && ` · shared with ${note.sharedWith.length}`}
                  </small>
                </button>
              ))}
            </div>
          )}
          <div className="table-footer">
            <span>
              {canSeeAll
                ? "You can see every file and note in the business."
                : "You see your own items and those shared with you."}
            </span>
            <span>Files are stored privately in Supabase</span>
          </div>
        </section>
      </div>

      {modal?.type === "upload" && (
        <UploadModal
          folders={data.folders}
          defaultFolder={currentFolderId}
          employees={employees}
          me={me}
          onClose={() => setModal(null)}
          onDone={() => changed("File uploaded.")}
        />
      )}
      {modal?.type === "doc" && (
        <DocumentModal
          doc={modal.item}
          folders={data.folders}
          employees={employees}
          onClose={() => setModal(null)}
          onDone={() => changed("File updated.")}
        />
      )}
      {modal?.type === "note" && (
        <NoteModal
          note={modal.item || null}
          folders={data.folders}
          defaultFolder={currentFolderId}
          employees={employees}
          me={me}
          readOnly={modal.item ? !canEdit(modal.item) : false}
          nameOf={nameOf}
          onClose={() => setModal(null)}
          onDone={(message) => changed(message)}
        />
      )}
    </div>
  );
}

function SharedList({ ids = [], nameOf }) {
  if (!ids.length) return <span className="subtle">Only owner</span>;
  const names = ids.map((id) => nameOf(id));
  return (
    <span title={names.join(", ")}>
      {names.slice(0, 2).join(", ")}
      {names.length > 2 ? ` +${names.length - 2}` : ""}
    </span>
  );
}

function ModalShell({ eyebrow, title, subtitle, onClose, children }) {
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
            <div className="eyebrow">{eyebrow}</div>
            <h2>{title}</h2>
            {subtitle && <p>{subtitle}</p>}
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close">
            <X size={19} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

function FolderSelect({ folders, value, onChange, disabled }) {
  return (
    <select value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
      <option value="">Unfiled</option>
      {folders.map((f) => (
        <option key={f.id} value={f.id}>
          {f.name}
        </option>
      ))}
    </select>
  );
}

function SharePicker({ employees, ownerId, value, onChange, disabled }) {
  const people = employees.filter((e) => e.id !== ownerId);
  const toggle = (id) =>
    onChange(value.includes(id) ? value.filter((v) => v !== id) : [...value, id]);
  return (
    <>
      <div className="form-section-title permission-title">
        Share with team members <span>{value.length} selected</span>
      </div>
      {people.length === 0 ? (
        <p className="permission-help">Add employees first to share with them.</p>
      ) : (
        <div className="permission-grid">
          {people.map((e) => (
            <label className="permission-option" key={e.id}>
              <input
                type="checkbox"
                disabled={disabled}
                checked={value.includes(e.id)}
                onChange={() => toggle(e.id)}
              />
              <span className="custom-check">
                <span />
              </span>
              <span>{e.name}</span>
            </label>
          ))}
        </div>
      )}
    </>
  );
}

function UploadModal({ folders, defaultFolder, employees, me, onClose, onDone }) {
  const [file, setFile] = useState(null);
  const [name, setName] = useState("");
  const [folderId, setFolderId] = useState(defaultFolder);
  const [sharedWith, setSharedWith] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  function pick(event) {
    const chosen = event.target.files?.[0] || null;
    setFile(chosen);
    if (chosen) setName(chosen.name);
  }

  async function submit(event) {
    event.preventDefault();
    if (!file) return setError("Choose a file to upload.");
    if (file.size > MAX_BYTES) return setError("Files can be up to 20 MB.");
    setBusy(true);
    setError("");
    const path = `${BUSINESS_ID}/${crypto.randomUUID()}-${safeFileName(file.name)}`;
    const upload = await supabase.storage.from(BUCKET).upload(path, file, {
      contentType: file.type || undefined,
    });
    if (upload.error) {
      setBusy(false);
      return setError(`Upload failed: ${upload.error.message}`);
    }
    const { error } = await supabase.rpc("save_document", {
      p_business_id: BUSINESS_ID,
      p_doc: {
        name: name.trim() || file.name,
        filePath: path,
        mimeType: file.type || null,
        sizeBytes: file.size,
        folderId: folderId || null,
        ownerId: me || null,
        sharedWith,
      },
    });
    if (error) {
      await supabase.storage.from(BUCKET).remove([path]);
      setBusy(false);
      return setError(error.message);
    }
    await onDone();
    onClose();
  }

  return (
    <ModalShell
      eyebrow="NEW FILE"
      title="Upload a file"
      subtitle="Documents, spreadsheets, PDFs or images up to 20 MB."
      onClose={onClose}
    >
      {error && <div className="alert alert-error compact">{error}</div>}
      <form onSubmit={submit}>
        <div className="form-grid">
          <label className="ws-span">
            File
            <input type="file" onChange={pick} className="ws-file-input" />
          </label>
          <label>
            Name
            <input
              value={name}
              maxLength="200"
              onChange={(e) => setName(e.target.value)}
              placeholder="File name"
            />
          </label>
          <label>
            Folder
            <FolderSelect folders={folders} value={folderId} onChange={setFolderId} />
          </label>
        </div>
        <SharePicker employees={employees} ownerId={me} value={sharedWith} onChange={setSharedWith} />
        <div className="modal-actions">
          <button type="button" className="button button-plain" onClick={onClose}>
            Cancel
          </button>
          <button className="button button-primary" disabled={busy || !file}>
            <Upload size={15} /> {busy ? "Uploading..." : "Upload"}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

function DocumentModal({ doc, folders, employees, onClose, onDone }) {
  const [name, setName] = useState(doc.name);
  const [folderId, setFolderId] = useState(doc.folderId || "");
  const [sharedWith, setSharedWith] = useState(doc.sharedWith || []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    const { error } = await supabase.rpc("save_document", {
      p_business_id: BUSINESS_ID,
      p_doc: { id: doc.id, name, folderId: folderId || null, sharedWith },
    });
    setBusy(false);
    if (error) return setError(error.message);
    await onDone();
    onClose();
  }

  return (
    <ModalShell eyebrow="FILE SETTINGS" title={doc.name} subtitle="Rename, move or share this file." onClose={onClose}>
      {error && <div className="alert alert-error compact">{error}</div>}
      <form onSubmit={submit}>
        <div className="form-grid">
          <label>
            Name
            <input required maxLength="200" value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <label>
            Folder
            <FolderSelect folders={folders} value={folderId} onChange={setFolderId} />
          </label>
        </div>
        <SharePicker
          employees={employees}
          ownerId={doc.ownerId}
          value={sharedWith}
          onChange={setSharedWith}
        />
        <div className="modal-actions">
          <button type="button" className="button button-plain" onClick={onClose}>
            Cancel
          </button>
          <button className="button button-primary" disabled={busy}>
            {busy ? "Saving..." : "Save changes"}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

function NoteModal({ note, folders, defaultFolder, employees, me, readOnly, nameOf, onClose, onDone }) {
  const [form, setForm] = useState(() => ({
    title: note?.title || "",
    body: note?.body || "",
    folderId: note ? note.folderId || "" : defaultFolder,
    sharedWith: note?.sharedWith || [],
  }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const update = (key, value) => setForm((f) => ({ ...f, [key]: value }));

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    const { error } = await supabase.rpc("save_note", {
      p_business_id: BUSINESS_ID,
      p_note: {
        id: note?.id || null,
        title: form.title,
        body: form.body,
        folderId: form.folderId || null,
        ownerId: note ? undefined : me || null,
        sharedWith: form.sharedWith,
      },
    });
    setBusy(false);
    if (error) return setError(error.message);
    await onDone(note ? "Note saved." : "Note created.");
    onClose();
  }

  async function remove() {
    if (!window.confirm(`Delete the note "${note.title}"? This cannot be undone.`)) return;
    const { error } = await supabase.rpc("delete_note", {
      p_business_id: BUSINESS_ID,
      p_note_id: note.id,
    });
    if (error) return setError(error.message);
    await onDone("Note deleted.");
    onClose();
  }

  return (
    <ModalShell
      eyebrow={note ? (readOnly ? "SHARED NOTE" : "EDIT NOTE") : "NEW NOTE"}
      title={note ? note.title : "Write a note"}
      subtitle={
        note
          ? `By ${nameOf(note.ownerId)} · last edited ${new Date(note.updatedAt).toLocaleString()}`
          : "Internal notes for you and the people you share them with."
      }
      onClose={onClose}
    >
      {error && <div className="alert alert-error compact">{error}</div>}
      <form onSubmit={submit}>
        <div className="form-grid">
          <label>
            Title
            <input
              required
              maxLength="200"
              disabled={readOnly}
              value={form.title}
              onChange={(e) => update("title", e.target.value)}
              placeholder="e.g. Supplier contacts"
            />
          </label>
          <label>
            Folder
            <FolderSelect
              folders={folders}
              value={form.folderId}
              disabled={readOnly}
              onChange={(v) => update("folderId", v)}
            />
          </label>
          <label className="ws-span">
            Note
            <textarea
              rows="10"
              maxLength="50000"
              readOnly={readOnly}
              value={form.body}
              onChange={(e) => update("body", e.target.value)}
              placeholder="Write anything your team needs to remember..."
            />
          </label>
        </div>
        {!readOnly && (
          <SharePicker
            employees={employees}
            ownerId={note ? note.ownerId : me}
            value={form.sharedWith}
            onChange={(v) => update("sharedWith", v)}
          />
        )}
        <div className="modal-actions">
          {note && !readOnly && (
            <button type="button" className="button button-plain ws-danger" onClick={remove}>
              <Trash2 size={15} /> Delete
            </button>
          )}
          <span style={{ flex: 1 }} />
          <button type="button" className="button button-plain" onClick={onClose}>
            {readOnly ? "Close" : "Cancel"}
          </button>
          {!readOnly && (
            <button className="button button-primary" disabled={busy}>
              {note ? <Pencil size={15} /> : <Plus size={15} />} {busy ? "Saving..." : note ? "Save note" : "Create note"}
            </button>
          )}
        </div>
      </form>
    </ModalShell>
  );
}
