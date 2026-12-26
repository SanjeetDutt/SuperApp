package com.superapp.webwatch.repository;

import com.superapp.webwatch.model.Website;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

/**
 * Spring Data JPA repository for {@link Website} definitions.
 */
public interface WebsiteRepository extends JpaRepository<Website, UUID> {

    @Query(
        nativeQuery = true,
        value = """
        SELECT
            BIN_TO_UUID(w.id)   AS id,
            w.label             AS label,
            w.URL               AS url,
            w.is_paused         AS isPaused,
            MAX(ch.run_at)      AS lastRun,
            MAX(ch.seen_at)     AS lastSeen,   -- MAX ignores NULLs
            CASE
                WHEN SUM(ch.seen_at IS NULL AND ch.status = 'CHANGE_DETECTED') > 0 THEN 'CHANGE_DETECTED'
                WHEN SUM(ch.seen_at IS NULL AND ch.status = 'ERROR')           > 0 THEN 'ERROR'
                WHEN SUM(ch.seen_at IS NULL AND ch.status = 'NO_CHANGES')      > 0 THEN 'NO_CHANGES'
            END                 AS status
        FROM website w
        LEFT JOIN crawl_history ch
               ON ch.website_id = w.id
        WHERE w.deleted_at IS NULL
        GROUP BY w.id, w.label, w.URL, w.is_paused, w.created_at
        ORDER BY w.created_at DESC;
        """
    )
    List<WebsiteLatestCrawlProjection> findActiveWebsitesWithLatestCrawl(@Param("maxResults") int maxResults);

    Optional<Website> findByIdAndDeletedAtIsNull(UUID id);

    boolean existsByLabelAndDeletedAtIsNull(String label);

    boolean existsByLabelAndIdNotAndDeletedAtIsNull(String label, UUID id);
}
