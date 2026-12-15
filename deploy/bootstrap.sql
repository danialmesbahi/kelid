-- فقط برای پایگاه تازه، با psql و کاربر postgres. رمزهای تولیدی را در اعلان‌های مخفی وارد کنید.
\set ON_ERROR_STOP on
CREATE ROLE kelid_owner LOGIN NOSUPERUSER NOBYPASSRLS;
CREATE ROLE kelid_app LOGIN NOSUPERUSER NOBYPASSRLS;
\password kelid_owner
\password kelid_app
CREATE DATABASE kelid OWNER kelid_owner;
\connect kelid
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO kelid_app;
ALTER DEFAULT PRIVILEGES FOR ROLE kelid_owner GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO kelid_app;
ALTER DEFAULT PRIVILEGES FOR ROLE kelid_owner GRANT USAGE, SELECT ON SEQUENCES TO kelid_app;
