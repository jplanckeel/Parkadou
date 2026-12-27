-- Historique des attentes, pour la future base PostgreSQL.
-- Import : voir le README.
CREATE TABLE IF NOT EXISTS wait_times (
    observed_at          timestamptz NOT NULL,
    park                 text        NOT NULL,
    entity_id            text        NOT NULL,
    name                 text        NOT NULL,
    status               text        NOT NULL,
    wait_minutes         integer     CHECK (wait_minutes >= 0),
    single_rider_minutes integer     CHECK (single_rider_minutes >= 0),
    PRIMARY KEY (park, entity_id, observed_at)
);
CREATE INDEX IF NOT EXISTS wait_times_park_time ON wait_times (park, observed_at);
