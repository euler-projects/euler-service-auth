-- V009: Persistent data-encryption key (DEK) store
-- (org.eulerframework.security.crypto.jdbc.JdbcKeyManageService).
--
-- kid is globally unique across all algorithms (PRIMARY KEY), while primary-key
-- designation is scoped per algorithm (idx_crypto_key_alg_primary). Raw DEK
-- material never touches this table directly; wrapped_material stores an
-- RFC 7517 §7 Encrypted JWK (JWE Compact Serialization with cty="jwk+json")
-- protected by the configured Master Key (KEK).

create table crypto_key
(
    kid              varchar(128) not null comment 'Globally unique DEK identifier across all algorithms',
    alg              varchar(64)  not null comment 'Canonical JWA content encryption algorithm (e.g. A256GCM)',
    status           varchar(32)  not null comment 'Lifecycle availability status: ACTIVE or DISABLED',
    is_primary       boolean      not null comment 'Whether this key is the designated write key for alg',
    wrapped_material text         not null comment 'RFC 7517 Encrypted JWK (JWE Compact) wrapped by KEK',
    created_date     datetime(3)  not null comment 'Created time',
    modified_date    datetime(3)  not null comment 'Last modified time',
    primary key (kid),
    key idx_crypto_key_alg_primary (alg, is_primary)
) engine = innodb
  default character set utf8mb4
  default collate utf8mb4_bin
    comment 'Persistent data-encryption keys (DEKs) wrapped by KEK';
