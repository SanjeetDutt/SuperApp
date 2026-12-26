import { HttpApiGateway, HttpWebWatchService, type IWebWatchService } from '@superapp/integration';

const apiBaseUrl = import.meta.env.VITE_API_BASE_URL?.trim() ?? '';

export const webWatchService: IWebWatchService = new HttpWebWatchService(
    new HttpApiGateway(apiBaseUrl)
);
