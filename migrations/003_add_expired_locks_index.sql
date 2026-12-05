CREATE INDEX idx_deliveries_expired_locks
ON deliveries (locked_until)
WHERE status = 'in_flight';