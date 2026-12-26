# WebWatch API Integration

This document records the integration of the backend WebWatch REST API (`/api/v1/web-watch`) into **SuperApp**, aligned with:
- [Module 2 WebWatch.md](file:///d:/SuperApp/Frontend/docs/modules/Module%202%20WebWatch.md)
- [webwatch_api_integration_plan.md](file:///C:/Users/sanje/.gemini/antigravity/brain/0828cf3e-27c3-42c2-aaf8-c326cf591d52/webwatch_api_integration_plan.md)
- Backend API specs in `D:\SuperApp\Backend\docs\API\WebWatch\`

---

## 1. Summary of Changes

### `@superapp/integration`
- Extended [IApiGateway.ts](file:///d:/SuperApp/Frontend/packages/integration/src/contracts/IApiGateway.ts) with `put`, `patch` (optional body), `delete`, `IFieldErrorDetail`, `IApiErrorResponse`, `IOperationStateResponse`, and typed `ApiError`.
- Upgraded [HttpApiGateway.ts](file:///d:/SuperApp/Frontend/packages/integration/src/adapters/HttpApiGateway.ts) with optional `baseUrl` joining, conditional `Content-Type: application/json`, safe empty/non-JSON response handling, network/timeout `ApiError` wrapping, and `parseApiError`.
- Updated [IWebWatchService.ts](file:///d:/SuperApp/Frontend/packages/integration/src/contracts/IWebWatchService.ts) with `BackendCrawlStatus`, `IWebWatchWebsiteDto`, `IWebWatchMutationRequest`, `lastRun` / `lastSeen` on `IMonitorRecord`, explicit `pauseMonitor` / `resumeMonitor` methods, and `Promise<void>` write contracts.
- Added [webwatchMapper.ts](file:///d:/SuperApp/Frontend/packages/integration/src/adapters/webwatchMapper.ts) (`mapCrawlStatus`, `formatRelativeTime`, `mapWebsiteDtoToMonitor`, `mapMonitorPayloadToRequest`).
- Added [HttpWebWatchService.ts](file:///d:/SuperApp/Frontend/packages/integration/src/adapters/HttpWebWatchService.ts) wiring all 7 backend endpoints:
  - `GET /api/v1/web-watch`
  - `POST /api/v1/web-watch`
  - `PUT /api/v1/web-watch/:id`
  - `DELETE /api/v1/web-watch/:id`
  - `PATCH /api/v1/web-watch/:id/seen`
  - `PATCH /api/v1/web-watch/:id/pause`
  - `PATCH /api/v1/web-watch/:id/resume`
- Updated [LocalWebWatchService.ts](file:///d:/SuperApp/Frontend/packages/integration/src/adapters/LocalWebWatchService.ts) for contract alignment (retained for unit tests/reference only).
- Added [HttpApiGateway.test.ts](file:///d:/SuperApp/Frontend/packages/integration/src/adapters/HttpApiGateway.test.ts) and [HttpWebWatchService.test.ts](file:///d:/SuperApp/Frontend/packages/integration/src/adapters/HttpWebWatchService.test.ts).

### `@superapp/webwatch`
- Switched [webwatchService.ts](file:///d:/SuperApp/Frontend/packages/webwatch/src/services/webwatchService.ts) unconditionally to `HttpWebWatchService` using `VITE_API_BASE_URL` (empty by default for same-origin/proxy).
- Added [vite-env.d.ts](file:///d:/SuperApp/Frontend/packages/webwatch/src/types/vite-env.d.ts) typing `ImportMetaEnv`.
- Updated [webwatch.slice.ts](file:///d:/SuperApp/Frontend/packages/webwatch/src/store/webwatch.slice.ts):
  - Empty initial `monitors: []` state (no hardcoded seed data at runtime).
  - Re-fetches `GET /api/v1/web-watch` after every successful write (`create`, `update`, `delete`, `markMonitorSeen`, `pause`, `resume`).
  - Tracks `isSubmitting`, `pendingIds`, and typed `IWebWatchThunkError` payloads (`message` + `fieldErrors`).
- Updated [WebWatchView.tsx](file:///d:/SuperApp/Frontend/packages/webwatch/src/components/WebWatchView/WebWatchView.tsx), [MonitorList.tsx](file:///d:/SuperApp/Frontend/packages/webwatch/src/components/MonitorList/MonitorList.tsx), [MonitorRow.tsx](file:///d:/SuperApp/Frontend/packages/webwatch/src/components/MonitorRow/MonitorRow.tsx), and [WatchFormModal.tsx](file:///d:/SuperApp/Frontend/packages/webwatch/src/components/WatchFormModal/WatchFormModal.tsx):
  - Added loading skeleton, fetch error banner with **Retry**, server error feedback inside the Add/Edit modal, submitting/pending disabled states, and `"Never checked"` display for `lastRun: null`.
  - **Reset & Recheck** and **Next Check (Manual Cron Trigger)** show `"This feature is not implemented yet."` toast without calling any API.

### `@superapp/application`
- Added `/api` Vite dev proxy targeting `VITE_DEV_PROXY_TARGET ?? 'http://localhost:8080'` and Workbox `NetworkFirst` runtime caching for `/api/v1/web-watch` in [vite.config.ts](file:///d:/SuperApp/Frontend/packages/application/vite.config.ts).
- Added [.env.example](file:///d:/SuperApp/Frontend/packages/application/.env.example) documenting `VITE_API_BASE_URL` and `VITE_DEV_PROXY_TARGET`.
- Dispatched `fetchMonitorsThunk()` on mount in [AppShell.tsx](file:///d:/SuperApp/Frontend/packages/application/src/shell/components/AppShell/AppShell.tsx) so the launcher WebWatch alert badge stays live on `/`.
- Included `../webwatch/src/types/vite-env.d.ts` in [tsconfig.json](file:///d:/SuperApp/Frontend/packages/application/tsconfig.json).

---

## 2. Environment Fix Note
- Relinked the 5 stale Windows directory junctions in `node_modules/@superapp/` from `D:\Technology-Stack\Antigravity\SuperApp\packages\*` to `D:\SuperApp\Frontend\packages\*` so workspace TypeScript resolution succeeds cleanly.

---

## 3. Verification
- `npm run format:check` — passed
- `npm run typecheck` — passed across all 5 packages
- `npm run lint` — passed across all 5 packages (`--max-warnings=0`)
- `npm run stylelint` — passed
- `npm test` — passed across all 5 packages (20 test files, 30 tests)
- `npm run build` — passed across all 5 packages
