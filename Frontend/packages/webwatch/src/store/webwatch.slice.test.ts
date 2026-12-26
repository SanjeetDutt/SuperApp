import { configureStore } from '@reduxjs/toolkit';
import { ApiError, SEEDED_MONITORS } from '@superapp/integration';
import { webWatchService } from '../services/webwatchService';
import {
    createMonitorThunk,
    deleteMonitorThunk,
    fetchMonitorsThunk,
    markMonitorSeenThunk,
    pauseMonitorThunk,
    resumeMonitorThunk,
    selectChangesDetectedCount,
    setActiveFilter,
    setMonitorSearchQuery,
    tickCountdown,
    updateMonitorThunk,
    webWatchReducer,
} from './webwatch.slice';

vi.mock('../services/webwatchService', () => ({
    webWatchService: {
        fetchMonitors: vi.fn(),
        createMonitor: vi.fn(),
        updateMonitor: vi.fn(),
        deleteMonitor: vi.fn(),
        markMonitorSeen: vi.fn(),
        pauseMonitor: vi.fn(),
        resumeMonitor: vi.fn(),
    },
}));

function createTestStore() {
    return configureStore({
        reducer: {
            webwatch: webWatchReducer,
        },
    });
}

describe('webwatch.slice', () => {
    beforeEach(() => {
        vi.resetAllMocks();
    });

    it('starts empty, fetches monitors, and re-fetches after every write mutation', async () => {
        const mockedService = vi.mocked(webWatchService);
        const initialList = SEEDED_MONITORS.map((item) => ({ ...item }));
        const afterCreate = [
            {
                id: 'uuid-created',
                label: 'Figma Releases',
                url: 'https://www.figma.com/release-notes',
                status: 'no_changes' as const,
                lastRun: null,
                lastSeen: null,
                lastChecked: 'Never',
                paused: false,
            },
            ...initialList,
        ];

        mockedService.fetchMonitors.mockResolvedValueOnce(initialList);
        const store = createTestStore();

        expect(store.getState().webwatch.monitors).toEqual([]);
        await store.dispatch(fetchMonitorsThunk()).unwrap();
        expect(selectChangesDetectedCount(store.getState())).toBe(3);

        store.dispatch(setActiveFilter('changed'));
        expect(store.getState().webwatch.activeFilter).toBe('changed');

        store.dispatch(setMonitorSearchQuery('linear'));
        expect(store.getState().webwatch.searchQuery).toBe('linear');

        const initialSeconds = store.getState().webwatch.secondsRemaining;
        store.dispatch(tickCountdown());
        expect(store.getState().webwatch.secondsRemaining).toBe(initialSeconds - 1);

        mockedService.createMonitor.mockResolvedValueOnce(undefined);
        mockedService.fetchMonitors.mockResolvedValueOnce(afterCreate);
        await store
            .dispatch(
                createMonitorThunk({
                    label: 'Figma Releases',
                    url: 'https://www.figma.com/release-notes',
                })
            )
            .unwrap();
        expect(store.getState().webwatch.monitors).toHaveLength(8);

        mockedService.updateMonitor.mockResolvedValueOnce(undefined);
        mockedService.fetchMonitors.mockResolvedValueOnce(afterCreate);
        await store
            .dispatch(
                updateMonitorThunk({
                    id: 'uuid-created',
                    payload: {
                        label: 'Figma Releases',
                        url: 'https://www.figma.com/release-notes',
                    },
                })
            )
            .unwrap();

        mockedService.markMonitorSeen.mockResolvedValueOnce(undefined);
        mockedService.fetchMonitors.mockResolvedValueOnce(
            afterCreate.map((m) => (m.id === 'm1' ? { ...m, status: 'no_changes' as const } : m))
        );
        await store.dispatch(markMonitorSeenThunk('m1')).unwrap();
        expect(selectChangesDetectedCount(store.getState())).toBe(2);

        mockedService.pauseMonitor.mockResolvedValueOnce(undefined);
        mockedService.fetchMonitors.mockResolvedValueOnce(
            afterCreate.map((m) => (m.id === 'm1' ? { ...m, paused: true } : m))
        );
        await store.dispatch(pauseMonitorThunk('m1')).unwrap();
        expect(store.getState().webwatch.monitors.find((m) => m.id === 'm1')?.paused).toBe(true);

        mockedService.resumeMonitor.mockResolvedValueOnce(undefined);
        mockedService.fetchMonitors.mockResolvedValueOnce(afterCreate);
        await store.dispatch(resumeMonitorThunk('m1')).unwrap();
        expect(store.getState().webwatch.monitors.find((m) => m.id === 'm1')?.paused).toBe(false);

        mockedService.deleteMonitor.mockResolvedValueOnce(undefined);
        mockedService.fetchMonitors.mockResolvedValueOnce(initialList);
        await store.dispatch(deleteMonitorThunk('uuid-created')).unwrap();
        expect(store.getState().webwatch.monitors).toHaveLength(7);

        expect(mockedService.fetchMonitors).toHaveBeenCalledTimes(7);
    });

    it('stores API errors on fetch failure and rejects writes with ApiError payload', async () => {
        const mockedService = vi.mocked(webWatchService);
        mockedService.fetchMonitors.mockRejectedValueOnce(new ApiError('Server down', 500));

        const store = createTestStore();
        await store.dispatch(fetchMonitorsThunk());
        expect(store.getState().webwatch.error).toBe('Server down');

        mockedService.createMonitor.mockRejectedValueOnce(
            new ApiError('Duplicate label', 400, {
                fieldErrors: [{ field: 'label', message: 'Label already exists.' }],
            })
        );
        const result = await store.dispatch(
            createMonitorThunk({ label: 'Dup', url: 'https://example.com' })
        );
        expect(result.meta.requestStatus).toBe('rejected');
        expect(result.payload).toEqual({
            message: 'Duplicate label',
            fieldErrors: [{ field: 'label', message: 'Label already exists.' }],
        });
        expect(store.getState().webwatch.isSubmitting).toBe(false);
    });
});
