-- Up Migration
-- The permission system is being rebuilt from scratch, so its tables, triggers
-- and functions go. No CASCADE: if anything else still depends on one of them,
-- this fails.

-- Inserting into auth.member gave the member the org's default role. With the
-- table gone it would fail every insert.
DROP TRIGGER assign_default_permission_role ON auth.member;

DROP TABLE user_permission;
DROP TABLE user_role_membership;
DROP TABLE permission_role_entry;
DROP TABLE permission_role;
DROP TABLE registered_permission;

DROP FUNCTION assign_default_permission_role();
DROP FUNCTION permission_role_guard();
DROP FUNCTION up_member_user_check();
DROP FUNCTION urm_member_scope_check();

DROP TYPE perm_scope;

-- Down Migration
