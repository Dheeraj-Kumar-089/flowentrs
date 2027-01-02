import { deletePod, listSandboxPods } from './pod.js';
import { deleteService } from './service.js';
import { existsSandboxKey } from '../config/redis.js';

const DEFAULT_INTERVAL_MS = Number(process.env.ORPHAN_REAPER_INTERVAL_MS) || 5 * 60 * 1000;
const DEFAULT_GRACE_MS = Number(process.env.ORPHAN_GRACE_MS) || 2 * 60 * 1000;

const ignoreNotFound = async (operation) => {
    try {
        await operation();
    } catch (error) {
        if (error?.code !== 404 && error?.response?.statusCode !== 404) throw error;
    }
};

export async function reapOrphanedSandboxes({ graceMs = DEFAULT_GRACE_MS } = {}) {
    const pods = await listSandboxPods();
    const now = Date.now();
    let reaped = 0;

    for (const pod of pods) {
        if (pod.metadata?.deletionTimestamp) continue;

        const sandboxId = pod.metadata?.labels?.sandboxId;
        if (!sandboxId) continue;

        const createdAt = Date.parse(pod.metadata?.creationTimestamp ?? '');
        if (!Number.isNaN(createdAt) && now - createdAt < graceMs) continue;

        const hasKey = await existsSandboxKey(sandboxId);
        if (hasKey) continue;

        await Promise.allSettled([
            ignoreNotFound(() => deletePod(sandboxId)),
            ignoreNotFound(() => deleteService(sandboxId))
        ]);
        reaped += 1;
        console.log(`[reaper] Removed orphaned sandbox resources: ${sandboxId}`);
    }

    return reaped;
}

export function startOrphanReaper({ intervalMs = DEFAULT_INTERVAL_MS, graceMs = DEFAULT_GRACE_MS } = {}) {
    if (process.env.ORPHAN_REAPER_ENABLED === 'false') {
        console.log('[reaper] Orphan sandbox reaper disabled via ORPHAN_REAPER_ENABLED=false');
        return null;
    }

    let running = false;
    const run = async () => {
        if (running) return;
        running = true;
        try {
            const reaped = await reapOrphanedSandboxes({ graceMs });
            if (reaped > 0) {
                console.log(`[reaper] Cleanup pass completed: removed ${reaped} orphaned sandbox(es)`);
            }
        } catch (error) {
            console.warn('[reaper] Orphan sandbox cleanup pass failed:', error?.message ?? error);
        } finally {
            running = false;
        }
    };

    const timer = setInterval(run, intervalMs);
    timer.unref?.();

    console.log(`[reaper] Started orphan sandbox reaper (interval=${intervalMs}ms, grace=${graceMs}ms)`);
    return timer;
}
