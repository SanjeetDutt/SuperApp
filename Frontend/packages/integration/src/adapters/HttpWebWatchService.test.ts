import { ApiError, type IApiGateway, type IApiResponse } from '../contracts/IApiGateway';
import type { IWebWatchWebsiteDto } from '../contracts/IWebWatchService';
import { HttpWebWatchService } from './HttpWebWatchService';
import { formatRelativeTime } from './webwatchMapper';

function createMockGateway() {
    const gateway: IApiGateway = {
        get: vi.fn(),
        post: vi.fn(),
        put: vi.fn(),
        patch: vi.fn(),
        delete: vi.fn(),
    };
    return gateway;
}

function okResponse<TData>(data: TData): IApiResponse<TData> {
    return { status: 200, ok: true, data };
}

describe('HttpWebWatchService', () => {
    it('maps backend DTOs including null crawl history fields', async () => {
        const gateway = createMockGateway();
        const dtos: IWebWatchWebsiteDto[] = [
            {
                id: '550e8400-e29b-41d4-a716-446655440000',
                label: 'Linear Changelog',
                URL: 'https://linear.app/changelog',
                isPaused: false,
                lastRun: new Date(Date.now() - 4 * 60_000).toISOString(),
                lastSeen: null,
                status: 'CHANGE_DETECTED',
            },
            {
                id: '550e8400-e29b-41d4-a716-446655440001',
                label: 'Fresh Site',
                URL: 'https://fresh.example.com',
                isPaused: true,
                lastRun: null,
                lastSeen: null,
                status: null,
            },
            {
                id: '550e8400-e29b-41d4-a716-446655440002',
                label: 'Broken Site',
                URL: 'https://broken.example.com',
                isPaused: false,
                lastRun: new Date(Date.now() - 2 * 3_600_000).toISOString(),
                lastSeen: null,
                status: 'ERROR',
            },
        ];
        vi.mocked(gateway.get).mockResolvedValueOnce(okResponse(dtos));

        const service = new HttpWebWatchService(gateway);
        const result = await service.fetchMonitors();

        expect(gateway.get).toHaveBeenCalledWith('/api/v1/web-watch');
        expect(result).toHaveLength(3);
        expect(result[0]).toMatchObject({
            id: '550e8400-e29b-41d4-a716-446655440000',
            url: 'https://linear.app/changelog',
            status: 'changed',
            paused: false,
            lastChecked: '4m ago',
        });
        expect(result[1]).toMatchObject({
            status: 'no_changes',
            paused: true,
            lastRun: null,
            lastChecked: 'Never',
        });
        expect(result[2]).toMatchObject({
            status: 'error',
            lastChecked: '2h ago',
        });
    });

    it('calls all mutation endpoints with exact paths and uppercase URL payload', async () => {
        const gateway = createMockGateway();
        vi.mocked(gateway.post).mockResolvedValue(okResponse({ state: true }));
        vi.mocked(gateway.put).mockResolvedValue(okResponse({ state: true }));
        vi.mocked(gateway.patch).mockResolvedValue(okResponse({ state: true }));
        vi.mocked(gateway.delete).mockResolvedValue(okResponse({ state: true }));

        const service = new HttpWebWatchService(gateway);

        await service.createMonitor({ label: '  Docs  ', url: '  https://docs.example.com  ' });
        await service.updateMonitor('id-1', {
            label: 'Docs v2',
            url: 'https://docs.example.com/v2',
        });
        await service.markMonitorSeen('id-1');
        await service.pauseMonitor('id-1');
        await service.resumeMonitor('id-1');
        await service.deleteMonitor('id-1');

        expect(gateway.post).toHaveBeenCalledWith('/api/v1/web-watch', {
            label: 'Docs',
            URL: 'https://docs.example.com',
        });
        expect(gateway.put).toHaveBeenCalledWith('/api/v1/web-watch/id-1', {
            label: 'Docs v2',
            URL: 'https://docs.example.com/v2',
        });
        expect(gateway.patch).toHaveBeenNthCalledWith(1, '/api/v1/web-watch/id-1/seen');
        expect(gateway.patch).toHaveBeenNthCalledWith(2, '/api/v1/web-watch/id-1/pause');
        expect(gateway.patch).toHaveBeenNthCalledWith(3, '/api/v1/web-watch/id-1/resume');
        expect(gateway.delete).toHaveBeenCalledWith('/api/v1/web-watch/id-1');
    });

    it('throws ApiError on non-ok response or state=false', async () => {
        const gateway = createMockGateway();
        vi.mocked(gateway.post).mockResolvedValueOnce({
            status: 400,
            ok: false,
            data: {
                message: 'Label already exists.',
                errorCode: 'DUPLICATE_LABEL',
                fieldErrors: [{ field: 'label', message: 'Duplicate label.' }],
            },
        });
        vi.mocked(gateway.patch).mockResolvedValueOnce(okResponse({ state: false }));

        const service = new HttpWebWatchService(gateway);

        await expect(
            service.createMonitor({ label: 'Dup', url: 'https://example.com' })
        ).rejects.toMatchObject({
            name: 'ApiError',
            status: 400,
            message: 'Label already exists.',
        });

        await expect(service.pauseMonitor('id-1')).rejects.toBeInstanceOf(ApiError);
    });

    it('formats relative timestamps safely', () => {
        const now = Date.parse('2026-12-26T12:00:00Z');
        expect(formatRelativeTime(null, now)).toBe('Never');
        expect(formatRelativeTime('invalid', now)).toBe('Never');
        expect(formatRelativeTime('2026-12-26T11:59:30Z', now)).toBe('Just now');
        expect(formatRelativeTime('2026-12-26T11:55:00Z', now)).toBe('5m ago');
        expect(formatRelativeTime('2026-12-26T09:00:00Z', now)).toBe('3h ago');
        expect(formatRelativeTime('2026-12-24T12:00:00Z', now)).toBe('2d ago');
    });
});
