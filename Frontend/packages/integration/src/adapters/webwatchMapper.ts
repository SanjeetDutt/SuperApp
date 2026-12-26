import type {
    BackendCrawlStatus,
    IMonitorPayload,
    IMonitorRecord,
    IWebWatchMutationRequest,
    IWebWatchWebsiteDto,
    MonitorStatus,
} from '../contracts/IWebWatchService';

const MS_PER_MINUTE = 60_000;
const MS_PER_HOUR = 3_600_000;
const MS_PER_DAY = 86_400_000;

export function mapCrawlStatus(status: BackendCrawlStatus | null): MonitorStatus {
    switch (status) {
        case 'CHANGE_DETECTED':
            return 'changed';
        case 'ERROR':
            return 'error';
        case 'NO_CHANGES':
        case null:
            return 'no_changes';
    }
}

export function formatRelativeTime(isoTimestamp: string | null, nowMs = Date.now()): string {
    if (!isoTimestamp) {
        return 'Never';
    }
    const parsedMs = Date.parse(isoTimestamp);
    if (Number.isNaN(parsedMs)) {
        return 'Never';
    }
    const diffMs = Math.max(0, nowMs - parsedMs);
    if (diffMs < MS_PER_MINUTE) {
        return 'Just now';
    }
    if (diffMs < MS_PER_HOUR) {
        return `${Math.floor(diffMs / MS_PER_MINUTE)}m ago`;
    }
    if (diffMs < MS_PER_DAY) {
        return `${Math.floor(diffMs / MS_PER_HOUR)}h ago`;
    }
    return `${Math.floor(diffMs / MS_PER_DAY)}d ago`;
}

export function mapWebsiteDtoToMonitor(
    dto: IWebWatchWebsiteDto,
    nowMs = Date.now()
): IMonitorRecord {
    return {
        id: dto.id,
        label: dto.label,
        url: dto.URL,
        status: mapCrawlStatus(dto.status),
        lastRun: dto.lastRun,
        lastSeen: dto.lastSeen,
        lastChecked: formatRelativeTime(dto.lastRun, nowMs),
        paused: dto.isPaused,
    };
}

export function mapMonitorPayloadToRequest(payload: IMonitorPayload): IWebWatchMutationRequest {
    return {
        label: payload.label.trim(),
        URL: payload.url.trim(),
    };
}
