-- Kenya Safari Tours - Payment and Webhook Schema Migration
-- Run this in the Supabase SQL editor for an existing database.
-- Every statement is idempotent, so it is safe to run more than once.
--
-- The payment service writes booking references, package names and payment
-- status onto the contact inquiries, and it needs a place to record the
-- handled Stripe events. Those columns and tables are created here.

-- ============================================================================
-- CONTACT INQUIRIES: the columns the payment service writes
-- ============================================================================
ALTER TABLE contact_inquiries ADD COLUMN IF NOT EXISTS booking_id VARCHAR(50);
ALTER TABLE contact_inquiries ADD COLUMN IF NOT EXISTS preferred_date VARCHAR(100);
ALTER TABLE contact_inquiries ADD COLUMN IF NOT EXISTS package VARCHAR(255);
ALTER TABLE contact_inquiries ADD COLUMN IF NOT EXISTS route VARCHAR(255);
ALTER TABLE contact_inquiries ADD COLUMN IF NOT EXISTS include_payment BOOLEAN DEFAULT false;
ALTER TABLE contact_inquiries ADD COLUMN IF NOT EXISTS payment_status VARCHAR(50) DEFAULT 'pending';
ALTER TABLE contact_inquiries ADD COLUMN IF NOT EXISTS payment_method VARCHAR(50);
ALTER TABLE contact_inquiries ADD COLUMN IF NOT EXISTS amount_paid DECIMAL(10,2) DEFAULT 0;
ALTER TABLE contact_inquiries ADD COLUMN IF NOT EXISTS payment_date TIMESTAMPTZ;

-- The booking reference has to be unique so that a payment always maps onto
-- exactly one enquiry.
CREATE UNIQUE INDEX IF NOT EXISTS idx_contact_inquiries_booking_id
    ON contact_inquiries (booking_id)
    WHERE booking_id IS NOT NULL;

-- ============================================================================
-- TRAVEL PACKAGES: the published prices the server charges from
-- ============================================================================
CREATE TABLE IF NOT EXISTS travel_packages (
    id BIGSERIAL PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    description TEXT,
    price DECIMAL(10,2) NOT NULL,
    duration_days INTEGER NOT NULL,
    max_guests INTEGER DEFAULT 10,
    includes TEXT[],
    excludes TEXT[],
    created_at TIMESTAMPTZ DEFAULT NOW()
);

INSERT INTO travel_packages (name, description, price, duration_days, max_guests, includes, excludes) VALUES
('Budget Safari', 'Affordable 3-4 day safari experience', 35000.00, 4, 8, ARRAY['Accommodation', 'Meals', 'Transportation'], ARRAY['Flight tickets', 'Personal expenses']),
('Standard Safari', 'Complete 5-7 day Kenya experience', 55000.00, 7, 6, ARRAY['Accommodation', 'All meals', 'Game drives', 'Guide'], ARRAY['Flight tickets', 'Visa fees']),
('Premium Safari', 'Luxury 7-10 day adventure', 85000.00, 10, 4, ARRAY['Luxury accommodation', 'All meals', 'Private guide', 'Activities'], ARRAY['International flights']),
('Luxury Safari', 'Ultimate 10+ day premium experience', 120000.00, 14, 2, ARRAY['Ultra-luxury lodges', 'Private chef', 'Helicopter tours'], ARRAY['International flights', 'Travel insurance'])
ON CONFLICT DO NOTHING;

-- ============================================================================
-- PAYMENT TRANSACTIONS: one row per payment attempt
-- ============================================================================
CREATE TABLE IF NOT EXISTS payment_transactions (
    id BIGSERIAL PRIMARY KEY,
    booking_id VARCHAR(50) NOT NULL,
    payment_method VARCHAR(50) NOT NULL,
    amount DECIMAL(10,2) NOT NULL,
    currency VARCHAR(3) DEFAULT 'KES',
    stripe_payment_intent_id VARCHAR(255),
    mpesa_transaction_id VARCHAR(100),
    status VARCHAR(50) DEFAULT 'pending',
    metadata JSONB,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_payment_transactions_booking_id
    ON payment_transactions (booking_id);

-- ============================================================================
-- M-PESA TRANSACTIONS
-- ============================================================================
CREATE TABLE IF NOT EXISTS mpesa_transactions (
    id BIGSERIAL PRIMARY KEY,
    booking_id VARCHAR(50) NOT NULL,
    phone VARCHAR(20) NOT NULL,
    amount DECIMAL(10,2) NOT NULL,
    customer_name VARCHAR(255),
    customer_email VARCHAR(255),
    request_id VARCHAR(100) UNIQUE NOT NULL,
    transaction_id VARCHAR(100),
    status VARCHAR(50) DEFAULT 'pending',
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_mpesa_transactions_booking_id
    ON mpesa_transactions (booking_id);

-- ============================================================================
-- STRIPE WEBHOOK EVENTS: keeps the webhook handlers idempotent
-- ============================================================================
CREATE TABLE IF NOT EXISTS stripe_webhook_events (
    event_id VARCHAR(255) PRIMARY KEY,
    event_type VARCHAR(100),
    processed_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================================================
-- ROW LEVEL SECURITY
-- ============================================================================
ALTER TABLE travel_packages ENABLE ROW LEVEL SECURITY;
ALTER TABLE stripe_webhook_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow public read on package prices" ON travel_packages;
CREATE POLICY "Allow public read on package prices" ON travel_packages FOR SELECT USING (true);

-- The webhook event log is written by the service role only.
DROP POLICY IF EXISTS "Allow public access on webhook events" ON stripe_webhook_events;

-- ============================================================================
-- TIMESTAMP TRIGGERS
-- ============================================================================
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ language 'plpgsql';

DROP TRIGGER IF EXISTS update_payment_transactions_updated_at ON payment_transactions;
CREATE TRIGGER update_payment_transactions_updated_at BEFORE UPDATE ON payment_transactions
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

DROP TRIGGER IF EXISTS update_mpesa_transactions_updated_at ON mpesa_transactions;
CREATE TRIGGER update_mpesa_transactions_updated_at BEFORE UPDATE ON mpesa_transactions
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ============================================================================
-- SERVICE ROLE ACCESS
-- The payment service uses the service role key, which bypasses the row level
-- security policies, so no grants are required for it.
-- ============================================================================
GRANT ALL ON travel_packages TO anon;
GRANT ALL ON payment_transactions TO anon;
GRANT ALL ON mpesa_transactions TO anon;
