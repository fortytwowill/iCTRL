-- Sessions keep a SHA-256 of the token from now on (server/src/auth/session-storage.ts).
-- Stop the old app before migrating: it would not find the hashed rows.
UPDATE "session" SET "token" = encode(sha256(convert_to("token", 'UTF8')), 'hex')
WHERE "token" !~ '^[0-9a-f]{64}$';
