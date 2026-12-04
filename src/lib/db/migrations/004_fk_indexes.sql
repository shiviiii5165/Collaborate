-- B-tree indexes on every foreign-key column that had none (Postgres never adds them itself).
-- Without one, loading a member's profile sections, inbox or blocks is a full table scan,
-- and deleting a member scans each of these tables to cascade. Found by checking
-- pg_constraint against pg_index on a schema built from 001-003.
-- Idempotent (scripts/migrate.js re-runs every file on each deploy).
CREATE INDEX IF NOT EXISTS idx_profile_education_member ON profile_education(member_id);
CREATE INDEX IF NOT EXISTS idx_profile_experience_member ON profile_experience(member_id);
CREATE INDEX IF NOT EXISTS idx_profile_projects_member ON profile_projects(member_id);
CREATE INDEX IF NOT EXISTS idx_profile_activities_member ON profile_activities(member_id);
CREATE INDEX IF NOT EXISTS idx_profile_view_ledger_target ON profile_view_ledger(target_id);
CREATE INDEX IF NOT EXISTS idx_direct_messages_sender ON direct_messages(sender_id);
CREATE INDEX IF NOT EXISTS idx_direct_messages_recipient ON direct_messages(recipient_id);
CREATE INDEX IF NOT EXISTS idx_conversations_participant_two ON conversations(participant_two);
CREATE INDEX IF NOT EXISTS idx_connection_records_recipient ON connection_records(recipient_id);
CREATE INDEX IF NOT EXISTS idx_notifications_actor ON notifications(actor_id);
CREATE INDEX IF NOT EXISTS idx_user_blocks_blocked ON user_blocks(blocked_id);
CREATE INDEX IF NOT EXISTS idx_abuse_reports_reporter ON abuse_reports(reporter_id);
CREATE INDEX IF NOT EXISTS idx_abuse_reports_reported_member ON abuse_reports(reported_member_id);
CREATE INDEX IF NOT EXISTS idx_verification_requests_member ON verification_requests(member_id);
CREATE INDEX IF NOT EXISTS idx_external_identity_mappings_member ON external_identity_mappings(member_id);
