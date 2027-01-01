CREATE TABLE reviews (
  id TEXT PRIMARY KEY,
  docs TEXT NOT NULL,
  goal TEXT NOT NULL,
  created INTEGER NOT NULL,
  changed INTEGER NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('requested','confirmed','declined','cancelled','delivered','accepted','receipt_received','paid')),
  report TEXT,
  tx TEXT
);
CREATE UNIQUE INDEX confirmed_payment ON reviews(tx) WHERE status='paid';
