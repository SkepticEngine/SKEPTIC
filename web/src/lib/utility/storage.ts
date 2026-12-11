/**
 * Evidence storage for Proof of Utility reports.
 *
 * `EvidenceStore` is the contract. `PostgresStore` (Supabase) is used whenever
 * DATABASE_URL is set: reports go to `utility_reports` (id, target key, created_at,
 * jsonb body) and Live Test files to `utility_artifacts`. `JsonFileStore` (one JSON
 * file per report plus a small index, in a git-ignored folder) is the fallback for a
 * machine without a database; `npm run db:import-utility` copies it into Postgres.
 *
 * Folder: UTILITY_DATA_DIR, default `<cwd>/.data/utility`. The folder writes its
 * own `.gitignore` (`*`) so stored evidence is never committed.
 * Note: serverless hosts have a read-only or ephemeral filesystem; use the
 * database store there.
 */
import { desc, eq, sql } from "drizzle-orm";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { db, hasDatabase, schema } from "../db";
import type { UtilityReport } from "./types";

export type ReportSummary = { id: string; createdAt: string; targetKey: string; classification: string };

/** A row of the public "recent reports" feed: the latest report of one target. */
export type RecentReport = ReportSummary & { label: string };

/** What a report is about, for lists: "$SYM · Name", else the URL / repo / mint / program checked. */
export function reportLabel(r: Pick<UtilityReport, "input" | "sources">): string {
  const t = r.sources?.token;
  if (t?.symbol) return `$${t.symbol}${t.name ? ` · ${t.name}` : ""}`;
  const i = r.input;
  return i.url ?? i.github ?? i.mint ?? i.programId ?? "Unknown target";
}

/** Development runs against this machine (local test pages) stay out of the public list. */
const LOCAL_TARGET = /^url:https?:\/\/(localhost|127\.|0\.0\.0\.0|10\.|192\.168\.|\[::1\])/i;

/** Keep the newest report of each target, skipping local ones. `rows` must be newest first. */
function latestPerTarget(rows: RecentReport[], limit: number): RecentReport[] {
  const seen = new Set<string>();
  const out: RecentReport[] = [];
  for (const r of rows) {
    if (seen.has(r.targetKey) || LOCAL_TARGET.test(r.targetKey)) continue;
    seen.add(r.targetKey);
    out.push(r);
    if (out.length >= limit) break;
  }
  return out;
}

export interface EvidenceStore {
  save(report: UtilityReport): Promise<void>;
  get(id: string): Promise<UtilityReport | null>;
  /** Most recent first. */
  listByTarget(targetKey: string, limit?: number): Promise<ReportSummary[]>;
  /** The latest report of each target, most recent first (the public feed on /app/verify). */
  listRecent(limit?: number): Promise<RecentReport[]>;
  /** Binary/text evidence (Live Test screenshots and logs). Returns the stored key, `artifacts/<name>`. */
  saveArtifact(name: string, data: Buffer | string): Promise<string>;
  /** Read an artifact by its file name (not the key). */
  getArtifact(name: string): Promise<Buffer | null>;
}

/** Stable key for "what was checked": the mint if given, else the first supplied URL / repo / program. */
export function targetKey(r: Pick<UtilityReport, "input">): string {
  const i = r.input;
  if (i.mint) return `mint:${i.mint}`;
  if (i.url) return `url:${i.url.toLowerCase().replace(/\/$/, "")}`;
  if (i.github) return `github:${i.github.toLowerCase().replace(/\/$/, "")}`;
  return `program:${i.programId ?? "unknown"}`;
}

const ID = /^[a-z0-9-]{8,64}$/;
const ARTIFACT = /^[a-z0-9-]{8,80}\.(png|txt|json)$/;

export class JsonFileStore implements EvidenceStore {
  constructor(private readonly dir = process.env.UTILITY_DATA_DIR || path.join(process.cwd(), ".data", "utility")) {}

  private async ensure() {
    await mkdir(path.join(this.dir, "reports"), { recursive: true });
    await writeFile(path.join(this.dir, ".gitignore"), "*\n", { flag: "wx" }).catch(() => {});
  }

  private async writeAtomic(file: string, data: string) {
    const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
    await writeFile(tmp, data, "utf8");
    await rename(tmp, file);
  }

  private async readIndex(): Promise<ReportSummary[]> {
    try {
      return JSON.parse(await readFile(path.join(this.dir, "index.json"), "utf8")) as ReportSummary[];
    } catch {
      return [];
    }
  }

  async save(report: UtilityReport): Promise<void> {
    if (!ID.test(report.id)) throw new Error("Invalid report id");
    await this.ensure();
    await this.writeAtomic(path.join(this.dir, "reports", `${report.id}.json`), JSON.stringify(report, null, 2));
    const index = await this.readIndex();
    index.push({ id: report.id, createdAt: report.createdAt, targetKey: targetKey(report), classification: report.classification.label });
    await this.writeAtomic(path.join(this.dir, "index.json"), JSON.stringify(index.slice(-5000)));
  }

  async saveArtifact(name: string, data: Buffer | string): Promise<string> {
    if (!ARTIFACT.test(name)) throw new Error("Invalid artifact name");
    await this.ensure();
    await mkdir(path.join(this.dir, "artifacts"), { recursive: true });
    await writeFile(path.join(this.dir, "artifacts", name), data);
    return `artifacts/${name}`;
  }

  async getArtifact(name: string): Promise<Buffer | null> {
    if (!ARTIFACT.test(name)) return null;
    try {
      return await readFile(path.join(this.dir, "artifacts", name));
    } catch {
      return null;
    }
  }

  async get(id: string): Promise<UtilityReport | null> {
    if (!ID.test(id)) return null;
    try {
      return JSON.parse(await readFile(path.join(this.dir, "reports", `${id}.json`), "utf8")) as UtilityReport;
    } catch {
      return null;
    }
  }

  async listByTarget(key: string, limit = 20): Promise<ReportSummary[]> {
    const index = await this.readIndex();
    return index
      .filter((r) => r.targetKey === key)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, limit);
  }

  async listRecent(limit = 12): Promise<RecentReport[]> {
    const index = (await this.readIndex()).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const rows: RecentReport[] = [];
    for (const r of index.slice(0, limit * 8)) {
      const report = await this.get(r.id);
      if (report) rows.push({ ...r, label: reportLabel(report) });
    }
    return latestPerTarget(rows, limit);
  }
}

export class PostgresStore implements EvidenceStore {
  async save(report: UtilityReport): Promise<void> {
    if (!ID.test(report.id)) throw new Error("Invalid report id");
    const row = {
      id: report.id,
      targetKey: targetKey(report),
      classification: report.classification.label,
      createdAt: new Date(report.createdAt),
      report,
    };
    await db().insert(schema.utilityReports).values(row).onConflictDoUpdate({ target: schema.utilityReports.id, set: row });
  }

  async get(id: string): Promise<UtilityReport | null> {
    if (!ID.test(id)) return null;
    const [row] = await db()
      .select({ report: schema.utilityReports.report })
      .from(schema.utilityReports)
      .where(eq(schema.utilityReports.id, id))
      .limit(1);
    return (row?.report as UtilityReport | undefined) ?? null;
  }

  async listByTarget(key: string, limit = 20): Promise<ReportSummary[]> {
    const t = schema.utilityReports;
    const rows = await db()
      .select({ id: t.id, createdAt: t.createdAt, targetKey: t.targetKey, classification: t.classification })
      .from(t)
      .where(eq(t.targetKey, key))
      .orderBy(desc(t.createdAt))
      .limit(limit);
    return rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() }));
  }

  async listRecent(limit = 12): Promise<RecentReport[]> {
    const t = schema.utilityReports;
    // only what a list needs, not the whole report body
    const rows = await db()
      .select({
        id: t.id,
        createdAt: t.createdAt,
        targetKey: t.targetKey,
        classification: t.classification,
        input: sql<UtilityReport["input"] | null>`${t.report}->'input'`,
        token: sql<UtilityReport["sources"]["token"]>`${t.report}->'sources'->'token'`,
      })
      .from(t)
      .orderBy(desc(t.createdAt))
      .limit(limit * 8);
    return latestPerTarget(
      rows.map(({ input, token, ...r }) => ({
        ...r,
        createdAt: r.createdAt.toISOString(),
        label: reportLabel({ input: input ?? {}, sources: { token } as UtilityReport["sources"] }),
      })),
      limit,
    );
  }

  async saveArtifact(name: string, data: Buffer | string): Promise<string> {
    if (!ARTIFACT.test(name)) throw new Error("Invalid artifact name");
    const buf = typeof data === "string" ? Buffer.from(data, "utf8") : data;
    const row = { name, bytes: buf.length, data: buf };
    await db().insert(schema.utilityArtifacts).values(row).onConflictDoUpdate({ target: schema.utilityArtifacts.name, set: row });
    return `artifacts/${name}`;
  }

  async getArtifact(name: string): Promise<Buffer | null> {
    if (!ARTIFACT.test(name)) return null;
    const [row] = await db()
      .select({ data: schema.utilityArtifacts.data })
      .from(schema.utilityArtifacts)
      .where(eq(schema.utilityArtifacts.name, name))
      .limit(1);
    return row ? Buffer.from(row.data) : null;
  }
}

let store: EvidenceStore | null = null;
export function evidenceStore(): EvidenceStore {
  return (store ??= hasDatabase() ? new PostgresStore() : new JsonFileStore());
}
