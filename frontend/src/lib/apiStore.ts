/**
 * EDITH API Store Actions
 * Store-aware API calls that sync backend data into Zustand.
 * Components use the local Zustand store for display (instant, offline-capable).
 * These functions fetch from backend and merge results back into store.
 */

import { toast } from 'sonner';
import api from './api';
import { useEdith } from './store';

/** Run a backend job scan and add results to local store */
export async function runBackendJobScan(
  options?: { platforms?: string[]; domains?: string[] },
): Promise<{ newJobs: number }> {
  const result = await api.freelance.scanJobs(options) as any;
  const data = result?.data;

  if (data?.jobs?.length) {
    const store = useEdith.getState();
    // Map backend job format → local store Job format
    const newLocalJobs = data.jobs.map((j: any, idx: number) => {
      const platformRaw = j.sourcePlatform ?? 'upwork';
      let platformFormatted = platformRaw.charAt(0).toUpperCase() + platformRaw.slice(1);
      if (platformRaw === 'peopleperhour') {
        platformFormatted = 'PeoplePerHour';
      } else if (platformRaw === 'freelancer') {
        platformFormatted = 'Freelancer';
      }
      return {
        // Use a numeric hash for local id (store uses numeric ids)
        id: Date.now() + idx,
        title: j.title ?? 'Untitled',
        category: (j.tags?.[0] ?? 'Content').replace(/^\w/, (c: string) => c.toUpperCase()),
        budget: `$${j.budgetMin ?? 0}–$${j.budgetMax ?? 0}`,
        rating: j.clientRating ?? 4.5,
        days: 7,
        score: Math.round(j.aiScore ?? 70),
        desc: (j.description ?? '').slice(0, 200),
        tags: (j.tags ?? []).slice(0, 4).map((t: string) => `#${t}`),
        insight: (j.aiInsights as any)?.summary ?? 'AI analysis complete.',
        platform: platformFormatted,
        // Store the backend UUID for API calls
        _backendId: j.id,
      };
    });
    store.addJobs(newLocalJobs as any);
    store.logActivity(`Backend scan: ${data.newJobs} new jobs found`, 'freelance');
  }

  return { newJobs: data?.newJobs ?? 0 };
}

/** Run a backend product scan */
export async function runBackendProductScan(
  options?: { sources?: string[] },
): Promise<{ newProducts: number }> {
  const result = await api.dropshipping.scanProducts(options) as any;
  const data = result?.data;
  if (data?.newProducts > 0) {
    useEdith.getState().logActivity(
      `Backend scan: ${data.newProducts} trending products discovered`,
      'drop',
    );
    toast.success(`Found ${data.newProducts} new trending products!`);
  }
  return { newProducts: data?.newProducts ?? 0 };
}

/** Generate a proposal via backend AI and add draft to local store */
export async function generateBackendProposal(
  jobId: string,
  jobTitle: string,
): Promise<void> {
  const result = await api.freelance.generateProposal(jobId) as any;
  const data = result?.data;
  if (!data) return;

  const store = useEdith.getState();
  const job = store.jobs.find((j) => j._backendId === jobId);
  const platform = job?.platform ?? 'Upwork';

  store.addProposal({
    id: data.id ?? crypto.randomUUID(),
    jobId: 0, // placeholder — links via title
    client: 'Client',
    job: jobTitle,
    budget: `$${data.bidAmount ?? 0}`,
    platform,
    preview: (data.draftText ?? '').slice(0, 90),
    body: data.draftText ?? '',
    status: 'draft',
    createdAt: new Date().toISOString(),
  });

  store.logActivity(`AI proposal generated: ${jobTitle}`, 'freelance');
  toast.success('Proposal drafted — review before sending');
}

/** Validate a dropshipping product via the 5-step backend pipeline */
export async function validateBackendProduct(
  productId: string,
  productName: string,
): Promise<void> {
  await api.dropshipping.validateProduct(productId);
  useEdith.getState().logActivity(`Validation pipeline started: ${productName}`, 'drop');
  toast.success(`Validating "${productName}" — 5-step AI pipeline running`);
}

/** Check backend health */
export async function checkBackendHealth(): Promise<{
  healthy: boolean;
  checks: Record<string, unknown>;
}> {
  try {
    const result = await api.health.check() as any;
    return {
      healthy: result?.data?.status === 'healthy',
      checks: result?.data?.checks ?? {},
    };
  } catch {
    return { healthy: false, checks: {} };
  }
}

/** Sync recent backend activity into Zustand activity feed */
export async function syncDashboardActivity(): Promise<void> {
  try {
    const result = await api.dashboard.activities(10) as any;
    const rows: any[] = result?.data ?? [];
    const store = useEdith.getState();
    rows.slice(0, 5).forEach((row: any) => {
      store.logActivity(
        row.description,
        row.type?.includes('drop') ? 'drop' : 'freelance',
      );
    });
  } catch { /* silent — UI already has local activity */ }
}

/** Sync agent statuses from backend */
export async function syncAgentsFromBackend(): Promise<void> {
  try {
    const result = await api.agents.list() as any;
    const backendAgents: any[] = result?.data ?? [];
    const store = useEdith.getState();

    backendAgents.forEach((ba: any) => {
      const local = store.agents.find(
        (a) => a.name.toLowerCase().replace(/\s+/g, '-') === ba.id,
      );
      if (local && ba.status === 'paused' && !local.paused) {
        store.toggleAgent(local.name);
      }
    });
  } catch { /* silent */ }
}

/** Fetch AI cross-learning insights */
export async function getAIInsights(): Promise<unknown> {
  const result = await api.intelligence.insights() as any;
  return result?.data;
}
