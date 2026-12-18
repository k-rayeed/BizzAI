# BizzAI
An AI powered Business Management System for small businesses and startups.

## Team Workspace: Task Board & Documents/Notes

Two pages in the sidebar: **Task board** and **Documents & notes**.

### Setup (once)
1. Run `supabase/setup.sql` first if you haven't already.
2. In Supabase → SQL Editor, paste and run `supabase/workspace.sql`.
   It creates the `tasks`, `task_comments`, `doc_folders`, `documents` and `notes`
   tables, the functions the pages call, and a private storage bucket
   called `business-documents` (20 MB per file). It is safe to run again.
3. Restart `npm run dev` in `frontend/`.

### Task board
- To Do / Doing / Done columns, drag cards between them.
- Each task has a title, description, assigned employee, deadline and comments.
- Changes show up for everyone with the page open right away (Supabase Realtime broadcast).
- Reminders: when a task is due within 24 hours (or is overdue), a "Task deadlines"
  notification is added to the Notifications page once. The check runs whenever the
  board is open; to run it even when nobody is online, enable `pg_cron` and
  uncomment the job at the end of `workspace.sql`.
- People with the "Manage tasks" permission (or Administrators) can add, edit and delete
  tasks. Everyone else can comment and move tasks assigned to them.

### Documents & notes
- Upload files (documents, spreadsheets, PDFs, images) and organise them into folders.
- Write internal notes, also kept in folders.
- Share any file or note with specific team members.
- People with "Manage documents" (or Administrators) see everything; others see their
  own items plus the ones shared with them.

### "Acting as"
The app has no login yet, so both pages have an **Acting as** menu to choose which
employee you are (the choice is shared with the Notifications page). Leaving it on
"Business owner" shows everything. Because of this, the permission checks happen in
the browser only. When login is added, the functions in `workspace.sql` should check
the signed-in user instead.
