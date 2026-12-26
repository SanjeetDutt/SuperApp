import { createAsyncThunk, createSlice, type PayloadAction } from '@reduxjs/toolkit';
import { ApiError, type IFieldErrorDetail } from '@superapp/integration';
import { webWatchService } from '../services/webwatchService';
import type { IMonitorPayload, IMonitorRecord, KpiFilter } from '../types/webwatch.types';

export const CRON_CYCLE_SECONDS = 300;

export interface IWebWatchThunkError {
    message: string;
    fieldErrors: IFieldErrorDetail[];
}

export interface WebWatchState {
    monitors: IMonitorRecord[];
    activeFilter: KpiFilter;
    searchQuery: string;
    secondsRemaining: number;
    loading: boolean;
    isSubmitting: boolean;
    pendingIds: string[];
    error: string | null;
}

export const initialWebWatchState: WebWatchState = {
    monitors: [],
    activeFilter: 'all',
    searchQuery: '',
    secondsRemaining: 134,
    loading: false,
    isSubmitting: false,
    pendingIds: [],
    error: null,
};

function toThunkError(error: unknown, fallbackMessage: string): IWebWatchThunkError {
    if (error instanceof ApiError) {
        return {
            message: error.message || fallbackMessage,
            fieldErrors: error.fieldErrors,
        };
    }
    if (error instanceof Error) {
        return {
            message: error.message || fallbackMessage,
            fieldErrors: [],
        };
    }
    return {
        message: fallbackMessage,
        fieldErrors: [],
    };
}

function addPendingId(pendingIds: string[], id: string): string[] {
    return pendingIds.includes(id) ? pendingIds : [...pendingIds, id];
}

function removePendingId(pendingIds: string[], id: string): string[] {
    return pendingIds.filter((item) => item !== id);
}

export const fetchMonitorsThunk = createAsyncThunk<
    IMonitorRecord[],
    undefined,
    { rejectValue: IWebWatchThunkError }
>('webwatch/fetchMonitors', async (_, { rejectWithValue }) => {
    try {
        return await webWatchService.fetchMonitors();
    } catch (error) {
        return rejectWithValue(toThunkError(error, 'Failed to load monitors.'));
    }
});

export const createMonitorThunk = createAsyncThunk<
    IMonitorRecord[],
    IMonitorPayload,
    { rejectValue: IWebWatchThunkError }
>('webwatch/createMonitor', async (payload, { rejectWithValue }) => {
    try {
        await webWatchService.createMonitor(payload);
        return await webWatchService.fetchMonitors();
    } catch (error) {
        return rejectWithValue(toThunkError(error, 'Failed to add website monitor.'));
    }
});

export const updateMonitorThunk = createAsyncThunk<
    IMonitorRecord[],
    { id: string; payload: IMonitorPayload },
    { rejectValue: IWebWatchThunkError }
>('webwatch/updateMonitor', async ({ id, payload }, { rejectWithValue }) => {
    try {
        await webWatchService.updateMonitor(id, payload);
        return await webWatchService.fetchMonitors();
    } catch (error) {
        return rejectWithValue(toThunkError(error, 'Failed to update website monitor.'));
    }
});

export const deleteMonitorThunk = createAsyncThunk<
    IMonitorRecord[],
    string,
    { rejectValue: IWebWatchThunkError }
>('webwatch/deleteMonitor', async (id, { rejectWithValue }) => {
    try {
        await webWatchService.deleteMonitor(id);
        return await webWatchService.fetchMonitors();
    } catch (error) {
        return rejectWithValue(toThunkError(error, 'Failed to delete website monitor.'));
    }
});

export const markMonitorSeenThunk = createAsyncThunk<
    IMonitorRecord[],
    string,
    { rejectValue: IWebWatchThunkError }
>('webwatch/markMonitorSeen', async (id, { rejectWithValue }) => {
    try {
        await webWatchService.markMonitorSeen(id);
        return await webWatchService.fetchMonitors();
    } catch (error) {
        return rejectWithValue(toThunkError(error, 'Failed to mark monitor as seen.'));
    }
});

export const pauseMonitorThunk = createAsyncThunk<
    IMonitorRecord[],
    string,
    { rejectValue: IWebWatchThunkError }
>('webwatch/pauseMonitor', async (id, { rejectWithValue }) => {
    try {
        await webWatchService.pauseMonitor(id);
        return await webWatchService.fetchMonitors();
    } catch (error) {
        return rejectWithValue(toThunkError(error, 'Failed to pause monitor.'));
    }
});

export const resumeMonitorThunk = createAsyncThunk<
    IMonitorRecord[],
    string,
    { rejectValue: IWebWatchThunkError }
>('webwatch/resumeMonitor', async (id, { rejectWithValue }) => {
    try {
        await webWatchService.resumeMonitor(id);
        return await webWatchService.fetchMonitors();
    } catch (error) {
        return rejectWithValue(toThunkError(error, 'Failed to resume monitor.'));
    }
});

export const webWatchSlice = createSlice({
    name: 'webwatch',
    initialState: initialWebWatchState,
    reducers: {
        setActiveFilter(state, action: PayloadAction<KpiFilter>) {
            state.activeFilter = action.payload;
        },
        setMonitorSearchQuery(state, action: PayloadAction<string>) {
            state.searchQuery = action.payload;
        },
        tickCountdown(state) {
            state.secondsRemaining =
                state.secondsRemaining > 0 ? state.secondsRemaining - 1 : CRON_CYCLE_SECONDS;
        },
        clearWebWatchError(state) {
            state.error = null;
        },
    },
    extraReducers: (builder) => {
        builder
            .addCase(fetchMonitorsThunk.pending, (state) => {
                state.loading = true;
                state.error = null;
            })
            .addCase(fetchMonitorsThunk.fulfilled, (state, action) => {
                state.loading = false;
                state.monitors = action.payload;
            })
            .addCase(fetchMonitorsThunk.rejected, (state, action) => {
                state.loading = false;
                state.error =
                    action.payload?.message ?? action.error.message ?? 'Failed to load monitors.';
            })
            .addCase(createMonitorThunk.pending, (state) => {
                state.isSubmitting = true;
            })
            .addCase(createMonitorThunk.fulfilled, (state, action) => {
                state.isSubmitting = false;
                state.monitors = action.payload;
                state.error = null;
            })
            .addCase(createMonitorThunk.rejected, (state) => {
                state.isSubmitting = false;
            })
            .addCase(updateMonitorThunk.pending, (state) => {
                state.isSubmitting = true;
            })
            .addCase(updateMonitorThunk.fulfilled, (state, action) => {
                state.isSubmitting = false;
                state.monitors = action.payload;
                state.error = null;
            })
            .addCase(updateMonitorThunk.rejected, (state) => {
                state.isSubmitting = false;
            })
            .addCase(deleteMonitorThunk.pending, (state, action) => {
                state.pendingIds = addPendingId(state.pendingIds, action.meta.arg);
            })
            .addCase(deleteMonitorThunk.fulfilled, (state, action) => {
                state.pendingIds = removePendingId(state.pendingIds, action.meta.arg);
                state.monitors = action.payload;
                state.error = null;
            })
            .addCase(deleteMonitorThunk.rejected, (state, action) => {
                state.pendingIds = removePendingId(state.pendingIds, action.meta.arg);
            })
            .addCase(markMonitorSeenThunk.pending, (state, action) => {
                state.pendingIds = addPendingId(state.pendingIds, action.meta.arg);
            })
            .addCase(markMonitorSeenThunk.fulfilled, (state, action) => {
                state.pendingIds = removePendingId(state.pendingIds, action.meta.arg);
                state.monitors = action.payload;
                state.error = null;
            })
            .addCase(markMonitorSeenThunk.rejected, (state, action) => {
                state.pendingIds = removePendingId(state.pendingIds, action.meta.arg);
            })
            .addCase(pauseMonitorThunk.pending, (state, action) => {
                state.pendingIds = addPendingId(state.pendingIds, action.meta.arg);
            })
            .addCase(pauseMonitorThunk.fulfilled, (state, action) => {
                state.pendingIds = removePendingId(state.pendingIds, action.meta.arg);
                state.monitors = action.payload;
                state.error = null;
            })
            .addCase(pauseMonitorThunk.rejected, (state, action) => {
                state.pendingIds = removePendingId(state.pendingIds, action.meta.arg);
            })
            .addCase(resumeMonitorThunk.pending, (state, action) => {
                state.pendingIds = addPendingId(state.pendingIds, action.meta.arg);
            })
            .addCase(resumeMonitorThunk.fulfilled, (state, action) => {
                state.pendingIds = removePendingId(state.pendingIds, action.meta.arg);
                state.monitors = action.payload;
                state.error = null;
            })
            .addCase(resumeMonitorThunk.rejected, (state, action) => {
                state.pendingIds = removePendingId(state.pendingIds, action.meta.arg);
            });
    },
});

export const { clearWebWatchError, setActiveFilter, setMonitorSearchQuery, tickCountdown } =
    webWatchSlice.actions;

export const selectChangesDetectedCount = (state: { webwatch: WebWatchState }): number =>
    state.webwatch.monitors.filter((m) => m.status === 'changed').length;

export const webWatchReducer = webWatchSlice.reducer;
