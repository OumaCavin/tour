-- Kenya Safari Tours Database Setup
-- Additional tables for M-PESA and payment processing

-- M-PESA Transactions Table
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

-- Payment Transactions Table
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

-- Booking Payments Table
CREATE TABLE IF NOT EXISTS booking_payments (
    id BIGSERIAL PRIMARY KEY,
    booking_id VARCHAR(50) UNIQUE NOT NULL,
    total_amount DECIMAL(10,2) NOT NULL,
    amount_paid DECIMAL(10,2) DEFAULT 0,
    payment_status VARCHAR(50) DEFAULT 'pending',
    payment_method VARCHAR(50),
    currency VARCHAR(3) DEFAULT 'KES',
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Newsletter Subscriptions
CREATE TABLE IF NOT EXISTS newsletter_subscriptions (
    id BIGSERIAL PRIMARY KEY,
    email VARCHAR(255) UNIQUE NOT NULL,
    name VARCHAR(255),
    status VARCHAR(50) DEFAULT 'active',
    subscribed_at TIMESTAMPTZ DEFAULT NOW(),
    unsubscribed_at TIMESTAMPTZ
);

-- Travel Packages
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

-- Insert sample packages
INSERT INTO travel_packages (name, description, price, duration_days, max_guests, includes, excludes) VALUES
('Budget Safari', 'Affordable 3-4 day safari experience', 35000.00, 4, 8, ARRAY['Accommodation', 'Meals', 'Transportation'], ARRAY['Flight tickets', 'Personal expenses']),
('Standard Safari', 'Complete 5-7 day Kenya experience', 55000.00, 7, 6, ARRAY['Accommodation', 'All meals', 'Game drives', 'Guide'], ARRAY['Flight tickets', 'Visa fees']),
('Premium Safari', 'Luxury 7-10 day adventure', 85000.00, 10, 4, ARRAY['Luxury accommodation', 'All meals', 'Private guide', 'Activities'], ARRAY['International flights']),
('Luxury Safari', 'Ultimate 10+ day premium experience', 120000.00, 14, 2, ARRAY['Ultra-luxury lodges', 'Private chef', 'Helicopter tours'], ARRAY['International flights', 'Travel insurance']);

-- Create indexes for better performance
CREATE INDEX IF NOT EXISTS idx_mpesa_transactions_booking_id ON mpesa_transactions(booking_id);
CREATE INDEX IF NOT EXISTS idx_payment_transactions_booking_id ON payment_transactions(booking_id);
CREATE INDEX IF NOT EXISTS idx_booking_payments_booking_id ON booking_payments(booking_id);
CREATE INDEX IF NOT EXISTS idx_contact_inquiries_booking_id ON contact_inquiries(booking_id);
CREATE INDEX IF NOT EXISTS idx_contact_inquiries_email ON contact_inquiries(email);

-- Enable Row Level Security
ALTER TABLE mpesa_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE payment_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE booking_payments ENABLE ROW LEVEL SECURITY;

-- Create policies for public access (adjust based on your needs)
CREATE POLICY "Allow public read on payment data" ON payment_transactions FOR SELECT USING (true);
CREATE POLICY "Allow public insert on payment data" ON payment_transactions FOR INSERT WITH CHECK (true);

-- Create function to update timestamps
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ language 'plpgsql';

-- Create triggers for updated_at
CREATE TRIGGER update_mpesa_transactions_updated_at BEFORE UPDATE ON mpesa_transactions FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_payment_transactions_updated_at BEFORE UPDATE ON payment_transactions FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_booking_payments_updated_at BEFORE UPDATE ON booking_payments FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();