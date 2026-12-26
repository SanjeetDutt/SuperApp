export { ApiError } from './contracts/IApiGateway';
export type {
    IApiErrorResponse,
    IApiGateway,
    IApiRequestOptions,
    IApiResponse,
    IFieldErrorDetail,
    IOperationStateResponse,
} from './contracts/IApiGateway';
export type { IAuthProvider, IAuthSession } from './contracts/IAuthProvider';
export type { IStorageAdapter } from './contracts/IStorageAdapter';
export type {
    BackendCrawlStatus,
    IMonitorPayload,
    IMonitorRecord,
    IWebWatchMutationRequest,
    IWebWatchService,
    IWebWatchWebsiteDto,
    MonitorStatus,
} from './contracts/IWebWatchService';

export { HttpApiGateway, parseApiError } from './adapters/HttpApiGateway';
export { HttpWebWatchService } from './adapters/HttpWebWatchService';
export {
    formatRelativeTime,
    mapCrawlStatus,
    mapMonitorPayloadToRequest,
    mapWebsiteDtoToMonitor,
} from './adapters/webwatchMapper';
export { LocalAuthProvider } from './adapters/LocalAuthProvider';
export { LocalStorageAdapter } from './adapters/LocalStorageAdapter';
export { LocalWebWatchService, SEEDED_MONITORS } from './adapters/LocalWebWatchService';
