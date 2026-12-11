/**
 * Check C — GitHub verification (public REST API).
 * Optional GITHUB_TOKEN raises the rate limit; without it the unauthenticated
 * limit (60 requests/hour per IP) applies. About 5 requests per repository.
 *
 * GitHub activity alone does not prove a production application works.
 */
import type { CheckResult, Claim, DiscoveredSources, Evidence, Observation } from "./types";

const API = "https://api.github.com";
const DAY = 86_400_000;
const ACTIVE_DAYS = 90;
const WINDOW_DAYS = 180;

class RateLimited extends Error {}
class NotFound extends Error {}

type Repo = {
  full_name: string;
  html_url: string;
  fork: boolean;
  archived: boolean;
  size: number;
  pushed_at: string | null;
  created_at: string;
  stargazers_count: number;
  language: string | null;
  default_branch: string;
  description: string | null;
  parent?: { full_name: string };
};

async function gh<T>(path: string): Promise<{ data: T; status: number }> {
  const headers: Record<string, string> = {
    accept: "application/vnd.github+json",
    "x-github-api-version": "2022-11-28",
    "user-agent": "SKEPTIC-ProofOfUtility",
  };
  const token = process.env.GITHUB_TOKEN?.trim();
  if (token) headers.authorization = `Bearer ${token}`;
  const res = await fetch(`${API}${path}`, { headers, signal: AbortSignal.timeout(15_000), cache: "no-store" });
  if (res.status === 404) throw new NotFound(path);
  if ((res.status === 403 || res.status === 429) && (res.headers.get("x-ratelimit-remaining") === "0" || res.status === 429)) {
    const reset = Number(res.headers.get("x-ratelimit-reset") ?? 0) * 1000;
    throw new RateLimited(
      `GitHub API rate limit reached${reset ? `; resets at ${new Date(reset).toISOString()}` : ""}${token ? "" : ". Set GITHUB_TOKEN for a higher limit"}`,
    );
  }
  if (res.status === 204 || res.status === 409) return { data: [] as T, status: res.status }; // empty repo / no contributors
  if (!res.ok) throw new Error(`GitHub API responded with HTTP ${res.status}`);
  return { data: (await res.json()) as T, status: res.status };
}

/** Secondary lists (contributors, releases) may fail on huge repos; rate limits still propagate. */
async function soft<T>(p: Promise<{ data: T[]; status: number }>): Promise<{ data: T[]; status: number }> {
  try {
    return await p;
  } catch (e) {
    if (e instanceof RateLimited) throw e;
    return { data: [], status: 0 };
  }
}

export function parseGithub(url: string): { owner: string; repo: string | null } | null {
  try {
    const u = new URL(url);
    if (!/^(www\.)?github\.com$/i.test(u.hostname)) return null;
    const [owner, repo] = u.pathname.split("/").filter(Boolean);
    if (!owner || !/^[a-z0-9-]{1,39}$/i.test(owner)) return null;
    return { owner, repo: repo ? repo.replace(/\.git$/, "") : null };
  } catch {
    return null;
  }
}

const daysAgo = (iso: string | null | undefined) => (iso ? Math.floor((Date.now() - Date.parse(iso)) / DAY) : null);

/** Program ids an Anchor workspace declares, per cluster (raw file, no API quota). */
async function anchorPrograms(fullName: string, branch: string): Promise<{ id: string; cluster: string }[]> {
  try {
    const res = await fetch(`https://raw.githubusercontent.com/${fullName}/${branch}/Anchor.toml`, {
      signal: AbortSignal.timeout(10_000),
      cache: "no-store",
    });
    if (!res.ok) return [];
    const toml = (await res.text()).slice(0, 50_000);
    const out: { id: string; cluster: string }[] = [];
    for (const sec of toml.matchAll(/\[programs\.(\w+)\]([\s\S]*?)(?=\n\[|$)/g)) {
      for (const m of sec[2].matchAll(/=\s*"([1-9A-HJ-NP-Za-km-z]{32,44})"/g)) {
        if (!out.some((o) => o.id === m[1])) out.push({ id: m[1], cluster: sec[1] });
      }
    }
    // mainnet declarations first
    return out.sort((a, b) => Number(b.cluster === "mainnet") - Number(a.cluster === "mainnet"));
  } catch {
    return [];
  }
}

async function inspectRepo(fullName: string, sources: DiscoveredSources, linkSource: string) {
  const observations: Observation[] = [];
  const claims: Claim[] = [];
  const { data: repo } = await gh<Repo>(`/repos/${fullName}`);
  const since = new Date(Date.now() - WINDOW_DAYS * DAY).toISOString();
  const [commits, contributors, releases] = await Promise.all([
    gh<{ sha: string; html_url: string; commit: { author?: { date: string }; committer?: { date: string } }; author?: { login: string } | null }[]>(
      `/repos/${repo.full_name}/commits?per_page=100&since=${since}`,
    ),
    soft(gh<{ login: string; contributions: number; type: string }[]>(`/repos/${repo.full_name}/contributors?per_page=100`)),
    soft(gh<{ tag_name: string; html_url: string; published_at: string | null; draft: boolean }[]>(`/repos/${repo.full_name}/releases?per_page=5`)),
  ]);

  const ev: Evidence = { label: `Repository ${repo.full_name}`, url: repo.html_url };
  if (repo.full_name.toLowerCase() !== fullName.toLowerCase()) {
    observations.push({
      label: `github.com/${fullName} now redirects to ${repo.full_name}`,
      weight: "neutral",
      detail: "The repository was renamed or transferred to another owner.",
      evidence: [ev],
    });
  }
  const empty = repo.size === 0 || commits.status === 409;
  const humanContributors = contributors.data.filter((c) => c.type !== "Bot");
  const commitList = commits.data;
  const lastCommit = commitList[0]?.commit.committer?.date ?? commitList[0]?.commit.author?.date ?? null;
  const recent = commitList.filter((c) => (daysAgo(c.commit.committer?.date ?? c.commit.author?.date) ?? 999) <= ACTIVE_DAYS);
  const authors = new Set(commitList.map((c) => c.author?.login).filter(Boolean));
  const rel = releases.data.filter((r) => !r.draft);

  const codeClaim: Claim = {
    id: `github:${repo.full_name.toLowerCase()}`,
    claim: `Public source code at github.com/${repo.full_name}`,
    source: linkSource,
    status: "supported",
    basis: "",
  };
  claims.push(codeClaim);

  if (empty) {
    observations.push({ label: `${repo.full_name} is empty`, weight: "neutral", detail: "The repository exists but holds no commits.", evidence: [ev] });
    codeClaim.status = "unverified";
    codeClaim.basis = "Repository exists but is empty.";
  } else if (repo.fork && authors.size === 0) {
    observations.push({
      label: `${repo.full_name} is a fork with no own commits in ${WINDOW_DAYS} days`,
      weight: "neutral",
      detail: `Forked from ${repo.parent?.full_name ?? "another repository"}. A fork alone does not show the project wrote code.`,
      evidence: [ev],
    });
    codeClaim.status = "unverified";
    codeClaim.basis = "Fork without own recent commits.";
  } else {
    observations.push({
      label: `Repository ${repo.full_name} is public`,
      weight: "supports",
      detail:
        `${repo.language ?? "Unknown language"}, ${repo.stargazers_count} stars, created ${repo.created_at.slice(0, 10)}` +
        `${repo.fork ? `, fork of ${repo.parent?.full_name ?? "another repo"}` : ""}${repo.archived ? ", archived" : ""}.`,
      evidence: [ev],
    });
    codeClaim.basis = `Repository public and non-empty${repo.archived ? " (archived)" : ""}.`;
  }

  const activityClaim: Claim = {
    id: `activity:${repo.full_name.toLowerCase()}`,
    claim: `Ongoing development (${repo.full_name})`,
    source: "implied by a linked repository",
    status: "unverified",
    basis: "",
  };
  if (!empty) {
    if (recent.length) {
      observations.push({
        label: `${recent.length}${commitList.length === 100 ? "+" : ""} commits in the last ${ACTIVE_DAYS} days`,
        weight: "supports",
        detail: `Last commit ${lastCommit?.slice(0, 10)} (${daysAgo(lastCommit)} day${daysAgo(lastCommit) === 1 ? "" : "s"} ago) on ${repo.default_branch}, by ${authors.size} distinct GitHub account(s) in the last ${WINDOW_DAYS} days.`,
        evidence: [{ label: "Latest commit", url: commitList[0].html_url }, { label: "Commit history", url: `${repo.html_url}/commits/${repo.default_branch}` }],
      });
      activityClaim.status = "supported";
      activityClaim.basis = `${recent.length} commits in ${ACTIVE_DAYS} days.`;
    } else {
      observations.push({
        label: `No commits in the last ${ACTIVE_DAYS} days`,
        weight: "neutral",
        detail: lastCommit
          ? `Last commit in the ${WINDOW_DAYS}-day window: ${lastCommit.slice(0, 10)}.`
          : `No commits on ${repo.default_branch} in ${WINDOW_DAYS} days; last push ${repo.pushed_at?.slice(0, 10) ?? "unknown"}.`,
        evidence: [{ label: "Commit history", url: `${repo.html_url}/commits/${repo.default_branch}` }],
      });
      activityClaim.basis = "No recent commits observed.";
    }
    claims.push(activityClaim);

    observations.push({
      label: `${humanContributors.length}${contributors.data.length === 100 ? "+" : ""} public contributor(s)`,
      weight: "neutral",
      detail: humanContributors.slice(0, 5).map((c) => `${c.login} (${c.contributions})`).join(", ") || "None listed.",
      evidence: [{ label: "Contributors", url: `${repo.html_url}/graphs/contributors` }],
    });
    observations.push({
      label: rel.length ? `Latest release ${rel[0].tag_name}` : "No published releases",
      weight: "neutral",
      detail: rel.length ? `Published ${rel[0].published_at?.slice(0, 10) ?? "unknown date"}; ${rel.length} release(s) in the latest page.` : "The repository has no GitHub releases (common for web apps).",
      evidence: rel.length ? [{ label: `Release ${rel[0].tag_name}`, url: rel[0].html_url }] : [{ label: "Releases", url: `${repo.html_url}/releases` }],
    });

    for (const { id, cluster } of await anchorPrograms(repo.full_name, repo.default_branch)) {
      if (!sources.programs.some((p) => p.id === id)) sources.programs.push({ id, source: `Anchor.toml in ${repo.full_name} (programs.${cluster})` });
    }
  }
  return { fullName: repo.full_name, observations, claims };
}

export async function checkGithub(sources: DiscoveredSources): Promise<{ check: CheckResult; claims: Claim[] }> {
  const started = Date.now();
  const checkedAt = new Date().toISOString();
  const observations: Observation[] = [];
  const claims: Claim[] = [];
  const limitations = [
    "GitHub activity alone does not prove that a production application works.",
    "SKEPTIC does not verify that the repository is the code running in the deployed product.",
  ];
  if (!process.env.GITHUB_TOKEN) limitations.push("Unauthenticated GitHub API (60 requests/hour); heavy use may hit the limit.");

  // Named repositories first: an account linked as well then adds its other repositories, not the same one again.
  const targets = sources.github
    .map((g) => ({ ...g, parsed: parseGithub(g.url) }))
    .filter((g) => g.parsed)
    .slice(0, 2)
    .sort((a, b) => Number(!a.parsed!.repo) - Number(!b.parsed!.repo));
  const inspected = new Set<string>();
  const inspect = async (fullName: string, source: string) => {
    if (inspected.has(fullName.toLowerCase())) return;
    const r = await inspectRepo(fullName, sources, source);
    // the requested name may redirect to a repository already read
    if (inspected.has(r.fullName.toLowerCase())) return;
    inspected.add(fullName.toLowerCase()).add(r.fullName.toLowerCase());
    observations.push(...r.observations);
    claims.push(...r.claims);
  };

  if (!targets.length) {
    return {
      check: { id: "github", letter: "C", name: "GitHub verification", status: "not_applicable", result: "No GitHub repository or account was supplied or linked.", observations, checkedAt, durationMs: Date.now() - started, evidence: [], limitations },
      claims,
    };
  }

  for (const t of targets) {
    const { owner, repo } = t.parsed!;
    try {
      if (repo) {
        await inspect(`${owner}/${repo}`, t.source);
      } else {
        // Account or organisation: inspect its most recently pushed own repositories.
        await gh(`/users/${owner}`);
        const { data: repos } = await gh<Repo[]>(`/users/${owner}/repos?sort=pushed&per_page=20`);
        const originals = repos.filter((r) => !r.fork && r.size > 0);
        const own = originals.filter((r) => !inspected.has(r.full_name.toLowerCase())).slice(0, 2);
        observations.push({
          label: `GitHub account ${owner} exists`,
          weight: "neutral",
          detail: `${repos.length} public repositories listed${
            own.length ? `; inspecting ${own.map((r) => r.full_name).join(", ")}` : originals.length ? "; the original one is already inspected" : "; none are non-empty originals"
          }.`,
          evidence: [{ label: `github.com/${owner}`, url: `https://github.com/${owner}` }],
        });
        if (!originals.length) {
          claims.push({ id: `github:${owner.toLowerCase()}`, claim: `Public source code at github.com/${owner}`, source: t.source, status: "unverified", basis: "The account has no non-empty original repositories." });
        }
        for (const r of own) await inspect(r.full_name, t.source);
      }
    } catch (e) {
      if (e instanceof NotFound) {
        observations.push({
          label: `github.com/${owner}${repo ? `/${repo}` : ""} not found`,
          weight: "conflicts",
          detail: "GitHub returns 404: the linked repository or account does not exist or is not public.",
          evidence: [{ label: "Linked GitHub URL", url: t.url }],
        });
        claims.push({ id: `github:${owner}/${repo ?? ""}`.toLowerCase(), claim: `Public source code at ${t.url.replace(/^https:\/\//, "")}`, source: t.source, status: "contradicted", basis: "GitHub returns 404 (missing or private)." });
      } else {
        const msg = e instanceof RateLimited ? e.message : `GitHub could not be read: ${(e as Error).message}`;
        observations.push({ label: "GitHub check could not complete", weight: "blocked", detail: msg, evidence: [{ label: "Linked GitHub URL", url: t.url }] });
        claims.push({ id: `github:${owner}/${repo ?? ""}`.toLowerCase(), claim: `Public source code at ${t.url.replace(/^https:\/\//, "")}`, source: t.source, status: "untestable", basis: msg });
      }
    }
  }

  const has = (w: Observation["weight"]) => observations.some((o) => o.weight === w);
  const status: CheckResult["status"] = has("conflicts") ? "contradiction" : has("supports") ? "evidence" : has("blocked") ? "blocked" : "no_evidence";
  const result =
    status === "contradiction"
      ? `Linked GitHub not found: ${observations.filter((o) => o.weight === "conflicts").map((o) => o.label).join("; ")}.`
      : status === "evidence"
        ? observations.filter((o) => o.weight === "supports").map((o) => o.label).join("; ") + "."
        : status === "blocked"
          ? observations.find((o) => o.weight === "blocked")!.detail
          : "The linked GitHub holds no original, non-empty code.";

  return {
    check: { id: "github", letter: "C", name: "GitHub verification", status, result, observations, checkedAt, durationMs: Date.now() - started, evidence: observations.flatMap((o) => o.evidence), limitations },
    claims,
  };
}
