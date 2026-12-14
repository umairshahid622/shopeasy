-- ShopEasy Database Schema & Seed Data
-- Executed automatically by PostgreSQL on first container initialization

CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY,
    full_name VARCHAR(120) NOT NULL,
    email VARCHAR(160) UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS products (
    id SERIAL PRIMARY KEY,
    sku VARCHAR(40) UNIQUE NOT NULL,
    name VARCHAR(160) NOT NULL,
    category VARCHAR(80) NOT NULL,
    description TEXT NOT NULL,
    price NUMERIC(10, 2) NOT NULL CHECK (price >= 0),
    stock INTEGER NOT NULL DEFAULT 0 CHECK (stock >= 0),
    badge VARCHAR(40),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS orders (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    status VARCHAR(32) NOT NULL DEFAULT 'CONFIRMED',
    total_amount NUMERIC(10, 2) NOT NULL CHECK (total_amount >= 0),
    shipping_address TEXT NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS order_items (
    id SERIAL PRIMARY KEY,
    order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    product_id INTEGER NOT NULL REFERENCES products(id),
    product_name VARCHAR(160) NOT NULL,
    quantity INTEGER NOT NULL CHECK (quantity > 0),
    unit_price NUMERIC(10, 2) NOT NULL CHECK (unit_price >= 0)
);

CREATE INDEX IF NOT EXISTS idx_products_category ON products(category);
CREATE INDEX IF NOT EXISTS idx_orders_user_id ON orders(user_id);
CREATE INDEX IF NOT EXISTS idx_order_items_order_id ON order_items(order_id);

-- Seed initial e-commerce product catalogue (prices in PKR)
INSERT INTO products (sku, name, category, description, price, stock, badge)
VALUES
    ('SE-AUD-001', 'AeroPods Pro Wireless Earbuds', 'Audio', 'Active noise cancellation with 30-hour battery case and USB-C fast charge.', 35999.00, 85, 'Best Seller'),
    ('SE-PER-002', 'KeyForge 75% Mechanical Keyboard', 'Peripherals', 'Hot-swappable tactile switches, aluminum frame, and customizable RGB backlight.', 29500.00, 60, 'Popular'),
    ('SE-PER-003', 'GlidePro Ergonomic Wireless Mouse', 'Peripherals', 'Ultra-lightweight 58g wireless sensor with multi-device Bluetooth switching.', 15999.00, 120, NULL),
    ('SE-MON-004', 'ClarityView 27" 4K USB-C Monitor', 'Displays', 'IPS panel with 99% sRGB coverage and 65W single-cable laptop power delivery.', 94999.00, 32, 'Top Rated'),
    ('SE-ACC-005', 'VoltCore 100W GaN Fast Charger', 'Accessories', 'Compact 4-port USB-C charger capable of powering a laptop and phone together.', 13500.00, 140, 'Flash Deal'),
    ('SE-STO-006', 'SwiftDrive 1TB Portable NVMe SSD', 'Storage', 'Rugged pocket SSD delivering up to 1050 MB/s read speeds over USB 3.2.', 24999.00, 95, NULL),
    ('SE-CAM-007', 'StreamLens 4K Autofocus Webcam', 'Peripherals', 'Low-light HDR sensor with dual noise-reducing microphones and privacy shutter.', 21500.00, 74, 'New'),
    ('SE-BAG-008', 'NomadTech Weatherproof Laptop Backpack', 'Accessories', 'Padded 16-inch laptop sleeve, hidden passport pocket, and luggage strap.', 18900.00, 110, NULL),
    ('SE-AUD-009', 'StudioWave Over-Ear ANC Headphones', 'Audio', 'Plush memory foam cushions, 45-hour playback, and lossless wired mode.', 52000.00, 48, 'Premium'),
    ('SE-NET-010', 'LinkHub 8-in-1 Aluminum USB-C Dock', 'Accessories', '4K HDMI, Gigabit Ethernet, SD/TF card reader, and 100W pass-through charging.', 11999.00, 130, NULL)
ON CONFLICT (sku) DO NOTHING;
