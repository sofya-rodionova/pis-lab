INSERT INTO account (phone, role) VALUES ('+79000000011', 'officer')
ON CONFLICT (phone) DO NOTHING;
