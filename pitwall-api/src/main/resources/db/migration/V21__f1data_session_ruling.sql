-- #192: the owner's ruling on a race or sprint, which the F1 feed does not carry.
-- NORMAL: full points. HALF_POINTS: ended early (partial distance), all points halved.
-- CANCELLED: did not take place; predictions are kept and scored 0, marked cancelled.
ALTER TABLE sessions ADD COLUMN ruling VARCHAR(20) NOT NULL DEFAULT 'NORMAL'
    CHECK (ruling IN ('NORMAL', 'HALF_POINTS', 'CANCELLED'));
