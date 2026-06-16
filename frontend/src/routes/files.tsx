import { createFileRoute } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { Upload, FolderOpen, FileText, Image as ImageIcon, Trash2, Download, Search, FolderPlus, Edit2, Move } from "lucide-react";
import { fmtBytes, fmtDate } from "@/lib/format";
import { toast } from "sonner";
import { useEdith, useHydrated } from "@/lib/store";
import { useConfirm } from "@/components/edith/ConfirmDialog";
import type { StoredFile } from "@/lib/mockData";

export const Route = createFileRoute("/files")({
  head: () => ({ meta: [{ title: "Files — EDITH" }] }),
  component: FilesPage,
});

function FilesPage() {
  const folders = useHydrated((s) => s.folders, ["Deliverables"] as string[]);
  const files = useHydrated((s) => s.files, [] as StoredFile[]);
  const addFile = useEdith((s) => s.addFile);
  const removeFile = useEdith((s) => s.removeFile);
  const renameFile = useEdith((s) => s.renameFile);
  const moveFile = useEdith((s) => s.moveFile);
  const addFolder = useEdith((s) => s.addFolder);
  const confirm = useConfirm();

  const [folder, setFolder] = useState("Deliverables");
  const [q, setQ] = useState("");
  const [renaming, setRenaming] = useState<string | null>(null);
  const [renameVal, setRenameVal] = useState("");
  const [movingFile, setMovingFile] = useState<StoredFile | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const onUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files?.length) return;
    for (const f of Array.from(e.target.files)) {
      const dataUrl = await new Promise<string>((res) => {
        const r = new FileReader(); r.onload = () => res(r.result as string); r.readAsDataURL(f);
      });
      addFile({ id: crypto.randomUUID(), name: f.name, folder, mime: f.type, size: f.size, createdAt: new Date().toISOString(), dataUrl });
    }
    toast.success(`Uploaded ${e.target.files.length} file(s)`);
    if (inputRef.current) inputRef.current.value = "";
  };

  const onRemove = async (f: StoredFile) => {
    if (await confirm({ title: "Delete file?", message: `"${f.name}" will be permanently removed.`, variant: "danger", confirmText: "Delete" })) {
      removeFile(f.id);
      toast.success("Deleted");
    }
  };

  const onDownload = (f: StoredFile) => {
    if (f.dataUrl) {
      const a = document.createElement("a"); a.href = f.dataUrl; a.download = f.name; a.click();
    } else {
      toast("Demo file — download simulated", { description: f.name });
    }
  };

  const onShare = async (f: StoredFile) => {
    const link = `https://files.edith.ai/share/${f.id}?expires=24h`;
    await navigator.clipboard.writeText(link).catch(() => {});
    toast.success("Share link copied", { description: link });
  };

  const onNewFolder = () => {
    const name = prompt("Folder name?")?.trim();
    if (name) { addFolder(name); toast.success(`Folder "${name}" created`); }
  };

  const filtered = files.filter((f) => f.folder === folder && (!q || f.name.toLowerCase().includes(q.toLowerCase())));
  const totalSize = files.reduce((s, f) => s + f.size, 0);
  const cap = 5 * 1024 * 1024 * 1024;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Files</h1>
          <p className="mt-1 text-sm text-muted-foreground">Organized storage for deliverables, assets, and portfolio.</p>
        </div>
        <div className="flex items-center gap-3">
          <div className="text-xs text-muted-foreground">
            {fmtBytes(totalSize)} / {fmtBytes(cap)}
            <div className="mt-1 h-1.5 w-32 overflow-hidden rounded-full bg-muted">
              <div className="h-full bg-gradient-primary" style={{ width: `${Math.min(100, (totalSize / cap) * 100)}%` }} />
            </div>
          </div>
          <input ref={inputRef} type="file" multiple hidden onChange={onUpload} />
          <button onClick={() => inputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-primary px-4 py-2 text-sm font-semibold text-primary-foreground shadow-glow">
            <Upload className="h-3.5 w-3.5" /> Upload
          </button>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[220px_1fr]">
        <div className="rounded-xl border border-border/60 bg-gradient-card p-3 shadow-card">
          <div className="mb-2 flex items-center justify-between px-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            <span>Folders</span>
            <button onClick={onNewFolder} className="rounded p-1 hover:bg-card hover:text-foreground" title="New folder"><FolderPlus className="h-3.5 w-3.5" /></button>
          </div>
          {folders.map((f) => {
            const count = files.filter((x) => x.folder === f).length;
            return (
              <button key={f} onClick={() => setFolder(f)}
                className={`flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm ${folder === f ? "bg-primary/15 text-primary font-medium" : "text-muted-foreground hover:bg-card hover:text-foreground"}`}>
                <FolderOpen className="h-4 w-4" /> <span className="flex-1">{f}</span>
                <span className="text-[10px] text-muted-foreground">{count}</span>
              </button>
            );
          })}
        </div>

        <div className="rounded-xl border border-border/60 bg-gradient-card p-4 shadow-card">
          <div className="mb-3 flex items-center gap-2">
            <h2 className="font-semibold">{folder}</h2>
            <span className="rounded-full bg-card px-2 py-0.5 text-[10px] text-muted-foreground">{filtered.length}</span>
            <div className="relative ml-auto w-56">
              <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search files…"
                className="w-full rounded-lg border border-border bg-background/40 pl-8 pr-3 py-1.5 text-sm" />
            </div>
          </div>

          {filtered.length === 0 ? (
            <div onClick={() => inputRef.current?.click()}
              className="flex flex-col items-center justify-center rounded-lg border-2 border-dashed border-border py-16 text-center cursor-pointer hover:border-primary/40">
              <Upload className="h-8 w-8 text-muted-foreground" />
              <p className="mt-3 text-sm font-medium">Drop files here or click to upload</p>
            </div>
          ) : (
            <div className="grid gap-2 md:grid-cols-2 lg:grid-cols-3">
              {filtered.map((f) => {
                const isImg = (f.mime || "").startsWith("image/");
                const isRenaming = renaming === f.id;
                return (
                  <div key={f.id} className="group flex items-center gap-3 rounded-lg border border-border/60 bg-card/40 p-3 hover:border-primary/40">
                    <div className="flex h-10 w-10 items-center justify-center rounded-md bg-primary/10 text-primary">
                      {isImg ? <ImageIcon className="h-5 w-5" /> : <FileText className="h-5 w-5" />}
                    </div>
                    <div className="min-w-0 flex-1">
                      {isRenaming ? (
                        <input autoFocus value={renameVal} onChange={(e) => setRenameVal(e.target.value)}
                          onBlur={() => { renameFile(f.id, renameVal); setRenaming(null); toast.success("Renamed"); }}
                          onKeyDown={(e) => { if (e.key === "Enter") { renameFile(f.id, renameVal); setRenaming(null); toast.success("Renamed"); }}}
                          className="w-full rounded border border-primary bg-background px-2 py-0.5 text-sm" />
                      ) : (
                        <p className="truncate text-sm font-medium">{f.name}</p>
                      )}
                      <p className="text-xs text-muted-foreground">{fmtBytes(f.size)} · {fmtDate(f.createdAt)}</p>
                    </div>
                    <div className="flex gap-0.5 opacity-0 transition-opacity group-hover:opacity-100">
                      <button onClick={() => onDownload(f)} className="rounded p-1.5 text-muted-foreground hover:bg-card hover:text-primary" title="Download"><Download className="h-3.5 w-3.5" /></button>
                      <button onClick={() => onShare(f)} className="rounded p-1.5 text-muted-foreground hover:bg-card hover:text-primary" title="Share">🔗</button>
                      <button onClick={() => { setRenaming(f.id); setRenameVal(f.name); }} className="rounded p-1.5 text-muted-foreground hover:bg-card hover:text-primary" title="Rename"><Edit2 className="h-3.5 w-3.5" /></button>
                      <button onClick={() => setMovingFile(f)} className="rounded p-1.5 text-muted-foreground hover:bg-card hover:text-primary" title="Move"><Move className="h-3.5 w-3.5" /></button>
                      <button onClick={() => onRemove(f)} className="rounded p-1.5 text-muted-foreground hover:bg-card hover:text-destructive" title="Delete"><Trash2 className="h-3.5 w-3.5" /></button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {movingFile && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/70 p-4 backdrop-blur-sm" onClick={() => setMovingFile(null)}>
          <div onClick={(e) => e.stopPropagation()} className="w-full max-w-sm rounded-2xl border border-border bg-card p-5 shadow-elevated">
            <h3 className="font-semibold">Move "{movingFile.name}"</h3>
            <p className="mt-1 text-xs text-muted-foreground">Choose a destination folder.</p>
            <div className="mt-4 space-y-1">
              {folders.filter((f) => f !== movingFile.folder).map((f) => (
                <button key={f} onClick={() => { moveFile(movingFile.id, f); setMovingFile(null); toast.success(`Moved to ${f}`); }}
                  className="flex w-full items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm hover:bg-accent">
                  <FolderOpen className="h-4 w-4" /> {f}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
