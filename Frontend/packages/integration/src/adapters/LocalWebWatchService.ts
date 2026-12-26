import type { IStorageAdapter } from '../contracts/IStorageAdapter';
import type {
    IMonitorPayload,
    IMonitorRecord,
    IWebWatchService,
} from '../contracts/IWebWatchService';

const MONITORS_STORAGE_KEY = 'superapp_webwatch_monitors_v1';

export const SEEDED_MONITORS: readonly IMonitorRecord[] = [
    {
        id: 'm1',
        label: 'Linear Changelog',
        url: 'https://linear.app/changelog',
        status: 'changed',
        lastRun: '2026-12-26T03:00:00Z',
        lastSeen: null,
        lastChecked: '4m ago',
        paused: false,
    },
    {
        id: 'm2',
        label: 'Stripe API Upgrades',
        url: 'https://stripe.com/docs/upgrades',
        status: 'changed',
        lastRun: '2026-12-26T02:52:00Z',
        lastSeen: null,
        lastChecked: '12m ago',
        paused: false,
    },
    {
        id: 'm3',
        label: 'Raycast Releases',
        url: 'https://www.raycast.com/changelog',
        status: 'changed',
        lastRun: '2026-12-26T02:45:00Z',
        lastSeen: null,
        lastChecked: '19m ago',
        paused: false,
    },
    {
        id: 'm4',
        label: 'Vercel Status',
        url: 'https://www.vercel-status.com',
        status: 'no_changes',
        lastRun: '2026-12-26T03:02:00Z',
        lastSeen: '2026-12-26T03:03:00Z',
        lastChecked: '2m ago',
        paused: false,
    },
    {
        id: 'm5',
        label: 'Tailwind CSS Blog',
        url: 'https://tailwindcss.com/blog',
        status: 'no_changes',
        lastRun: '2026-12-26T02:26:00Z',
        lastSeen: '2026-12-26T02:30:00Z',
        lastChecked: '38m ago',
        paused: false,
    },
    {
        id: 'm6',
        label: 'Cloudflare Pricing',
        url: 'https://www.cloudflare.com/plans',
        status: 'no_changes',
        lastRun: '2026-12-24T03:00:00Z',
        lastSeen: '2026-12-24T04:00:00Z',
        lastChecked: '2d ago',
        paused: true,
    },
    {
        id: 'm7',
        label: 'OpenAI Status API',
        url: 'https://status.openai.com/api/v2',
        status: 'error',
        lastRun: '2026-12-26T03:03:00Z',
        lastSeen: null,
        lastChecked: '1m ago',
        paused: false,
    },
];

export class LocalWebWatchService implements IWebWatchService {
    private readonly storage: IStorageAdapter;

    public constructor(storage: IStorageAdapter) {
        this.storage = storage;
    }

    private readAll(): IMonitorRecord[] {
        const stored = this.storage.getItem<IMonitorRecord[]>(MONITORS_STORAGE_KEY);
        if (Array.isArray(stored) && stored.length > 0) {
            return stored;
        }
        return SEEDED_MONITORS.map((item) => ({ ...item }));
    }

    private writeAll(monitors: IMonitorRecord[]): void {
        this.storage.setItem(MONITORS_STORAGE_KEY, monitors);
    }

    public async fetchMonitors(): Promise<IMonitorRecord[]> {
        return this.readAll();
    }

    public async createMonitor(payload: IMonitorPayload): Promise<void> {
        const current = this.readAll();
        const created: IMonitorRecord = {
            id: `m${Date.now()}`,
            label: payload.label.trim(),
            url: payload.url.trim(),
            status: 'no_changes',
            lastRun: null,
            lastSeen: null,
            lastChecked: 'Never',
            paused: false,
        };
        this.writeAll([created, ...current]);
    }

    public async updateMonitor(id: string, payload: IMonitorPayload): Promise<void> {
        this.mutateMonitor(id, (item) => ({
            ...item,
            label: payload.label.trim(),
            url: payload.url.trim(),
        }));
    }

    public async deleteMonitor(id: string): Promise<void> {
        const current = this.readAll();
        this.writeAll(current.filter((item) => item.id !== id));
    }

    public async markMonitorSeen(id: string): Promise<void> {
        this.mutateMonitor(id, (item) => ({
            ...item,
            status: 'no_changes',
            lastSeen: new Date().toISOString(),
        }));
    }

    public async pauseMonitor(id: string): Promise<void> {
        this.mutateMonitor(id, (item) => ({ ...item, paused: true }));
    }

    public async resumeMonitor(id: string): Promise<void> {
        this.mutateMonitor(id, (item) => ({ ...item, paused: false }));
    }

    private mutateMonitor(id: string, updater: (record: IMonitorRecord) => IMonitorRecord): void {
        const current = this.readAll();
        let found = false;
        const next = current.map((item) => {
            if (item.id !== id) return item;
            found = true;
            return updater(item);
        });
        if (!found) {
            throw new Error(`Monitor ${id} not found`);
        }
        this.writeAll(next);
    }
}
