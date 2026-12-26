export type MonitorStatus = 'changed' | 'no_changes' | 'error';

export type BackendCrawlStatus = 'CHANGE_DETECTED' | 'NO_CHANGES' | 'ERROR';

export interface IWebWatchWebsiteDto {
    id: string;
    label: string;
    URL: string;
    isPaused: boolean;
    lastRun: string | null;
    lastSeen: string | null;
    status: BackendCrawlStatus | null;
}

export interface IWebWatchMutationRequest {
    label: string;
    URL: string;
}

export interface IMonitorRecord {
    id: string;
    label: string;
    url: string;
    status: MonitorStatus;
    lastRun: string | null;
    lastSeen: string | null;
    lastChecked: string;
    paused: boolean;
}

export interface IMonitorPayload {
    label: string;
    url: string;
}

export interface IWebWatchService {
    fetchMonitors(): Promise<IMonitorRecord[]>;
    createMonitor(payload: IMonitorPayload): Promise<void>;
    updateMonitor(id: string, payload: IMonitorPayload): Promise<void>;
    deleteMonitor(id: string): Promise<void>;
    markMonitorSeen(id: string): Promise<void>;
    pauseMonitor(id: string): Promise<void>;
    resumeMonitor(id: string): Promise<void>;
}
