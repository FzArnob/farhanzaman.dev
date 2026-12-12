-- ===========================================================================
-- Portfolio 1.10: batched tracking, stored SyncBot conversations and the
-- admin's daily summaries.
--
-- Run once in phpMyAdmin > SQL, after 2026-12-09_align_1.10.sql. It selects
-- if0_34434817_portfolio itself. Export a backup first.
-- Safe to run again: every step checks before it changes anything.
-- Written for MariaDB (production). Nothing is removed; the only rewrite is
-- step 0, which repairs text that was encoded twice.
-- ===========================================================================

USE `if0_34434817_portfolio`;
SET NAMES utf8mb4;

-- 0. Text encoded twice -------------------------------------------------------
-- Some rows were saved as UTF-8 into the old latin1 tables, so converting the
-- tables to utf8mb4 encoded them a second time: "SÃ£o Paulo" for "São Paulo",
-- "CÂ Academy" for "C Academy" (a no-break space). Each value is decoded once
-- more, and only when encoding the result again gives back exactly what is
-- stored, so text that merely contains these letters ("SÃO PAULO") is left
-- alone. Running it again changes nothing. Strict mode is off for these few
-- statements only, so a value that is not double-encoded turns into a harmless
-- '?' inside the check (which then leaves it alone) instead of stopping the run.
SET @portfolio_sql_mode = @@SESSION.sql_mode;
SET SESSION sql_mode = '';
UPDATE `visitor_tracking`
  SET `action_tag` = CONVERT(CAST(CONVERT(`action_tag` USING latin1) AS BINARY) USING utf8mb4)
  WHERE `action_tag` COLLATE utf8mb4_bin REGEXP 'Ã|Â|â€'
    AND BINARY CONVERT(CONVERT(CAST(CONVERT(CAST(CONVERT(`action_tag` USING latin1) AS BINARY) USING utf8mb4) AS BINARY) USING latin1) USING utf8mb4) = BINARY `action_tag`;
UPDATE `visitor_locations`
  SET `city_name` = CONVERT(CAST(CONVERT(`city_name` USING latin1) AS BINARY) USING utf8mb4)
  WHERE `city_name` COLLATE utf8mb4_bin REGEXP 'Ã|Â|â€'
    AND BINARY CONVERT(CONVERT(CAST(CONVERT(CAST(CONVERT(`city_name` USING latin1) AS BINARY) USING utf8mb4) AS BINARY) USING latin1) USING utf8mb4) = BINARY `city_name`;
UPDATE `visitor_locations`
  SET `state_name` = CONVERT(CAST(CONVERT(`state_name` USING latin1) AS BINARY) USING utf8mb4)
  WHERE `state_name` COLLATE utf8mb4_bin REGEXP 'Ã|Â|â€'
    AND BINARY CONVERT(CONVERT(CAST(CONVERT(CAST(CONVERT(`state_name` USING latin1) AS BINARY) USING utf8mb4) AS BINARY) USING latin1) USING utf8mb4) = BINARY `state_name`;
UPDATE `visitor_locations`
  SET `country_name` = CONVERT(CAST(CONVERT(`country_name` USING latin1) AS BINARY) USING utf8mb4)
  WHERE `country_name` COLLATE utf8mb4_bin REGEXP 'Ã|Â|â€'
    AND BINARY CONVERT(CONVERT(CAST(CONVERT(CAST(CONVERT(`country_name` USING latin1) AS BINARY) USING utf8mb4) AS BINARY) USING latin1) USING utf8mb4) = BINARY `country_name`;
UPDATE `direct_messages`
  SET `name` = CONVERT(CAST(CONVERT(`name` USING latin1) AS BINARY) USING utf8mb4)
  WHERE `name` COLLATE utf8mb4_bin REGEXP 'Ã|Â|â€'
    AND BINARY CONVERT(CONVERT(CAST(CONVERT(CAST(CONVERT(`name` USING latin1) AS BINARY) USING utf8mb4) AS BINARY) USING latin1) USING utf8mb4) = BINARY `name`;
UPDATE `direct_messages`
  SET `subject` = CONVERT(CAST(CONVERT(`subject` USING latin1) AS BINARY) USING utf8mb4)
  WHERE `subject` COLLATE utf8mb4_bin REGEXP 'Ã|Â|â€'
    AND BINARY CONVERT(CONVERT(CAST(CONVERT(CAST(CONVERT(`subject` USING latin1) AS BINARY) USING utf8mb4) AS BINARY) USING latin1) USING utf8mb4) = BINARY `subject`;
UPDATE `direct_messages`
  SET `message` = CONVERT(CAST(CONVERT(`message` USING latin1) AS BINARY) USING utf8mb4)
  WHERE `message` COLLATE utf8mb4_bin REGEXP 'Ã|Â|â€'
    AND BINARY CONVERT(CONVERT(CAST(CONVERT(CAST(CONVERT(`message` USING latin1) AS BINARY) USING utf8mb4) AS BINARY) USING latin1) USING utf8mb4) = BINARY `message`;
SET SESSION sql_mode = @portfolio_sql_mode;

-- 1. visitor_tracking --------------------------------------------------------
-- The site now sends its actions in batches. Each action carries an id made in
-- the browser (unique, so a batch sent twice is stored once), the visit it
-- belongs to, the page's path, a number (seconds, percent) and a little JSON.
-- Older rows keep these empty; the summaries read them as before.
ALTER TABLE `visitor_tracking`
  ADD COLUMN IF NOT EXISTS `event_id` varchar(24) NULL AFTER `tracking_id`,
  ADD COLUMN IF NOT EXISTS `session_id` varchar(24) NULL AFTER `event_id`,
  ADD COLUMN IF NOT EXISTS `page_path` varchar(255) NULL AFTER `referrer_url`,
  ADD COLUMN IF NOT EXISTS `event_value` int NULL AFTER `page_path`,
  ADD COLUMN IF NOT EXISTS `event_data` text NULL AFTER `event_value`;

ALTER TABLE `visitor_tracking`
  ADD UNIQUE INDEX IF NOT EXISTS `uniq_event` (`event_id`),
  ADD INDEX IF NOT EXISTS `idx_session` (`session_id`);

-- The date index gains the device id: the admin's summaries read a busy day in
-- parts by visitor, and each part then finds its rows in the index alone. It
-- replaces idx_profile_date, which it covers.
ALTER TABLE `visitor_tracking`
  ADD INDEX IF NOT EXISTS `idx_profile_time_device` (`fk_profile_id`, `visit_timestamp`, `device_fingerprint`);
ALTER TABLE `visitor_tracking` DROP INDEX IF EXISTS `idx_profile_date`;

-- Contact messages notify the owner on Discord (backend/lib/Notifier.php):
-- whether that went out (0 waiting, 1 sent, 2 summed up in a busy hour's note)
-- and when. Messages from before are marked done, so none is sent late.
ALTER TABLE `direct_messages`
  ADD COLUMN IF NOT EXISTS `notified` tinyint(1) NOT NULL DEFAULT 0 AFTER `delete_flag`,
  ADD COLUMN IF NOT EXISTS `notified_at` timestamp NULL DEFAULT NULL AFTER `notified`;
UPDATE `direct_messages` SET `notified` = 1, `notified_at` = `created`
  WHERE `notified` = 0 AND `created` < NOW() - INTERVAL 1 DAY;

-- 2. SyncBot conversations ----------------------------------------------------
CREATE TABLE IF NOT EXISTS `syncbot_chats` (
  `chat_id` varchar(24) NOT NULL PRIMARY KEY,
  `fk_profile_id` varchar(20) NOT NULL,
  `device_fingerprint` varchar(64) NOT NULL,
  `session_id` varchar(24) NULL,
  `fk_visitor_ip` varchar(45) NOT NULL,
  `title` varchar(255) NOT NULL DEFAULT '',
  `device_type` varchar(255) NULL,
  `browser_name` varchar(255) NULL,
  `operating_system` varchar(255) NULL,
  `started` timestamp(3) NOT NULL DEFAULT current_timestamp(3),
  `last_at` timestamp(3) NOT NULL DEFAULT current_timestamp(3),
  INDEX `idx_profile_last` (`fk_profile_id`, `last_at`),
  INDEX `idx_profile_started` (`fk_profile_id`, `started`),
  INDEX `idx_fingerprint` (`device_fingerprint`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `syncbot_messages` (
  `message_id` varchar(24) NOT NULL PRIMARY KEY,
  `chat_id` varchar(24) NOT NULL,
  `fk_profile_id` varchar(20) NOT NULL,
  `role` enum('user', 'bot') NOT NULL,
  `body` mediumtext NOT NULL,
  `ask_kind` varchar(10) NULL,
  `model` varchar(100) NULL,
  `web` tinyint(1) NOT NULL DEFAULT 0,
  `outcome` varchar(10) NULL,
  `meta` text NULL,
  `created` timestamp(3) NOT NULL DEFAULT current_timestamp(3),
  INDEX `idx_chat_created` (`chat_id`, `created`),
  INDEX `idx_profile_created` (`fk_profile_id`, `created`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- 3. The admin's daily summaries ------------------------------------------------
-- Filled by the admin itself the first time it is opened after this migration
-- (a large history takes a few page loads; the admin shows its progress).
CREATE TABLE IF NOT EXISTS `stats_state` (
  `fk_profile_id` varchar(20) NOT NULL PRIMARY KEY,
  `built_through` date NULL,
  `today_built_at` timestamp NULL DEFAULT NULL,
  `version` smallint NOT NULL DEFAULT 0,
  `utc_offset` smallint NOT NULL DEFAULT 0,
  `seen_id` bigint unsigned NOT NULL DEFAULT 0,
  `seen_messages` int unsigned NOT NULL DEFAULT 0,
  `building_day` date NULL,
  `building_part` smallint NOT NULL DEFAULT 0,
  `building_parts` smallint NOT NULL DEFAULT 0,
  `building_pending` tinyint(1) NOT NULL DEFAULT 0,
  `building_rows` int unsigned NOT NULL DEFAULT 0,
  `rows_total` int unsigned NOT NULL DEFAULT 0,
  `rows_done` int unsigned NOT NULL DEFAULT 0,
  `updated` timestamp NOT NULL DEFAULT current_timestamp
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `stats_pending` (
  `fk_profile_id` varchar(20) NOT NULL,
  `day` date NOT NULL,
  PRIMARY KEY (`fk_profile_id`, `day`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `stats_daily` (
  `fk_profile_id` varchar(20) NOT NULL,
  `metric` varchar(24) NOT NULL,
  `day` date NOT NULL,
  `dim` varchar(191) COLLATE utf8mb4_bin NOT NULL DEFAULT '',
  `value` int unsigned NOT NULL DEFAULT 0,
  PRIMARY KEY (`fk_profile_id`, `metric`, `day`, `dim`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `stats_visitor_days` (
  `fk_profile_id` varchar(20) NOT NULL,
  `day` date NOT NULL,
  `device_fingerprint` varchar(64) NOT NULL,
  `visitor` bigint unsigned NOT NULL DEFAULT 0,
  `is_new` tinyint(1) NOT NULL DEFAULT 0,
  `country` varchar(100) NOT NULL DEFAULT '',
  `device_type` varchar(40) NOT NULL DEFAULT '',
  `browser_name` varchar(60) NOT NULL DEFAULT '',
  `operating_system` varchar(60) NOT NULL DEFAULT '',
  `screen_class` varchar(20) NOT NULL DEFAULT '',
  `sessions` smallint unsigned NOT NULL DEFAULT 0,
  PRIMARY KEY (`fk_profile_id`, `day`, `device_fingerprint`),
  INDEX `idx_fingerprint_day` (`fk_profile_id`, `device_fingerprint`, `day`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `stats_sessions` (
  `fk_profile_id` varchar(20) NOT NULL,
  `day` date NOT NULL,
  `session_key` varchar(100) NOT NULL,
  `device_fingerprint` varchar(64) NOT NULL,
  `visitor` bigint unsigned NOT NULL DEFAULT 0,
  `started` timestamp NOT NULL DEFAULT current_timestamp,
  `seconds` int unsigned NOT NULL DEFAULT 0,
  `pages` smallint unsigned NOT NULL DEFAULT 0,
  `events` smallint unsigned NOT NULL DEFAULT 0,
  `entry_page` varchar(40) NOT NULL DEFAULT '',
  `exit_page` varchar(40) NOT NULL DEFAULT '',
  `path` varchar(1000) NOT NULL DEFAULT '[]',
  `channel` varchar(20) NOT NULL DEFAULT 'Direct',
  `referrer_host` varchar(120) NOT NULL DEFAULT '',
  `campaign` varchar(120) NOT NULL DEFAULT '',
  `country` varchar(100) NOT NULL DEFAULT '',
  `device_type` varchar(40) NOT NULL DEFAULT '',
  `is_returning` tinyint(1) NOT NULL DEFAULT 0,
  `engaged` tinyint(1) NOT NULL DEFAULT 0,
  `stage` tinyint NOT NULL DEFAULT 0,
  `asked` tinyint(1) NOT NULL DEFAULT 0,
  `demo` tinyint(1) NOT NULL DEFAULT 0,
  `resume` tinyint(1) NOT NULL DEFAULT 0,
  `social` tinyint(1) NOT NULL DEFAULT 0,
  `form_sent` tinyint(1) NOT NULL DEFAULT 0,
  `outcome` varchar(30) NOT NULL DEFAULT '',
  PRIMARY KEY (`fk_profile_id`, `day`, `session_key`),
  INDEX `idx_profile_started` (`fk_profile_id`, `started`),
  INDEX `idx_profile_key` (`fk_profile_id`, `session_key`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Tables made by an earlier copy of this file get the columns added since.
ALTER TABLE `stats_state`
  ADD COLUMN IF NOT EXISTS `building_day` date NULL,
  ADD COLUMN IF NOT EXISTS `building_part` smallint NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS `building_parts` smallint NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS `utc_offset` smallint NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS `seen_id` bigint unsigned NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS `seen_messages` int unsigned NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS `building_pending` tinyint(1) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS `building_rows` int unsigned NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS `rows_total` int unsigned NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS `rows_done` int unsigned NOT NULL DEFAULT 0;
ALTER TABLE `stats_visitor_days` ADD COLUMN IF NOT EXISTS `visitor` bigint unsigned NOT NULL DEFAULT 0 AFTER `device_fingerprint`;
ALTER TABLE `stats_sessions` ADD COLUMN IF NOT EXISTS `visitor` bigint unsigned NOT NULL DEFAULT 0 AFTER `device_fingerprint`;
ALTER TABLE `stats_sessions` ADD INDEX IF NOT EXISTS `idx_profile_key` (`fk_profile_id`, `session_key`);

-- 4. Check: should list the new columns and the seven new tables.
SHOW COLUMNS FROM `visitor_tracking` LIKE 'event%';
SHOW TABLES;
