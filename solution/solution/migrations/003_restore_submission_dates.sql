WITH first_events AS (
    SELECT DISTINCT ON (request_id) request_id, status, changed_at
    FROM status_event
    ORDER BY request_id, id
)
UPDATE request AS r
SET submitted_at = first_events.changed_at
FROM first_events
WHERE r.id = first_events.request_id
    AND r.request_type = 'application'
    AND first_events.status = 'in_review'
    AND r.submitted_at > first_events.changed_at;
