import { configureStore } from '@reduxjs/toolkit';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router-dom';
import { ApiError, SEEDED_MONITORS } from '@superapp/integration';
import { webWatchService } from '../../services/webwatchService';
import { webWatchReducer } from '../../store/webwatch.slice';
import { WebWatchView } from './WebWatchView';

vi.mock('../../services/webwatchService', () => ({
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

function renderWebWatch(onNotify = vi.fn()) {
    const store = configureStore({
        reducer: {
            webwatch: webWatchReducer,
        },
    });
    return {
        onNotify,
        ...render(
            <Provider store={store}>
                <MemoryRouter>
                    <WebWatchView isDark={false} onToggleTheme={vi.fn()} onNotify={onNotify} />
                </MemoryRouter>
            </Provider>
        ),
    };
}

describe('WebWatchView', () => {
    beforeEach(() => {
        vi.resetAllMocks();
    });

    it('loads monitors from API, filters, handles actions, and notifies on future features', async () => {
        const mockedService = vi.mocked(webWatchService);
        let records = SEEDED_MONITORS.map((item) => ({ ...item }));
        mockedService.fetchMonitors.mockImplementation(async () => records.map((r) => ({ ...r })));
        mockedService.markMonitorSeen.mockImplementation(async (id) => {
            records = records.map((r) => (r.id === id ? { ...r, status: 'no_changes' } : r));
        });
        mockedService.pauseMonitor.mockImplementation(async (id) => {
            records = records.map((r) => (r.id === id ? { ...r, paused: true } : r));
        });
        mockedService.deleteMonitor.mockImplementation(async (id) => {
            records = records.filter((r) => r.id !== id);
        });

        const { onNotify } = renderWebWatch();

        expect(await screen.findByText('Linear Changelog')).toBeInTheDocument();
        expect(screen.getByText('7 sites')).toBeInTheDocument();

        // KPI filter: Changes Detected
        fireEvent.click(screen.getByRole('button', { name: /changes detected/i }));
        expect(screen.getByText('3 sites')).toBeInTheDocument();

        // KPI filter: Failed Checks
        fireEvent.click(screen.getByRole('button', { name: /failed checks/i }));
        expect(screen.getByText('1 site')).toBeInTheDocument();

        // Reset to Active Monitors and search
        fireEvent.click(screen.getByRole('button', { name: /active monitors/i }));
        expect(screen.getByText('7 sites')).toBeInTheDocument();

        fireEvent.change(screen.getByPlaceholderText('Search by label or domain name...'), {
            target: { value: 'stripe.com' },
        });
        expect(screen.getByText('1 site')).toBeInTheDocument();

        fireEvent.change(screen.getByPlaceholderText('Search by label or domain name...'), {
            target: { value: '' },
        });

        // Favicon fallback to 2-letter initials
        const images = document.querySelectorAll('img');
        expect(images.length).toBeGreaterThan(0);
        const firstImg = images[0];
        if (!firstImg) throw new Error('Expected favicon img');
        fireEvent.error(firstImg);
        expect(screen.getByText('LC')).toBeInTheDocument();

        // Mark as Seen
        const markSeenBtns = screen.getAllByRole('button', { name: 'Mark as Seen' });
        const firstBtn = markSeenBtns[0];
        if (!firstBtn) throw new Error('Expected Mark as Seen button');
        fireEvent.click(firstBtn);
        await waitFor(() => {
            expect(mockedService.markMonitorSeen).toHaveBeenCalledWith('m1');
            expect(onNotify).toHaveBeenCalledWith(
                'Marked Linear Changelog as seen',
                'info',
                'bottom-left'
            );
        });

        // Future feature: Reset & Recheck shows not implemented message
        fireEvent.click(
            screen.getByRole('button', { name: 'Reset and recheck OpenAI Status API' })
        );
        expect(onNotify).toHaveBeenCalledWith(
            'This feature is not implemented yet.',
            'info',
            'bottom-left'
        );

        // Future feature: Next Check manual cron trigger shows not implemented message
        fireEvent.click(screen.getByRole('button', { name: /next check/i }));
        expect(onNotify).toHaveBeenCalledWith(
            'This feature is not implemented yet.',
            'info',
            'bottom-left'
        );

        // Pause monitor calls pause endpoint
        fireEvent.click(screen.getByRole('button', { name: 'Pause Linear Changelog' }));
        await waitFor(() => {
            expect(mockedService.pauseMonitor).toHaveBeenCalledWith('m1');
        });

        // Delete monitor
        fireEvent.click(screen.getByRole('button', { name: 'Delete Cloudflare Pricing' }));
        expect(await screen.findByText('6 sites')).toBeInTheDocument();
        expect(mockedService.deleteMonitor).toHaveBeenCalledWith('m6');
    });

    it('renders fetch error banner with retry action and shows Never checked for null lastRun', async () => {
        const mockedService = vi.mocked(webWatchService);
        mockedService.fetchMonitors
            .mockRejectedValueOnce(new ApiError('Gateway unavailable', 503))
            .mockResolvedValueOnce([
                {
                    id: 'u1',
                    label: 'New Endpoint',
                    url: 'https://new.example.com',
                    status: 'no_changes',
                    lastRun: null,
                    lastSeen: null,
                    lastChecked: 'Never',
                    paused: false,
                },
            ]);

        renderWebWatch();

        expect(await screen.findByRole('alert')).toHaveTextContent('Gateway unavailable');

        fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
        expect(await screen.findByText('New Endpoint')).toBeInTheDocument();
        expect(screen.getAllByText('Never checked').length).toBeGreaterThan(0);
    });
});
