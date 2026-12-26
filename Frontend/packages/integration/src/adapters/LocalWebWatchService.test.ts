import type { IStorageAdapter } from '../contracts/IStorageAdapter';
import { LocalWebWatchService } from './LocalWebWatchService';

class MemoryStorageAdapter implements IStorageAdapter {
    private readonly store = new Map<string, unknown>();

    public getItem<TValue>(key: string): TValue | null {
        return (this.store.get(key) as TValue | undefined) ?? null;
    }

    public setItem<TValue>(key: string, value: TValue): void {
        this.store.set(key, value);
    }

    public removeItem(key: string): void {
        this.store.delete(key);
    }
}

describe('LocalWebWatchService', () => {
    it('supports CRUD and seen/pause/resume mutations', async () => {
        const service = new LocalWebWatchService(new MemoryStorageAdapter());

        const initial = await service.fetchMonitors();
        expect(initial).toHaveLength(7);

        await service.createMonitor({
            label: 'Figma Releases',
            url: 'https://www.figma.com/release-notes',
        });
        const afterCreate = await service.fetchMonitors();
        expect(afterCreate).toHaveLength(8);
        const created = afterCreate[0];
        if (!created) throw new Error('Expected created monitor');
        expect(created.status).toBe('no_changes');
        expect(created.lastRun).toBeNull();

        await service.updateMonitor(created.id, {
            label: 'Figma Changelog',
            url: 'https://www.figma.com/release-notes',
        });
        const updated = (await service.fetchMonitors()).find((m) => m.id === created.id);
        expect(updated?.label).toBe('Figma Changelog');

        await service.markMonitorSeen('m1');
        const seen = (await service.fetchMonitors()).find((m) => m.id === 'm1');
        expect(seen?.status).toBe('no_changes');

        await service.pauseMonitor('m1');
        expect((await service.fetchMonitors()).find((m) => m.id === 'm1')?.paused).toBe(true);

        await service.resumeMonitor('m1');
        expect((await service.fetchMonitors()).find((m) => m.id === 'm1')?.paused).toBe(false);

        await service.deleteMonitor(created.id);
        expect((await service.fetchMonitors()).length).toBe(7);
    });
});
