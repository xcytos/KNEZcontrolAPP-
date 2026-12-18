import { beforeAll, describe, expect, it } from 'vitest';
import fixtureJson from './__fixtures__/audit-sessions.json';
import {
  AUDIT_PLACEMENTS,
  auditGraph,
  buildFullGraph,
  formatAuditRow,
  type AuditSessionFixture,
  type GraphAudit,
} from './audit';

// ── P-063 — layout audit over REAL TAQWIN session data ─────────────────────
//
// The fixture (scripts/extract-audit-sessions.py) holds the full node sets of
// CA051 / CA024 / CA052 extracted from the live store. This suite rebuilds
// each session through the ACTUAL relationship-graph pipeline in every
// placement and gates the two invariants the user audits by:
//
//   1. card overlap          === 0   ("as always computed")
//   2. boundary collisions   === 0   (containment / intrusion / sibling boxes)
//
// plus the exact node quantity (full nodes, one card per extracted row) and
// prints the pixel / spacing table for the optimization pass.

const fixture = fixtureJson as unknown as {
  sessions: AuditSessionFixture[];
  totals: Record<string, number>;
};
const sessions = fixture.sessions;

const count = (
  key: 'checkpoints' | 'events' | 'prompts' | 'improvised' | 'tickets' | 'documents',
): number => sessions.reduce((sum, s) => sum + s[key].length, 0);

/** Cards the graph must contain = base layer + one per extracted data row. */
const expectedNodes = (s: AuditSessionFixture): number =>
  1 + // project
  1 + // session
  (s.documents.length ? 1 : 0) + // doclist
  s.checkpoints.length +
  s.events.length +
  s.prompts.length +
  s.improvised.length +
  s.tickets.length;

describe('P-063 — real-session layout audit (CA051 / CA024 / CA052)', () => {
  const audits = new Map<string, GraphAudit>();
  const key = (label: string, placement: string) => `${label}/${placement}`;

  beforeAll(() => {
    for (const s of sessions) {
      for (const placement of AUDIT_PLACEMENTS) {
        audits.set(
          key(s.session_id, placement),
          auditGraph(buildFullGraph([s], placement, s.session_id)),
        );
      }
    }
    // the "create full graph" case: all three sessions wired together
    audits.set(
      key('combined', 'lane-right'),
      auditGraph(buildFullGraph(sessions, 'lane-right', 'combined')),
    );
  });

  it('extracted the full node quantities (regeneration guard)', () => {
    expect(sessions.map(s => s.session_id)).toEqual(['CA051', 'CA024', 'CA052']);
    expect(count('checkpoints')).toBe(56);
    expect(count('events')).toBe(107);
    expect(count('prompts')).toBe(115);
    expect(count('improvised')).toBe(110);
    expect(count('tickets')).toBe(225);
    expect(count('documents')).toBe(31);
  });

  for (const s of sessions) {
    for (const placement of AUDIT_PLACEMENTS) {
      it(`${s.session_id} × ${placement} — overlap=0, boundary collisions=0`, () => {
        const a = audits.get(key(s.session_id, placement))!;
        expect(a.overlaps).toBe(0);
        expect(a.boundaryCollisions).toBe(0);
        // every extracted row rendered as exactly one card — no drops
        expect(a.nodes).toBe(expectedNodes(s));
        expect(a.edges).toBeGreaterThan(0);
        expect(a.minGap).toBeGreaterThanOrEqual(0);
      });
    }
  }

  it('combined full graph (all 3 sessions) — overlap=0, boundary collisions=0', () => {
    const a = audits.get(key('combined', 'lane-right'))!;
    expect(a.overlaps).toBe(0);
    expect(a.boundaryCollisions).toBe(0);
    const distinctProjects = new Set(sessions.map(s => s.project_id)).size;
    expect(a.nodes).toBe(
      count('checkpoints') +
        count('events') +
        count('prompts') +
        count('improvised') +
        count('tickets') +
        distinctProjects +
        sessions.length +
        sessions.filter(s => s.documents.length > 0).length,
    );
    expect(a.minGap).toBeGreaterThanOrEqual(0);
  });

  it('prints the pixel / spacing audit table', () => {
    const header =
      'session        placement    N     E  OVL  BND     gap  bbox           fill   tight  crowd   ms';
    const rows = [...audits.values()].map(formatAuditRow);
    // console.log is stubbed by tests/setup.ts — write the table straight to
    // stdout so `vitest run` shows the audit numbers on every gate run.
    process.stdout.write(`\n${header}\n${rows.join('\n')}\n\n`);
    const combined = audits.get(key('combined', 'lane-right'))!;
    if (combined.boundaryDetails.length) {
      process.stdout.write(
        `boundary collision details (combined, first ${combined.boundaryDetails.length}):\n` +
          combined.boundaryDetails.map(d => `  - ${d}`).join('\n') +
          '\n\n',
      );
    }
    for (const a of audits.values()) {
      if (a.boundaryCollisions > 0 && a.boundaryDetails.length) {
        process.stdout.write(
          `${a.label} × ${a.placement}: ${a.boundaryCollisions} BND\n` +
            a.boundaryDetails.map(d => `  - ${d}`).join('\n') +
            '\n',
        );
      }
    }
    process.stdout.write('\n');
    expect(rows.length).toBe(sessions.length * AUDIT_PLACEMENTS.length + 1);
  });
});
