import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, Icon, PageContainer, SkeletonLoader, StickyTopBar } from '@superapp/common';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import {
    createMonitorThunk,
    deleteMonitorThunk,
    fetchMonitorsThunk,
    markMonitorSeenThunk,
    pauseMonitorThunk,
    resumeMonitorThunk,
    setActiveFilter,
    setMonitorSearchQuery,
    tickCountdown,
    updateMonitorThunk,
    type IWebWatchThunkError,
} from '../../store/webwatch.slice';
import type { IMonitorPayload, IMonitorRecord } from '../../types/webwatch.types';
import { KpiSummaryCard } from '../KpiSummaryCard';
import styles from './WebWatchView.module.less';

const LazyMonitorList = lazy(() => import('../MonitorList/MonitorList'));
const LazyWatchFormModal = lazy(() => import('../WatchFormModal/WatchFormModal'));

const NOT_IMPLEMENTED_MESSAGE = 'This feature is not implemented yet.';

function formatThunkErrorMessage(error: unknown, fallback: string): string {
    if (typeof error === 'object' && error !== null && 'message' in error) {
        const candidate = error as IWebWatchThunkError;
        if (Array.isArray(candidate.fieldErrors) && candidate.fieldErrors.length > 0) {
            return candidate.fieldErrors.map((detail) => detail.message).join(' ');
        }
        if (typeof candidate.message === 'string' && candidate.message.length > 0) {
            return candidate.message;
        }
    }
    if (error instanceof Error && error.message.length > 0) {
        return error.message;
    }
    return fallback;
}

export interface WebWatchViewProps {
    isDark: boolean;
    onToggleTheme: () => void;
    onNotify: (message: string, icon?: string, position?: 'bottom-right' | 'bottom-left') => void;
    onNavigateBack?: () => void;
}

export const WebWatchView = ({
    isDark,
    onToggleTheme,
    onNotify,
    onNavigateBack,
}: WebWatchViewProps) => {
    const dispatch = useAppDispatch();
    const navigate = useNavigate();
    const {
        monitors,
        activeFilter,
        searchQuery,
        secondsRemaining,
        loading,
        isSubmitting,
        pendingIds,
        error,
    } = useAppSelector((state) => state.webwatch);

    const [isFormOpen, setIsFormOpen] = useState(false);
    const [editingMonitor, setEditingMonitor] = useState<IMonitorRecord | null>(null);
    const [formServerError, setFormServerError] = useState<string | null>(null);

    useEffect(() => {
        void dispatch(fetchMonitorsThunk());
    }, [dispatch]);

    useEffect(() => {
        const timer = window.setInterval(() => {
            dispatch(tickCountdown());
        }, 1000);
        return () => window.clearInterval(timer);
    }, [dispatch]);

    const kpis = useMemo(() => {
        const activeCount = monitors.filter((m) => !m.paused).length;
        const changesCount = monitors.filter((m) => m.status === 'changed').length;
        const errorCount = monitors.filter((m) => m.status === 'error').length;
        return { activeCount, changesCount, errorCount };
    }, [monitors]);

    const filteredMonitors = useMemo(() => {
        const query = searchQuery.trim().toLowerCase();
        return monitors.filter((item) => {
            const matchesFilter = activeFilter === 'all' || item.status === activeFilter;
            const matchesSearch =
                !query ||
                item.label.toLowerCase().includes(query) ||
                item.url.toLowerCase().includes(query);
            return matchesFilter && matchesSearch;
        });
    }, [monitors, activeFilter, searchQuery]);

    const handleBack = () => {
        if (onNavigateBack) {
            onNavigateBack();
        } else {
            navigate('/');
        }
    };

    const handleCloseForm = () => {
        setIsFormOpen(false);
        setEditingMonitor(null);
        setFormServerError(null);
    };

    const handleSaveMonitor = async (payload: IMonitorPayload, editingId: string | null) => {
        setFormServerError(null);
        try {
            if (editingId) {
                await dispatch(updateMonitorThunk({ id: editingId, payload })).unwrap();
                onNotify(`Updated ${payload.label.trim()}`, 'info', 'bottom-left');
            } else {
                await dispatch(createMonitorThunk(payload)).unwrap();
                onNotify(`Added ${payload.label.trim()}`, 'info', 'bottom-left');
            }
            handleCloseForm();
        } catch (err) {
            setFormServerError(formatThunkErrorMessage(err, 'Unable to save website monitor.'));
        }
    };

    const handleMarkSeen = async (id: string) => {
        const target = monitors.find((m) => m.id === id);
        try {
            await dispatch(markMonitorSeenThunk(id)).unwrap();
            if (target) {
                onNotify(`Marked ${target.label} as seen`, 'info', 'bottom-left');
            }
        } catch (err) {
            onNotify(
                formatThunkErrorMessage(err, 'Failed to mark monitor as seen.'),
                'error',
                'bottom-left'
            );
        }
    };

    const handleTogglePause = async (id: string) => {
        const target = monitors.find((m) => m.id === id);
        if (!target) return;
        try {
            if (target.paused) {
                await dispatch(resumeMonitorThunk(id)).unwrap();
                onNotify(`Resumed ${target.label}`, 'info', 'bottom-left');
            } else {
                await dispatch(pauseMonitorThunk(id)).unwrap();
                onNotify(`Paused ${target.label}`, 'info', 'bottom-left');
            }
        } catch (err) {
            onNotify(
                formatThunkErrorMessage(
                    err,
                    `Failed to ${target.paused ? 'resume' : 'pause'} monitor.`
                ),
                'error',
                'bottom-left'
            );
        }
    };

    const handleDelete = async (id: string) => {
        const target = monitors.find((m) => m.id === id);
        try {
            await dispatch(deleteMonitorThunk(id)).unwrap();
            if (target) {
                onNotify(`Removed ${target.label}`, 'info', 'bottom-left');
            }
        } catch (err) {
            onNotify(
                formatThunkErrorMessage(err, 'Failed to delete monitor.'),
                'error',
                'bottom-left'
            );
        }
    };

    const handleFutureFeatureClick = () => {
        onNotify(NOT_IMPLEMENTED_MESSAGE, 'info', 'bottom-left');
    };

    return (
        <div className={styles.page}>
            <StickyTopBar
                title="WebWatch"
                icon="monitoring"
                onBack={handleBack}
                wide
                isDark={isDark}
                onToggleTheme={onToggleTheme}
            />

            <PageContainer wide fabClearance>
                <section aria-label="WebWatch header" className={styles.headingBlock}>
                    <h1 className={styles.title}>WebWatch Monitors</h1>
                    <p className={styles.subtitle}>
                        Scheduled URL change tracker with automated cron checks and diff history
                    </p>
                </section>

                <KpiSummaryCard
                    activeCount={kpis.activeCount}
                    changesCount={kpis.changesCount}
                    errorCount={kpis.errorCount}
                    secondsRemaining={secondsRemaining}
                    activeFilter={activeFilter}
                    searchQuery={searchQuery}
                    onFilterChange={(filter) => dispatch(setActiveFilter(filter))}
                    onSearchChange={(query) => dispatch(setMonitorSearchQuery(query))}
                    onOpenCronModal={handleFutureFeatureClick}
                />

                {error && (
                    <div role="alert" className={styles.errorBanner}>
                        <div className={styles.errorMessage}>
                            <Icon name="error" size="md" />
                            <span>{error}</span>
                        </div>
                        <Button
                            variant="secondary"
                            onClick={() => {
                                void dispatch(fetchMonitorsThunk());
                            }}
                        >
                            Retry
                        </Button>
                    </div>
                )}

                {loading && monitors.length === 0 ? (
                    <SkeletonLoader variant="webwatch" label="Loading monitors" />
                ) : (
                    <Suspense
                        fallback={<SkeletonLoader variant="webwatch" label="Loading monitors" />}
                    >
                        <LazyMonitorList
                            monitors={filteredMonitors}
                            pendingIds={pendingIds}
                            onMarkSeen={(id) => {
                                void handleMarkSeen(id);
                            }}
                            onRequestReset={() => handleFutureFeatureClick()}
                            onTogglePause={(id) => {
                                void handleTogglePause(id);
                            }}
                            onEdit={(monitor) => {
                                setFormServerError(null);
                                setEditingMonitor(monitor);
                                setIsFormOpen(true);
                            }}
                            onDelete={(id) => {
                                void handleDelete(id);
                            }}
                        />
                    </Suspense>
                )}
            </PageContainer>

            <button
                type="button"
                onClick={() => {
                    setFormServerError(null);
                    setEditingMonitor(null);
                    setIsFormOpen(true);
                }}
                className={styles.fab}
            >
                <Icon name="add" size="lg" />
                <span>Add Website</span>
            </button>

            <Suspense fallback={null}>
                {isFormOpen && (
                    <LazyWatchFormModal
                        isOpen={isFormOpen}
                        editingMonitor={editingMonitor}
                        existingMonitors={monitors}
                        secondsRemaining={secondsRemaining}
                        isSubmitting={isSubmitting}
                        serverError={formServerError}
                        onClose={handleCloseForm}
                        onSave={(payload, editingId) => {
                            void handleSaveMonitor(payload, editingId);
                        }}
                    />
                )}
            </Suspense>
        </div>
    );
};

export default WebWatchView;
