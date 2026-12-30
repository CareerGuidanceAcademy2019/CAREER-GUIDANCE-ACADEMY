-- 0031_restore_admin_mock_test_drive_link.sql
-- Restore SELECT on mock_tests.drive_link for authenticated so Admin Draft test listing
-- (MOCK_TEST_META_COLS) works cleanly while keeping mock_tests.questions JSONB revoked.
GRANT SELECT (drive_link) ON public.mock_tests TO authenticated;
