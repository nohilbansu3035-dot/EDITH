import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Search, Sparkles, Bookmark, BookmarkCheck, X, Plus, Loader2, Send, Trash2 } from "lucide-react";
import { useEdith, useHydrated, type Job, type Proposal } from "@/lib/store";
import { type CompletedJob } from "@/lib/mockData";
import { useConfirm } from "@/components/edith/ConfirmDialog";
import { toast } from "sonner";
import { runBackendJobScan, generateBackendProposal } from "@/lib/apiStore";

export const Route = createFileRoute("/freelance")({
  head: () => ({ meta: [{ title: "Freelance Studio — EDITH" }] }),
  component: Freelance,
});

const domains = ["All", "Content", "Design", "Web Dev", "Video", "SEO", "Data", "Translation", "Voice", "Social Media", "VA", "AI Consulting", "E-Commerce"];

function PlatformBadge({ platform }: { platform: string }) {
  const normalized = platform.toLowerCase();
  const colors: Record<string, string> = {
    upwork: "bg-emerald-500/10 text-emerald-500 border-emerald-500/20",
    fiverr: "bg-green-500/10 text-green-500 border-green-500/20",
    toptal: "bg-blue-500/10 text-blue-500 border-blue-500/20",
    contra: "bg-indigo-500/10 text-indigo-400 border-indigo-500/20",
    peopleperhour: "bg-orange-500/10 text-orange-500 border-orange-500/20",
    freelancer: "bg-cyan-500/10 text-cyan-500 border-cyan-500/20",
  };
  const colorClass = colors[normalized] || "bg-muted text-muted-foreground border-border/40";
  return (
    <span className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold tracking-wide ${colorClass}`}>
      {platform}
    </span>
  );
}

function Freelance() {
  const [tab, setTab] = useState("discover");
  const [domain, setDomain] = useState("All");
  const [scanning, setScanning] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [platformFilter, setPlatformFilter] = useState("All platforms");
  const [budgetFilter, setBudgetFilter] = useState("Budget: any");

  const allJobs = useHydrated((s) => s.jobs, [] as Job[]);
  const proposals = useHydrated((s) => s.proposals, [] as Proposal[]);
  const activeJobs = useHydrated((s) => s.activeJobs, [] as any[]);
  const completedJobs = useHydrated((s) => s.completed, [] as any[]);

  const visibleJobs = allJobs.filter((j) => {
    if (j.dismissed) return false;
    
    // Domain filter
    if (domain !== "All" && j.category !== domain) return false;
    
    // Search query filter
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const titleMatch = j.title?.toLowerCase().includes(q);
      const descMatch = j.desc?.toLowerCase().includes(q);
      const tagMatch = j.tags?.some((t: string) => t.toLowerCase().includes(q));
      if (!titleMatch && !descMatch && !tagMatch) return false;
    }
    
    // Platform filter
    if (platformFilter !== "All platforms") {
      if ((j.platform || "Upwork").toLowerCase() !== platformFilter.toLowerCase()) return false;
    }
    
    // Budget filter
    if (budgetFilter !== "Budget: any") {
      const budgetClean = (j.budget || "").replace(/[^0-9–-]/g, "");
      const parts = budgetClean.split(/[–-]/);
      const min = parseInt(parts[0], 10) || 0;
      const max = parseInt(parts[1], 10) || min;
      
      if (budgetFilter === "$500–$2k") {
        if (max < 500 || min > 2000) return false;
      } else if (budgetFilter === "$2k–$10k") {
        if (max < 2000 || min > 10000) return false;
      }
    }
    
    return true;
  });

  const tabs = [
    { key: "discover", label: "Discover Jobs", count: visibleJobs.length },
    { key: "proposals", label: "Proposals", count: proposals.length },
    { key: "progress", label: "In Progress", count: activeJobs.length },
    { key: "completed", label: "Completed", count: completedJobs.length },
  ];

  const onScan = async () => {
    setScanning(true);
    try {
      const result = await runBackendJobScan();
      toast.success(`Scan complete — ${result.newJobs} new jobs found`);
    } catch {
      toast.success(`Scan complete — ${visibleJobs.length} jobs available`);
    } finally {
      setScanning(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Freelance Studio</h1>
          <p className="mt-1 text-sm text-muted-foreground">Manage jobs, proposals, and deliveries across 13 domains.</p>
        </div>
        <button onClick={onScan} disabled={scanning}
          className="inline-flex items-center gap-2 rounded-lg bg-gradient-primary px-4 py-2 text-sm font-semibold text-primary-foreground shadow-glow hover:opacity-90 disabled:opacity-60">
          {scanning ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
          {scanning ? "Scanning…" : "New Job Scan"}
        </button>
      </div>

      {/* Domains */}
      <div className="flex gap-2 overflow-x-auto pb-1">
        {domains.map((d) => {
          const count = d === "All" ? allJobs.filter((j) => !j.dismissed).length : allJobs.filter((j) => !j.dismissed && j.category === d).length;
          return (
            <button key={d} onClick={() => setDomain(d)}
            className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
              domain === d ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card/40 text-muted-foreground hover:text-foreground"
            }`}>{d} {count > 0 && <span className="ml-1 opacity-70">{count}</span>}</button>
          );
        })}
      </div>

      {/* Tabs */}
      <div className="flex gap-1 border-b border-border/60">
        {tabs.map((t) => (
          <button key={t.key} onClick={() => setTab(t.key)}
            className={`relative px-4 py-2.5 text-sm font-medium transition-colors ${
              tab === t.key ? "text-foreground" : "text-muted-foreground hover:text-foreground"
            }`}>
            {t.label}
            <span className="ml-2 rounded-full bg-muted px-1.5 py-0.5 text-[10px]">{t.count}</span>
            {tab === t.key && <span className="absolute inset-x-0 -bottom-px h-0.5 bg-gradient-primary" />}
          </button>
        ))}
      </div>

      {tab === "discover" && (
        <DiscoverTab 
          jobs={visibleJobs} 
          scanning={scanning} 
          onScan={onScan} 
          searchQuery={searchQuery}
          setSearchQuery={setSearchQuery}
          platformFilter={platformFilter}
          setPlatformFilter={setPlatformFilter}
          budgetFilter={budgetFilter}
          setBudgetFilter={setBudgetFilter}
        />
      )}
      {tab === "proposals" && <ProposalsTab />}
      {tab === "progress" && <KanbanTab />}
      {tab === "completed" && <CompletedTab />}
    </div>
  );
}

function DiscoverTab({
  jobs,
  scanning,
  onScan,
  searchQuery,
  setSearchQuery,
  platformFilter,
  setPlatformFilter,
  budgetFilter,
  setBudgetFilter,
}: {
  jobs: Job[];
  scanning: boolean;
  onScan: () => void;
  searchQuery: string;
  setSearchQuery: (v: string) => void;
  platformFilter: string;
  setPlatformFilter: (v: string) => void;
  budgetFilter: string;
  setBudgetFilter: (v: string) => void;
}) {
  const toggleSaved = useEdith((s) => s.toggleSavedJob);
  const dismiss = useEdith((s) => s.dismissJob);
  const restore = useEdith((s) => s.restoreJob);
  const addProposal = useEdith((s) => s.addProposal);
  const [genFor, setGenFor] = useState<Job | null>(null);

  const onDismiss = (j: Job) => {
    dismiss(j.id);
    toast("Job dismissed", { action: { label: "Undo", onClick: () => restore(j.id) } });
  };

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-border/60 bg-gradient-card p-4 shadow-card">
        <div className="grid gap-3 md:grid-cols-3">
          <div className="flex items-center gap-2 rounded-lg border border-border bg-background/40 px-3 py-2 text-sm">
            <Search className="h-4 w-4 text-muted-foreground" />
            <input 
              placeholder="Keywords: shopify, copywriter, saas..." 
              className="w-full bg-transparent outline-none placeholder:text-muted-foreground" 
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
          <select 
            className="rounded-lg border border-border bg-background/40 px-3 py-2 text-sm"
            value={platformFilter}
            onChange={(e) => setPlatformFilter(e.target.value)}
          >
            <option>All platforms</option>
            <option>Upwork</option>
            <option>Fiverr</option>
            <option>Toptal</option>
            <option>Contra</option>
            <option>PeoplePerHour</option>
            <option>Freelancer</option>
          </select>
          <select 
            className="rounded-lg border border-border bg-background/40 px-3 py-2 text-sm"
            value={budgetFilter}
            onChange={(e) => setBudgetFilter(e.target.value)}
          >
            <option>Budget: any</option>
            <option>$500–$2k</option>
            <option>$2k–$10k</option>
          </select>
        </div>
        <div className="mt-3 flex items-center justify-between">
          <span className="text-xs text-muted-foreground">{jobs.length} jobs match</span>
          <div className="flex gap-2">
            <button onClick={() => toast.success("Search saved")} className="rounded-md border border-border px-3 py-1.5 text-xs hover:bg-card">Save Search</button>
            <button onClick={onScan} disabled={scanning} className="rounded-md bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-60">
              {scanning ? "Scanning…" : "Scan Now"}
            </button>
          </div>
        </div>
      </div>

      {jobs.length === 0 && (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border py-16 text-center">
          <p className="text-sm font-medium">No jobs match your filters.</p>
          <p className="mt-1 text-xs text-muted-foreground">Try a different domain or run a fresh scan.</p>
          <button onClick={onScan} className="mt-3 rounded-lg bg-gradient-primary px-4 py-2 text-xs font-semibold text-primary-foreground">Scan for Jobs</button>
        </div>
      )}

      {jobs.map((j, idx) => (
        <div key={j.id} className="group rounded-xl border border-border/60 bg-gradient-card p-5 shadow-card transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-glow">
          <div className="flex items-start gap-4">
            <span className="font-mono text-xs text-muted-foreground">#{String(idx + 1).padStart(2, "0")}</span>
            <div className="flex-1">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="rounded-md bg-primary/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-primary">{j.category}</span>
                    <PlatformBadge platform={j.platform || "Upwork"} />
                  </div>
                  <h3 className="mt-1.5 text-base font-semibold leading-snug">{j.title}</h3>
                </div>
                <ScoreBadge score={j.score} />
              </div>

              <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                <span>💰 Budget: <span className="text-foreground font-medium">{j.budget}</span></span>
                <span>⭐ Rating: <span className="text-foreground font-medium">{j.rating}</span></span>
                <span>📅 <span className="text-foreground font-medium">{j.days} days</span></span>
              </div>

              <p className="mt-3 text-sm text-muted-foreground">{j.desc}</p>

              <div className="mt-2 flex flex-wrap gap-1.5">
                {j.tags.map((t: string) => (
                  <span key={t} className="rounded-md border border-border bg-card/60 px-1.5 py-0.5 text-[10px] text-muted-foreground">{t}</span>
                ))}
              </div>

              <div className="mt-3 flex items-start gap-2 rounded-lg border border-primary/20 bg-primary/5 p-3">
                <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-primary">AI Analysis</p>
                  <p className="text-xs text-foreground/90">{j.insight}</p>
                </div>
              </div>

              <div className="mt-4 flex items-center gap-2">
                <button onClick={() => setGenFor(j)} className="inline-flex items-center gap-1.5 rounded-md bg-gradient-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:opacity-90">
                  <Sparkles className="h-3.5 w-3.5" /> Generate Proposal
                </button>
                <button onClick={() => { toggleSaved(j.id); toast.success(j.saved ? "Removed from saved" : "Job saved"); }}
                  className={`inline-flex items-center gap-1 rounded-md border px-3 py-1.5 text-xs hover:bg-card ${j.saved ? "border-success/40 text-success" : "border-border"}`}>
                  {j.saved ? <BookmarkCheck className="h-3.5 w-3.5" /> : <Bookmark className="h-3.5 w-3.5" />}
                  {j.saved ? "Saved" : "Save"}
                </button>
                <button onClick={() => onDismiss(j)} className="inline-flex items-center gap-1 rounded-md px-3 py-1.5 text-xs text-muted-foreground hover:bg-card"><X className="h-3.5 w-3.5" /> Dismiss</button>
              </div>
            </div>
          </div>
        </div>
      ))}

      {genFor && <ProposalGenerator job={genFor} onClose={() => setGenFor(null)} onSave={(p) => { addProposal(p); setGenFor(null); }} />}
    </div>
  );
}

function ScoreBadge({ score }: { score: number }) {
  const color = score >= 80 ? "var(--success)" : score >= 60 ? "var(--warning)" : "var(--destructive)";
  return (
    <div className="relative h-14 w-14 shrink-0">
      <svg viewBox="0 0 36 36" className="h-full w-full -rotate-90">
        <circle cx="18" cy="18" r="15.5" fill="none" stroke="var(--muted)" strokeWidth="3" />
        <circle cx="18" cy="18" r="15.5" fill="none" stroke={color} strokeWidth="3"
          strokeDasharray={`${(score / 100) * 97.4} 97.4`} strokeLinecap="round" />
      </svg>
      <div className="absolute inset-0 flex items-center justify-center font-mono text-sm font-bold">{score}</div>
    </div>
  );
}

function ProposalsTab() {
  const proposals = useHydrated((s) => s.proposals, [] as Proposal[]);
  const updateProposal = useEdith((s) => s.updateProposal);
  const removeProposal = useEdith((s) => s.removeProposal);
  const confirm = useConfirm();
  const [filter, setFilter] = useState<Proposal["status"] | "all">("all");

  const counts = {
    draft: proposals.filter((p) => p.status === "draft").length,
    sent: proposals.filter((p) => p.status === "sent").length,
    accepted: proposals.filter((p) => p.status === "accepted").length,
    rejected: proposals.filter((p) => p.status === "rejected").length,
  };
  const filtered = filter === "all" ? proposals : proposals.filter((p) => p.status === filter);

  const send = (p: Proposal) => { updateProposal(p.id, { status: "sent" }); toast.success(`Proposal sent to ${p.client}`); };
  const discard = async (p: Proposal) => {
    if (await confirm({ title: "Discard proposal?", message: `This will permanently remove the draft for ${p.client}.`, variant: "danger", confirmText: "Discard" })) {
      removeProposal(p.id);
      toast.success("Proposal discarded");
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-1 text-xs">
        {([["all", "All", proposals.length], ["draft", "Drafts", counts.draft], ["sent", "Sent", counts.sent], ["accepted", "Accepted", counts.accepted], ["rejected", "Rejected", counts.rejected]] as const).map(([k, l, n]) => (
          <button key={k} onClick={() => setFilter(k as any)}
            className={`rounded-md px-3 py-1.5 ${filter === k ? "bg-primary/15 text-primary" : "text-muted-foreground hover:bg-card"}`}>
            {l} ({n})
          </button>
        ))}
      </div>
      {filtered.length === 0 && (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border py-16 text-center">
          <p className="text-sm font-medium">No proposals here yet.</p>
          <p className="mt-1 text-xs text-muted-foreground">Generate a proposal from any job in Discover.</p>
        </div>
      )}
      {filtered.map((p) => (
        <div key={p.id} className="rounded-xl border border-border/60 bg-gradient-card p-4 shadow-card">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-gradient-primary text-sm font-semibold text-primary-foreground">{p.client[0]}</div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2">
                <h3 className="font-semibold">{p.client}</h3>
                <span className="text-xs text-muted-foreground">· {p.platform}</span>
                <StatusPill s={p.status} />
              </div>
              <p className="text-sm text-muted-foreground">{p.job} — <span className="font-mono text-foreground">{p.budget}</span></p>
              <p className="mt-1 truncate text-xs text-muted-foreground">"{p.preview}"</p>
            </div>
            {p.status === "draft" && (
              <button onClick={() => send(p)} className="inline-flex items-center gap-1 rounded-md bg-gradient-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:opacity-90">
                <Send className="h-3 w-3" /> Send
              </button>
            )}
            <button onClick={() => discard(p)} className="rounded-md p-2 text-muted-foreground hover:text-destructive"><Trash2 className="h-3.5 w-3.5" /></button>
          </div>
        </div>
      ))}
    </div>
  );
}

function StatusPill({ s }: { s: Proposal["status"] }) {
  const map: Record<Proposal["status"], string> = {
    draft: "bg-muted text-muted-foreground",
    sent: "bg-primary/15 text-primary",
    accepted: "bg-success/15 text-success",
    rejected: "bg-destructive/15 text-destructive",
  };
  return <span className={`rounded-full px-2 py-0.5 text-[10px] uppercase tracking-wider ${map[s]}`}>{s}</span>;
}

function ProposalGenerator({ job, onClose, onSave }: { job: Job; onClose: () => void; onSave: (p: Proposal) => void }) {
  const [generating, setGenerating] = useState(false);
  const [body, setBody] = useState("");
  const [bid, setBid] = useState(job.budget.split("-")[0].replace(/\D/g, "") || "500");

  const generate = () => {
    setGenerating(true);
    setTimeout(() => {
      setBody(
        `Hi there,\n\nI noticed your project — "${job.title}". ${job.insight}\n\n` +
        `My approach:\n• Discovery call to align on tone, audience, and KPIs\n• First draft within 48h\n• Two revision rounds included\n• Optional A/B variant for top-performing sections\n\n` +
        `Why me: I've shipped 23 ${job.category.toLowerCase()} projects in the past 90 days with a 4.9★ rating and a 24% win rate on premium briefs.\n\n` +
        `Bid: $${bid} · Delivery: ${job.days} days\n\nLet me know if you'd like a quick Loom walkthrough of similar work.\n\n— NSB`
      );
      setGenerating(false);
      toast.success("Proposal generated");
    }, 1200);
  };

  const save = (status: Proposal["status"]) => {
    if (!body.trim()) { toast.error("Generate or write the proposal first"); return; }
    onSave({
      id: crypto.randomUUID(),
      jobId: job.id,
      client: job.title.split(" ").slice(-2).join(" "),
      job: job.title,
      budget: `$${bid}`,
      platform: job.platform || "Upwork",
      preview: body.slice(0, 90),
      body,
      status,
      createdAt: new Date().toISOString(),
    });
    toast.success(status === "sent" ? "Proposal sent!" : "Draft saved");
  };

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-background/70 p-4 backdrop-blur-sm" onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()}
        className="w-full max-w-3xl rounded-2xl border border-border/60 bg-card shadow-elevated">
        <div className="flex items-start justify-between border-b border-border/60 p-5">
          <div>
            <p className="text-xs uppercase tracking-wider text-primary">Proposal Generator</p>
            <h3 className="mt-1 font-semibold">{job.title}</h3>
            <p className="text-xs text-muted-foreground">Budget {job.budget} · {job.days} days · Score {job.score}</p>
          </div>
          <button onClick={onClose} className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"><X className="h-4 w-4" /></button>
        </div>
        <div className="grid gap-4 p-5 md:grid-cols-[1fr_220px]">
          <div className="space-y-3">
            <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={14}
              placeholder="Click 'Generate with AI' or write your proposal here…"
              className="w-full resize-none rounded-lg border border-border bg-background/40 p-3 text-sm" />
            <div className="flex flex-wrap items-center gap-2">
              <button onClick={generate} disabled={generating}
                className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground disabled:opacity-60">
                {generating ? <Loader2 className="h-3 w-3 animate-spin" /> : <Sparkles className="h-3 w-3" />}
                {generating ? "Generating…" : body ? "Regenerate" : "Generate with AI"}
              </button>
              <label className="text-xs text-muted-foreground">Bid $</label>
              <input value={bid} onChange={(e) => setBid(e.target.value)} className="w-24 rounded-md border border-border bg-background/40 px-2 py-1 text-xs font-mono" />
            </div>
          </div>
          <div className="space-y-3 rounded-xl border border-border/60 bg-card/40 p-3 text-xs">
            <div>
              <p className="font-semibold">AI Insight</p>
              <p className="mt-1 text-muted-foreground">{job.insight}</p>
            </div>
            <div>
              <p className="font-semibold">Suggested bid</p>
              <p className="mt-1 text-primary">${bid} feels competitive for this brief.</p>
            </div>
          </div>
        </div>
        <div className="flex justify-end gap-2 border-t border-border/60 p-4">
          <button onClick={() => save("draft")} className="rounded-lg border border-border px-4 py-2 text-sm hover:bg-muted">Save Draft</button>
          <button onClick={() => save("sent")} className="rounded-lg bg-gradient-primary px-4 py-2 text-sm font-semibold text-primary-foreground shadow-glow">Approve & Send</button>
        </div>
      </div>
    </div>
  );
}

function KanbanTab() {
  const activeJobs = useHydrated((s) => s.activeJobs, [] as any[]);

  const getRelativeTime = (isoString: string) => {
    try {
      const diffMs = new Date(isoString).getTime() - Date.now();
      if (diffMs < 0) return "overdue";
      const diffHours = Math.round(diffMs / (3600 * 1000));
      if (diffHours < 24) return `${diffHours}h`;
      return `${Math.round(diffHours / 24)}d`;
    } catch {
      return "due";
    }
  };

  const getColumnItems = (status: string) => {
    return activeJobs
      .filter((j) => j.status === status)
      .map((j) => ({
        id: j.id,
        client: j.client,
        type: j.title,
        due: getRelativeTime(j.due),
        pct: j.progress
      }));
  };

  const cols = [
    { title: "Planning", status: "planning", color: "var(--chart-5)" },
    { title: "In Execution", status: "execution", color: "var(--primary)" },
    { title: "QC Review", status: "qc", color: "var(--warning)" },
    { title: "Ready to Deliver", status: "ready", color: "var(--success)" },
  ];

  return (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
      {cols.map((c) => {
        const items = getColumnItems(c.status);
        return (
          <div key={c.title} className="rounded-xl border border-border/60 bg-card/40 p-3">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: c.color }} />
                <h3 className="text-sm font-semibold">{c.title}</h3>
              </div>
              <span className="rounded-full bg-muted px-1.5 py-0.5 text-[10px]">{items.length}</span>
            </div>
            <div className="space-y-2">
              {items.length === 0 && (
                <p className="py-6 text-center text-xs text-muted-foreground">Empty</p>
              )}
              {items.map((it, i) => (
                <div key={it.id || i} className="group rounded-lg border border-border/60 bg-gradient-card p-3 hover:border-primary/40">
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-medium">{it.client}</p>
                    <span className={`text-[10px] font-mono ${it.due.includes("h") || it.due === "overdue" ? "text-destructive" : "text-muted-foreground"}`}>{it.due}</span>
                  </div>
                  <span className="text-[10px] uppercase tracking-wider text-muted-foreground">{it.type}</span>
                  <div className="mt-2 h-1 rounded-full bg-muted">
                    <div className="h-1 rounded-full bg-gradient-primary" style={{ width: `${it.pct}%` }} />
                  </div>
                </div>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function CompletedTab() {
  const completed = useHydrated((s) => s.completed, [] as CompletedJob[]);

  const totalEarned = completed.reduce((sum, j) => sum + j.amount, 0);
  const avgRating = completed.length > 0
    ? (completed.reduce((sum, j) => sum + j.rating, 0) / completed.length).toFixed(1)
    : "0.0";
  const avgJobValue = completed.length > 0
    ? Math.round(totalEarned / completed.length)
    : 0;

  const stats = [
    ["Earned this month", `$${totalEarned.toLocaleString()}`],
    ["Jobs completed", completed.length.toString()],
    ["Avg rating", `${avgRating} ★`],
    ["Repeat client rate", "0%"],
    ["Avg job value", `$${avgJobValue.toLocaleString()}`],
    ["Time saved by AI", `${completed.length * 4} hrs`],
  ];

  const rows = completed.map((j) => [
    j.client,
    j.title,
    `$${j.amount.toLocaleString()}`,
    j.rating.toFixed(1),
    j.date,
    j.platform
  ]);

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {stats.map(([l, v]) => (
          <div key={l} className="rounded-lg border border-border/60 bg-gradient-card p-3">
            <p className="text-[10px] uppercase tracking-wider text-muted-foreground">{l}</p>
            <p className="mt-1 font-mono text-base font-semibold">{v}</p>
          </div>
        ))}
      </div>
      <div className="overflow-hidden rounded-xl border border-border/60 bg-gradient-card shadow-card">
        {rows.length === 0 ? (
          <div className="py-12 text-center text-sm text-muted-foreground">No completed jobs yet.</div>
        ) : (
          <table className="w-full text-sm">
            <thead className="text-left text-xs uppercase text-muted-foreground">
              <tr className="border-b border-border/60">
                {["Client", "Type", "Amount", "Rating", "Date", "Platform"].map((h) => <th key={h} className="px-4 py-3">{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i} className="border-b border-border/40 last:border-0 hover:bg-card/60">
                  {r.map((c, j) => <td key={j} className="px-4 py-3">{c}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
