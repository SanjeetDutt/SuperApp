import { ApiError } from '../contracts/IApiGateway';
import { HttpApiGateway, parseApiError } from './HttpApiGateway';

describe('HttpApiGateway', () => {
    beforeEach(() => {
        vi.restoreAllMocks();
    });

    it('supports GET, POST, PUT, PATCH, and DELETE with baseUrl joining', async () => {
        const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(
            async () =>
                new Response(JSON.stringify({ state: true }), {
                    status: 200,
                    headers: { 'Content-Type': 'application/json' },
                })
        );

        const gateway = new HttpApiGateway('http://localhost:8080/');

        await gateway.get('/api/v1/web-watch');
        await gateway.post('/api/v1/web-watch', { label: 'Site', URL: 'https://example.com' });
        await gateway.put('/api/v1/web-watch/1', { label: 'Site', URL: 'https://example.com' });
        await gateway.patch('/api/v1/web-watch/1/seen');
        await gateway.delete('/api/v1/web-watch/1');

        expect(fetchMock).toHaveBeenNthCalledWith(
            1,
            'http://localhost:8080/api/v1/web-watch',
            expect.objectContaining({ method: 'GET', body: undefined, headers: {} })
        );
        expect(fetchMock).toHaveBeenNthCalledWith(
            2,
            'http://localhost:8080/api/v1/web-watch',
            expect.objectContaining({
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ label: 'Site', URL: 'https://example.com' }),
            })
        );
        expect(fetchMock).toHaveBeenNthCalledWith(
            3,
            'http://localhost:8080/api/v1/web-watch/1',
            expect.objectContaining({ method: 'PUT' })
        );
        expect(fetchMock).toHaveBeenNthCalledWith(
            4,
            'http://localhost:8080/api/v1/web-watch/1/seen',
            expect.objectContaining({ method: 'PATCH', body: undefined, headers: {} })
        );
        expect(fetchMock).toHaveBeenNthCalledWith(
            5,
            'http://localhost:8080/api/v1/web-watch/1',
            expect.objectContaining({ method: 'DELETE', body: undefined, headers: {} })
        );
    });

    it('handles empty and non-JSON responses gracefully', async () => {
        vi.spyOn(globalThis, 'fetch')
            .mockResolvedValueOnce(new Response(null, { status: 204 }))
            .mockResolvedValueOnce(new Response('Bad Gateway', { status: 502 }));

        const gateway = new HttpApiGateway();
        const emptyRes = await gateway.delete('/api/v1/web-watch/1');
        expect(emptyRes.status).toBe(204);
        expect(emptyRes.data).toBeUndefined();

        const htmlRes = await gateway.get('/api/v1/web-watch');
        expect(htmlRes.ok).toBe(false);
        expect(htmlRes.status).toBe(502);
        expect(htmlRes.data).toBeUndefined();
    });

    it('wraps network failures in ApiError', async () => {
        vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new TypeError('Failed to fetch'));
        const gateway = new HttpApiGateway();

        await expect(gateway.get('/api/v1/web-watch')).rejects.toBeInstanceOf(ApiError);
    });

    it('parses structured backend ErrorResponse envelopes', () => {
        const error = parseApiError(
            400,
            {
                timestamp: '2026-12-26T00:00:00Z',
                status: 400,
                errorCode: 'DUPLICATE_LABEL',
                message: 'Website label already exists.',
                path: '/api/v1/web-watch',
                traceId: 'trace-123',
                fieldErrors: [{ field: 'label', message: 'Label must be unique.' }],
            },
            'Fallback message'
        );

        expect(error).toBeInstanceOf(ApiError);
        expect(error.status).toBe(400);
        expect(error.errorCode).toBe('DUPLICATE_LABEL');
        expect(error.traceId).toBe('trace-123');
        expect(error.fieldErrors).toEqual([{ field: 'label', message: 'Label must be unique.' }]);
    });
});
