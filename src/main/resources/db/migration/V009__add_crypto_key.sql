-- V009: Extensible runtime settings store and unified persistent JWK stores
-- (org.eulerframework.setting.JdbcSettingStore,
--  org.eulerframework.security.kms.JdbcJwkManageService).
--
-- Key management (crypto_key / oauth2_jwk) shares the unified RFC 7517 JWK
-- schema while keeping business domains physically isolated in separate tables
-- and decoupled from runtime encryption policies (sys_setting):
--   - sys_setting provides the framework-wide default JDBC persistence backend
--     for extensible runtime settings keyed by (namespace, setting_key), storing
--     serialized values (JSON by default, e.g. namespace="euler.security.crypto",
--     setting_key="data-encryption").
--   - crypto_key stores general-purpose cryptographic keys (e.g. symmetric DEKs)
--     protected as RFC 7517 §7 Encrypted JWKs (cty="jwk+json") in the jwk column
--     (public_jwk is NULL for symmetric kty=oct keys).
--   - oauth2_jwk is rebuilt onto the identical unified JWK schema with split
--     jwk (KEK-encrypted full JWK, NULL for public-only keys) and
--     public_jwk (plaintext RFC 7517 public JWK JSON) so public-key reads never
--     load or decrypt private keys into memory.

create table sys_setting
(
    namespace     varchar(128) not null comment 'Logical module or domain namespace (e.g. euler.security.crypto)',
    setting_key   varchar(128) not null comment 'Setting key within namespace (e.g. data-encryption)',
    setting_value text         not null comment 'Serialized setting value (JSON by default)',
    created_date  datetime(3)  not null comment 'Created time',
    modified_date datetime(3)  not null comment 'Last modified time',
    primary key (namespace, setting_key)
) engine = innodb
  default character set utf8mb4
  default collate utf8mb4_bin
    comment 'Extensible runtime settings store';

create table crypto_key
(
    kid           varchar(128) not null comment 'Globally unique JWK Key ID across all algorithms',
    kty           varchar(16)  not null comment 'RFC 7517 key type (e.g. oct, RSA, EC)',
    alg           varchar(64)  not null comment 'Canonical JWA algorithm identifier (e.g. A256GCM)',
    key_use       varchar(16)  null comment 'RFC 7517 intended key use (e.g. enc, sig)',
    iat           datetime(3)  not null comment 'JWK issue time',
    status        varchar(32)  not null comment 'Lifecycle status: PENDING, ACTIVE, DEPRECATED, or RETIRED',
    jwk           longtext     null comment 'KEK-wrapped RFC 7517 Encrypted JWK (JWE Compact, cty=jwk+json); NULL for public-only keys',
    public_jwk    text         null comment 'Plaintext RFC 7517 public JWK JSON; NULL for symmetric kty=oct keys',
    fingerprint   blob         not null comment 'Per-entry SHA-256 fingerprint',
    created_date  datetime(3)  not null comment 'Created time',
    modified_date datetime(3)  not null comment 'Last modified time',
    primary key (kid),
    index idx_crypto_key_alg (alg),
    index idx_crypto_key_status (status)
) engine = innodb
  default character set utf8mb4
  default collate utf8mb4_bin
    comment 'Persistent cryptographic keys (unified JWK schema) wrapped by KEK';

drop table if exists oauth2_jwk;

create table oauth2_jwk
(
    kid           varchar(128) not null comment 'Globally unique JWK Key ID across all algorithms',
    kty           varchar(16)  not null comment 'RFC 7517 key type (e.g. RSA, EC)',
    alg           varchar(64)  not null comment 'Canonical JWA algorithm identifier (e.g. RS256, ES256)',
    key_use       varchar(16)  null comment 'RFC 7517 intended key use (e.g. sig)',
    iat           datetime(3)  not null comment 'JWK issue time',
    status        varchar(32)  not null comment 'Lifecycle status: PENDING, ACTIVE, DEPRECATED, or RETIRED',
    jwk           longtext     null comment 'KEK-wrapped RFC 7517 Encrypted JWK (JWE Compact, cty=jwk+json); NULL for public-only keys',
    public_jwk    text         null comment 'Plaintext RFC 7517 public JWK JSON; NULL for symmetric kty=oct keys',
    fingerprint   blob         not null comment 'Per-entry SHA-256 fingerprint',
    created_date  datetime(3)  not null comment 'Created time',
    modified_date datetime(3)  not null comment 'Last modified time',
    primary key (kid),
    index idx_oauth2_jwk_alg (alg),
    index idx_oauth2_jwk_status (status)
) engine = innodb
  default character set utf8mb4
  default collate utf8mb4_bin
    comment 'OAuth2 authorization server JWK store (unified JWK schema) wrapped by KEK';
