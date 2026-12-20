-- V009: Extensible runtime settings store and persistent cryptographic key store
-- (org.eulerframework.setting.JdbcSettingStore,
--  org.eulerframework.security.crypto.JdbcKeyManageService).
--
-- Key management (crypto_key) is decoupled from downstream runtime policies
-- (sys_setting):
--   - sys_setting provides the framework-wide default JDBC persistence backend
--     for extensible runtime settings keyed by (namespace, setting_key), storing
--     serialized values (JSON by default, e.g. namespace="euler.security.crypto",
--     setting_key="data-encryption").
--   - crypto_key stores general-purpose cryptographic keys keyed by globally
--     unique kid (PRIMARY KEY). Raw key material never touches this table
--     directly; wrapped_material stores an RFC 7517 §7 Encrypted JWK (JWE
--     Compact Serialization with cty="jwk+json") protected by the configured
--     Master Key (KEK).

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
    kid              varchar(128) not null comment 'Globally unique key identifier across all algorithms',
    alg              varchar(64)  not null comment 'Canonical JWA algorithm identifier (e.g. A256GCM)',
    status           varchar(32)  not null comment 'Lifecycle availability status: ACTIVE or DISABLED',
    wrapped_material text         not null comment 'RFC 7517 Encrypted JWK (JWE Compact) wrapped by KEK',
    created_date     datetime(3)  not null comment 'Created time',
    modified_date    datetime(3)  not null comment 'Last modified time',
    primary key (kid),
    key idx_crypto_key_alg (alg)
) engine = innodb
  default character set utf8mb4
  default collate utf8mb4_bin
    comment 'Persistent cryptographic keys wrapped by KEK';
