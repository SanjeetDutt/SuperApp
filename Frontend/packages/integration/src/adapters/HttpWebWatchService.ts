import {
    ApiError,
    type IApiGateway,
    type IApiResponse,
    type IOperationStateResponse,
} from '../contracts/IApiGateway';
import type {
    IMonitorPayload,
    IMonitorRecord,
    IWebWatchService,
    IWebWatchWebsiteDto,
} from '../contracts/IWebWatchService';
import { parseApiError } from './HttpApiGateway';
import { mapMonitorPayloadToRequest, mapWebsiteDtoToMonitor } from './webwatchMapper';

const WEB_WATCH_BASE_PATH = '/api/v1/web-watch';

export class HttpWebWatchService implements IWebWatchService {
    private readonly gateway: IApiGateway;

    public constructor(gateway: IApiGateway) {
        this.gateway = gateway;
    }

    public async fetchMonitors(): Promise<IMonitorRecord[]> {
        const response = await this.gateway.get<IWebWatchWebsiteDto[]>(WEB_WATCH_BASE_PATH);
        if (!response.ok) {
            throw parseApiError(response.status, response.data, 'Failed to load monitors.');
        }
        if (!Array.isArray(response.data)) {
            throw new ApiError(
                'Unexpected response format while loading monitors.',
                response.status
            );
        }
        const nowMs = Date.now();
        return response.data.map((dto) => mapWebsiteDtoToMonitor(dto, nowMs));
    }

    public async createMonitor(payload: IMonitorPayload): Promise<void> {
        const response = await this.gateway.post<IOperationStateResponse>(
            WEB_WATCH_BASE_PATH,
            mapMonitorPayloadToRequest(payload)
        );
        this.assertStateSuccess(response, 'Failed to add website monitor.');
    }

    public async updateMonitor(id: string, payload: IMonitorPayload): Promise<void> {
        const response = await this.gateway.put<IOperationStateResponse>(
            `${WEB_WATCH_BASE_PATH}/${encodeURIComponent(id)}`,
            mapMonitorPayloadToRequest(payload)
        );
        this.assertStateSuccess(response, 'Failed to update website monitor.');
    }

    public async deleteMonitor(id: string): Promise<void> {
        const response = await this.gateway.delete<IOperationStateResponse>(
            `${WEB_WATCH_BASE_PATH}/${encodeURIComponent(id)}`
        );
        this.assertStateSuccess(response, 'Failed to delete website monitor.');
    }

    public async markMonitorSeen(id: string): Promise<void> {
        const response = await this.gateway.patch<IOperationStateResponse>(
            `${WEB_WATCH_BASE_PATH}/${encodeURIComponent(id)}/seen`
        );
        this.assertStateSuccess(response, 'Failed to mark monitor as seen.');
    }

    public async pauseMonitor(id: string): Promise<void> {
        const response = await this.gateway.patch<IOperationStateResponse>(
            `${WEB_WATCH_BASE_PATH}/${encodeURIComponent(id)}/pause`
        );
        this.assertStateSuccess(response, 'Failed to pause monitor.');
    }

    public async resumeMonitor(id: string): Promise<void> {
        const response = await this.gateway.patch<IOperationStateResponse>(
            `${WEB_WATCH_BASE_PATH}/${encodeURIComponent(id)}/resume`
        );
        this.assertStateSuccess(response, 'Failed to resume monitor.');
    }

    private assertStateSuccess(
        response: IApiResponse<IOperationStateResponse>,
        fallbackMessage: string
    ): void {
        if (!response.ok) {
            throw parseApiError(response.status, response.data, fallbackMessage);
        }
        if (response.data?.state !== true) {
            throw new ApiError(fallbackMessage, response.status);
        }
    }
}
