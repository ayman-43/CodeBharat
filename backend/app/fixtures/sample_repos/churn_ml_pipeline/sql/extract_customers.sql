SELECT
    c.customer_id,
    c.tenure_months,
    c.monthly_charges,
    c.contract_type,
    COUNT(t.ticket_id) AS support_tickets_90d,
    COALESCE(SUM(u.session_minutes), 0) AS active_minutes_90d,
    c.churned
FROM customers c
LEFT JOIN support_tickets t
    ON c.customer_id = t.customer_id AND t.created_at >= CURRENT_DATE - INTERVAL '90 days'
LEFT JOIN usage_logs u
    ON c.customer_id = u.customer_id AND u.log_date >= CURRENT_DATE - INTERVAL '90 days'
GROUP BY c.customer_id, c.tenure_months, c.monthly_charges, c.contract_type, c.churned;
