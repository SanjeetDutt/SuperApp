export interface IApiRequestOptions {
    headers?: Record<string, string>;
    signal?: AbortSignal;
    timeoutMs?: number;
}

export interface IApiResponse<TData> {
    status: number;
    ok: boolean;
    data: TData;
}

export interface IFieldErrorDetail {
    field: string;
    message: string;
}

export interface IApiErrorResponse {
    timestamp: string;
    status: number;
    errorCode: string;
    message: string;
    path: string;
    traceId: string;
    fieldErrors: IFieldErrorDetail[];
}

export interface IOperationStateResponse {
    state: boolean;
}

export class ApiError extends Error {
    public readonly status: number;
    public readonly errorCode: string;
    public readonly traceId: string;
    public readonly fieldErrors: IFieldErrorDetail[];

    public constructor(
        message: string,
        status: number,
        options?: {
            errorCode?: string;
            traceId?: string;
            fieldErrors?: IFieldErrorDetail[];
        }
    ) {
        super(message);
        this.name = 'ApiError';
        this.status = status;
        this.errorCode = options?.errorCode ?? 'UNKNOWN_ERROR';
        this.traceId = options?.traceId ?? '';
        this.fieldErrors = options?.fieldErrors ?? [];
    }
}

export interface IApiGateway {
    get<TData>(url: string, options?: IApiRequestOptions): Promise<IApiResponse<TData>>;
    post<TData, TBody = unknown>(
        url: string,
        body: TBody,
        options?: IApiRequestOptions
    ): Promise<IApiResponse<TData>>;
    put<TData, TBody = unknown>(
        url: string,
        body: TBody,
        options?: IApiRequestOptions
    ): Promise<IApiResponse<TData>>;
    patch<TData, TBody = unknown>(
        url: string,
        body?: TBody,
        options?: IApiRequestOptions
    ): Promise<IApiResponse<TData>>;
    delete<TData>(url: string, options?: IApiRequestOptions): Promise<IApiResponse<TData>>;
}
