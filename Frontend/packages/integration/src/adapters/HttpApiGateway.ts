import {
    ApiError,
    type IApiErrorResponse,
    type IApiGateway,
    type IApiRequestOptions,
    type IApiResponse,
    type IFieldErrorDetail,
} from '../contracts/IApiGateway';

type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

function joinUrl(baseUrl: string, path: string): string {
    if (/^https?:\/\//i.test(path) || !baseUrl) {
        return path;
    }
    const normalizedBase = baseUrl.endsWith('/') ? baseUrl.slice(0, -1) : baseUrl;
    const normalizedPath = path.startsWith('/') ? path : `/${path}`;
    return `${normalizedBase}${normalizedPath}`;
}

function isFieldErrorDetail(value: unknown): value is IFieldErrorDetail {
    if (typeof value !== 'object' || value === null) return false;
    const candidate = value as Record<string, unknown>;
    return typeof candidate.field === 'string' && typeof candidate.message === 'string';
}

function isApiErrorResponse(value: unknown): value is IApiErrorResponse {
    if (typeof value !== 'object' || value === null) return false;
    const candidate = value as Record<string, unknown>;
    return typeof candidate.message === 'string';
}

export function parseApiError(status: number, data: unknown, fallbackMessage: string): ApiError {
    if (isApiErrorResponse(data)) {
        const fieldErrors = Array.isArray(data.fieldErrors)
            ? data.fieldErrors.filter(isFieldErrorDetail)
            : [];
        return new ApiError(data.message || fallbackMessage, status, {
            errorCode: typeof data.errorCode === 'string' ? data.errorCode : undefined,
            traceId: typeof data.traceId === 'string' ? data.traceId : undefined,
            fieldErrors,
        });
    }
    return new ApiError(fallbackMessage, status);
}

export class HttpApiGateway implements IApiGateway {
    private readonly baseUrl: string;

    public constructor(baseUrl = '') {
        this.baseUrl = baseUrl;
    }

    public async get<TData>(
        url: string,
        options?: IApiRequestOptions
    ): Promise<IApiResponse<TData>> {
        return this.request<TData>('GET', url, undefined, options);
    }

    public async post<TData, TBody = unknown>(
        url: string,
        body: TBody,
        options?: IApiRequestOptions
    ): Promise<IApiResponse<TData>> {
        return this.request<TData>('POST', url, body, options);
    }

    public async put<TData, TBody = unknown>(
        url: string,
        body: TBody,
        options?: IApiRequestOptions
    ): Promise<IApiResponse<TData>> {
        return this.request<TData>('PUT', url, body, options);
    }

    public async patch<TData, TBody = unknown>(
        url: string,
        body?: TBody,
        options?: IApiRequestOptions
    ): Promise<IApiResponse<TData>> {
        return this.request<TData>('PATCH', url, body, options);
    }

    public async delete<TData>(
        url: string,
        options?: IApiRequestOptions
    ): Promise<IApiResponse<TData>> {
        return this.request<TData>('DELETE', url, undefined, options);
    }

    private async request<TData>(
        method: HttpMethod,
        url: string,
        body?: unknown,
        options?: IApiRequestOptions
    ): Promise<IApiResponse<TData>> {
        const controller = new AbortController();
        const timeoutId =
            options?.timeoutMs !== undefined
                ? setTimeout(() => controller.abort(), options.timeoutMs)
                : undefined;

        const hasBody = body !== undefined;
        const headers: Record<string, string> = {
            ...(hasBody ? { 'Content-Type': 'application/json' } : {}),
            ...(options?.headers ?? {}),
        };

        try {
            const response = await fetch(joinUrl(this.baseUrl, url), {
                method,
                headers,
                body: hasBody ? JSON.stringify(body) : undefined,
                signal: options?.signal ?? controller.signal,
            });
            const rawText = await response.text();
            let parsedData: unknown = undefined;
            if (rawText.length > 0) {
                try {
                    parsedData = JSON.parse(rawText) as unknown;
                } catch {
                    parsedData = undefined;
                }
            }
            return {
                status: response.status,
                ok: response.ok,
                data: parsedData as TData,
            };
        } catch (error) {
            if (error instanceof DOMException && error.name === 'AbortError') {
                throw new ApiError('Request timed out. Please try again.', 0, {
                    errorCode: 'TIMEOUT',
                });
            }
            throw new ApiError(
                'Unable to reach the server. Check your connection and try again.',
                0,
                { errorCode: 'NETWORK_ERROR' }
            );
        } finally {
            if (timeoutId !== undefined) {
                clearTimeout(timeoutId);
            }
        }
    }
}
