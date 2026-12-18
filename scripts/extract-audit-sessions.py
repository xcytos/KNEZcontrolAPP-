#!/usr/bin/env python3
"""
P-063 — Session graph fixture extractor for the relationship-graph layout audit.

Extracts the FULL node set of one or more TAQWIN sessions straight from the
live SQLite store (the same rows TaqwinDataService feeds into the graph via
the Tauri sqlite_execute_query bridge) and writes a JSON fixture that
src/features/data/components/layout/audit.ts + audit.test.ts consume.

Extracted per session (graph nodes + their linkage):
  session      -> session node (base layer)
  checkpoints  -> checkpoint nodes        (checkpoint_id, title, created_at, type)
  events       -> dev-event / event nodes (id, timestamp, title, type) — the
                  event title uses the EXACT rule from SessionEvolutionFullView
                  (trigger || content.trigger || content.data.trigger || type)
  prompts      -> prompt nodes            (prompt_id, prompt_number, cycle,
                  raw_text, status, type_class, created_at)
  improvised   -> improvised version cards (iteration_id, prompt_id,
                  iteration_no, improvised_text, created_at, scope)
  tickets      -> ticket cards            (ticket_id, prompt_id, iteration_id,
                  type, description, priority, status, created_at)
  documents    -> doclist box             (document_id, title, doc_type,
                  created_at) — documents live in PostgreSQL, not SQLite, so
                  they are passed in via --docs-json (see DOCS below; captured
                  from document_manager.list_documents for these sessions)
  files        -> counts only (not graph nodes)

Usage:
  python scripts/extract-audit-sessions.py \
      [--db C:\\Users\\<u>\\taqwin_memory.db] \
      [--sessions CA051 CA024 CA052] \
      [--out src/features/data/components/layout/__fixtures__/audit-sessions.json]
"""
import argparse
import json
import os
import sqlite3
import sys
from datetime import datetime, timezone

# ── Document Manager (PostgreSQL) metadata for the audited sessions ────────
# SQLite has no document rows; the doclist boxes need real titles + created_at
# timestamps (they bucket into checkpoints). Captured via
# document_manager.list_documents(session_id=...) — extend/replace with
# --docs-json when auditing other sessions.
DOCS = {
    "CA051": [
        {"document_id": "e415df5a-9a9e-4076-aa10-5e89f6e9a2fa", "title": "treVR Design Decisions & Rules (project contract)", "doc_type": "specification", "created_at": "2026-12-13T00:14:37.075693+00:00"},
        {"document_id": "e91d23c5-2c90-4fa8-b255-628f52720407", "title": "07 VR Player Control Design — treVR next milestone", "doc_type": "design", "created_at": "2026-12-12T23:00:23.929921+00:00"},
        {"document_id": "60e655f5-7414-4cbf-8b57-f4c99a161340", "title": "TAQWIN_AGENT_MCP Registry — CA051", "doc_type": "note", "created_at": "2026-12-12T21:03:31.935845+00:00"},
        {"document_id": "f70236fa-6374-438d-87ea-fe565df30ebf", "title": "TAQWIN_DOCUMENT_MANAGER_MCP Registry — CA051", "doc_type": "note", "created_at": "2026-12-12T21:03:31.082873+00:00"},
        {"document_id": "cdd062a7-95d2-48ff-a020-e372bc8a5341", "title": "TAQWIN_SESSION_MCP Registry — CA051", "doc_type": "note", "created_at": "2026-12-12T21:03:29.372980+00:00"},
        {"document_id": "6c2b0e01-4070-4891-9e88-fffb3383e02d", "title": "05 Integrity Findings Registry — CA051", "doc_type": "other", "created_at": "2026-12-12T21:03:26.891901+00:00"},
        {"document_id": "34397853-96f8-4808-bec3-b7b5187a9d0e", "title": "04 Network Schema Definitions — TAQWIN Stores", "doc_type": "specification", "created_at": "2026-12-12T21:03:25.423822+00:00"},
        {"document_id": "452ae8f7-42ac-47c8-b080-e4e24c010675", "title": "03 Ticket History Index — CA051", "doc_type": "ticket", "created_at": "2026-12-12T21:03:24.999872+00:00"},
        {"document_id": "dabfce00-1322-46a6-9a0a-f856e0770602", "title": "02 Prompt History Index — CA051", "doc_type": "other", "created_at": "2026-12-12T21:03:24.458844+00:00"},
        {"document_id": "54ec63ae-6f6e-4d55-aeeb-4729e1b2d104", "title": "01 Session Description — treVR Initiation (CA051)", "doc_type": "note", "created_at": "2026-12-12T21:02:49.964864+00:00"},
        {"document_id": "5dc962e4-2068-4500-99b6-eb23d0a309e3", "title": "00 Mission Index — treVR Project Initiation (CA051)", "doc_type": "plan", "created_at": "2026-12-12T21:02:49.489978+00:00"},
    ],
    "CA024": [
        {"document_id": "d903dd7e-8af7-43a5-8dc4-2ffba6b1e45d", "title": "web_data — Design style-guide research (Vercel / AWS / GitHub)", "doc_type": "note", "created_at": "2026-12-12T22:26:03.742744+00:00"},
        {"document_id": "bbf62ba8-76c4-4da0-87e6-975074e665d4", "title": "Relationship Graph v2 — Integration Plan (Reference Studio vs Ours + 6 Phases)", "doc_type": "plan", "created_at": "2026-12-09T00:56:35.782976+00:00"},
        {"document_id": "ddaf528e-8ae8-49b7-af6f-ea10fc366e12", "title": "CA024 05 Integrity Findings Registry", "doc_type": "note", "created_at": "2026-08-22T21:33:07.964238+00:00"},
        {"document_id": "964b041d-9717-4f64-a5e0-e37956268540", "title": "CA024 04 Network Schema Definitions", "doc_type": "note", "created_at": "2026-08-22T21:32:50.045028+00:00"},
        {"document_id": "8f2a0329-12be-43e3-b1c0-d362df20ff8f", "title": "CA024 03 Ticket History Index", "doc_type": "note", "created_at": "2026-08-22T21:32:42.816994+00:00"},
        {"document_id": "cf85a339-6161-477e-b717-4318b07ce0b2", "title": "CA024 02 Prompt History Index", "doc_type": "note", "created_at": "2026-08-22T21:32:25.085460+00:00"},
        {"document_id": "c4fbe529-0696-4e4a-838e-481ad6f96eb4", "title": "CA024 01 Session Description", "doc_type": "note", "created_at": "2026-08-22T21:32:21.247946+00:00"},
        {"document_id": "46331715-f641-4e7d-ad21-e0a5e7f11ccf", "title": "CA024 00 Mission Index", "doc_type": "note", "created_at": "2026-08-22T21:32:20.855845+00:00"},
        {"document_id": "911850c9-883e-459a-a52e-7805877445bf", "title": "CA024-CP007: CombinedView UX cleanup - debug labels, Agents page fix", "doc_type": "note", "created_at": "2026-07-12T18:39:00.475629+00:00"},
        {"document_id": "3010c0e3-655d-4fd6-9d89-f3bcc85a3b07", "title": "Combined Viewer — Phase 2 Implementation Report", "doc_type": "design", "created_at": "2026-07-08T19:56:50.139992+00:00"},
        {"document_id": "51d4134b-45f0-47d8-89ec-1fcf9535b78d", "title": "Combined Viewer Architecture Plan", "doc_type": "design", "created_at": "2026-07-08T14:31:03.802375+00:00"},
    ],
    "CA052": [
        {"document_id": "20ab5ace-f78c-4ff1-8b2e-8af03d249b29", "title": "CA052 Implementation Specification v2 (review-responsive)", "doc_type": "specification", "created_at": "2026-12-18T14:59:37.692868+00:00"},
        {"document_id": "66d2fabd-36ff-41fd-8fe5-211f755d9503", "title": "CA052 Enhancement Roadmap — 5 Category Designs", "doc_type": "note", "created_at": "2026-12-18T14:22:26.336849+00:00"},
        {"document_id": "a5891f5d-e6d9-4a5e-bfb1-cae5a39bb131", "title": "CA052 Database Analysis & Optimization Report", "doc_type": "note", "created_at": "2026-12-17T23:41:12.506853+00:00"},
        {"document_id": "30f9b314-c9c5-417b-b68d-4bcd59392ef4", "title": "05 Integrity Findings Registry — CA052", "doc_type": "note", "created_at": "2026-12-17T22:18:50.374123+00:00"},
        {"document_id": "3cc749e8-f295-4b51-ad7c-299536042f05", "title": "04 Network Schema Definitions — TAQWIN stores", "doc_type": "specification", "created_at": "2026-12-17T22:18:49.965055+00:00"},
        {"document_id": "4a258421-19bf-476f-98f2-93e765b85595", "title": "03 Ticket History Index — CA052", "doc_type": "ticket", "created_at": "2026-12-17T22:18:49.574181+00:00"},
        {"document_id": "f93f86fa-134c-4a8c-b1dd-f9f63579a183", "title": "02 Prompt History Index — CA052", "doc_type": "ticket", "created_at": "2026-12-17T22:18:49.205225+00:00"},
        {"document_id": "37f85bd1-0c3a-4db3-99a9-6447fdfa451c", "title": "01 Session Description — CA052 (living brief)", "doc_type": "note", "created_at": "2026-12-17T22:18:48.769053+00:00"},
        {"document_id": "13adf40e-e421-45ea-8cac-2c5980f5ee53", "title": "00 Mission Index — CA052 Database Analysis & Optimization", "doc_type": "plan", "created_at": "2026-12-17T22:18:48.368977+00:00"},
    ],
}

DEFAULT_DB = r"C:\Users\syedm\taqwin_memory.db"
DEFAULT_OUT = os.path.join(
    "src", "features", "data", "components", "layout", "__fixtures__",
    "audit-sessions.json",
)
DEFAULT_SESSIONS = ["CA051", "CA024", "CA052"]


def parse_args():
    p = argparse.ArgumentParser(description="Extract TAQWIN session graph fixtures for the layout audit")
    p.add_argument("--db", default=DEFAULT_DB, help="path to taqwin_memory.db (live store)")
    p.add_argument("--sessions", nargs="+", default=DEFAULT_SESSIONS, help="session ids to extract")
    p.add_argument("--out", default=DEFAULT_OUT, help="output JSON path (relative to repo root)")
    p.add_argument("--docs-json", default=None,
                   help="optional JSON file: {session_id: [{document_id,title,doc_type,created_at}]} "
                        "to override the embedded Document Manager metadata")
    return p.parse_args()


def event_title(row, parsed_content):
    """EXACT title rule from SessionEvolutionFullView's graphEvents memo."""
    # d.trigger / d.title do not exist on the events row -> falls through
    if isinstance(parsed_content, dict):
        t = parsed_content.get("trigger")
        if t:
            return str(t)
        data = parsed_content.get("data")
        if isinstance(data, dict) and data.get("trigger"):
            return str(data["trigger"])
    return str(row["event_type"] or "dev event")


def extract_session(db, sid, docs):
    row = db.execute(
        "SELECT session_id, display_id, name, project_id, project_path, created_at, updated_at, status "
        "FROM sessions WHERE session_id = ?", (sid,)).fetchone()
    if row is None:
        raise SystemExit(f"session not found: {sid}")
    session = dict(row)

    checkpoints = [dict(r) for r in db.execute(
        "SELECT checkpoint_id, title, created_at, type FROM checkpoints "
        "WHERE session_id = ? ORDER BY created_at ASC", (sid,))]

    events = []
    for r in db.execute(
            "SELECT event_id, event_type, content, created_at FROM events "
            "WHERE session_id = ? ORDER BY created_at ASC", (sid,)):
        content = r["content"]
        parsed = None
        if isinstance(content, str) and content:
            try:
                parsed = json.loads(content)
            except (ValueError, TypeError):
                parsed = None
        events.append({
            "event_id": r["event_id"],
            "event_type": r["event_type"],
            "created_at": r["created_at"],
            "title": event_title(r, parsed),
        })

    prompts = [dict(r) for r in db.execute(
        "SELECT prompt_id, prompt_number, range_id, raw_text, type_class, status, cycle, created_at "
        "FROM prompts WHERE session_id = ? ORDER BY prompt_number ASC", (sid,))]

    improvised = [dict(r) for r in db.execute(
        "SELECT iteration_id, prompt_id, scope, cycle_number, iteration_no, improvised_text, "
        "tickets_created, status, created_at FROM improvised_prompts "
        "WHERE session_id = ? ORDER BY prompt_id ASC, iteration_no ASC", (sid,))]

    tickets = [dict(r) for r in db.execute(
        "SELECT ticket_id, prompt_id, iteration_id, scope, cycle_number, type, description, "
        "priority, status, created_at FROM tickets "
        "WHERE session_id = ? ORDER BY created_at ASC", (sid,))]

    file_count = db.execute(
        "SELECT COUNT(*) FROM files WHERE session_id = ?", (sid,)).fetchone()[0]

    counts = {
        "checkpoints": len(checkpoints),
        "events": len(events),
        "prompts": len(prompts),
        "improvised": len(improvised),
        "tickets": len(tickets),
        "documents": len(docs),
        "files": file_count,
    }
    # connection linkage (raw FK edges the graph will wire up)
    links = {
        "events_to_checkpoint_rule": "first cp at-or-after event.created_at (graph rule)",
        "prompts_per_checkpoint_rule": "first cp at-or-after prompt.created_at",
        "tickets_per_prompt": sum(1 for t in tickets if t["prompt_id"]),
        "improvised_per_prompt": sum(1 for i in improvised if i["prompt_id"]),
        "tickets_via_iteration": sum(1 for t in tickets if t["iteration_id"]),
    }
    return {
        "session_id": session["session_id"],
        "display_id": session["display_id"] or session["session_id"],
        "name": session["name"],
        "project_id": session["project_id"],
        "project_path": session["project_path"],
        "status": session["status"],
        "created_at": session["created_at"],
        "counts": counts,
        "links": links,
        "documents": docs,
        "checkpoints": checkpoints,
        "events": events,
        "prompts": prompts,
        "improvised": improvised,
        "tickets": tickets,
    }


def main():
    args = parse_args()
    if not os.path.exists(args.db):
        raise SystemExit(f"db not found: {args.db}")

    docs_map = dict(DOCS)
    if args.docs_json:
        with io_open(args.docs_json) as f:
            docs_map.update(json.load(f))

    db = sqlite3.connect(f"file:{args.db}?mode=ro", uri=True)
    db.row_factory = sqlite3.Row

    sessions = [extract_session(db, sid, docs_map.get(sid, [])) for sid in args.sessions]
    db.close()

    totals = {k: sum(s["counts"][k] for s in sessions)
              for k in sessions[0]["counts"]}
    fixture = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "source": {
            "sqlite": args.db,
            "documents": "document_manager.list_documents (PostgreSQL) — embedded/override",
            "extractor": "scripts/extract-audit-sessions.py",
        },
        "sessions": sessions,
        "totals": totals,
    }

    out_path = args.out
    os.makedirs(os.path.dirname(out_path) or ".", exist_ok=True)
    with io_open(out_path, "w", encoding="utf-8") as f:
        json.dump(fixture, f, ensure_ascii=False, indent=1)
        f.write("\n")

    # quantity report
    print(f"wrote {out_path} ({os.path.getsize(out_path)} bytes)")
    hdr = f"{'session':8} " + " ".join(f"{k:>11}" for k in totals)
    print(hdr)
    for s in sessions:
        print(f"{s['session_id']:8} " + " ".join(f"{s['counts'][k]:>11}" for k in totals))
    print(f"{'TOTAL':8} " + " ".join(f"{totals[k]:>11}" for k in totals))


def io_open(path, mode="r", encoding=None):
    import io
    return io.open(path, mode, encoding=encoding)


if __name__ == "__main__":
    main()
