-- ===========================================================================
-- Portfolio 1.10: align the production database with the site.
--
-- Run once in phpMyAdmin > SQL. It selects if0_34434817_portfolio itself.
-- Export a backup first.
-- Safe to run again: every step checks before it changes anything.
--
-- The site uses three tables: visitor_tracking, visitor_locations and
-- direct_messages. Profile content (projects, skills, gallery, ...) lives in
-- data/portfolio.json now, so the old content tables go, and so does
-- visitors_old, whose 362 rows were copied into visitor_tracking long ago.
-- ===========================================================================

USE `if0_34434817_portfolio`;
SET NAMES utf8mb4;
SET foreign_key_checks = 0;

-- 1. Tables nothing reads or writes any more --------------------------------
DROP TABLE IF EXISTS
  `project_media`,
  `projects`,
  `achievement_items`,
  `education_items`,
  `experience_items`,
  `expertise_items`,
  `gallery_items`,
  `skill_items`,
  `profile_info`,
  `visitors_old`;

-- 2. utf8mb4 ----------------------------------------------------------------
-- The site talks to the database in utf8mb4, but these tables were latin1, so
-- any name, message or city outside Latin-1 (Bangla, Japanese, emoji) was
-- stored as '?'. Existing text converts as it is.
ALTER TABLE `visitor_locations` CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
ALTER TABLE `visitor_tracking`  CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
ALTER TABLE `direct_messages`   CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- 3. visitor_locations ------------------------------------------------------
-- Every IP in visitor_tracking gets a location row (unlocated; the site looks
-- it up on that visitor's next visit), so the tracking rows can point at it.
INSERT IGNORE INTO `visitor_locations` (`visitor_ip`, `is_tracked`)
SELECT DISTINCT `fk_visitor_ip`, 0 FROM `visitor_tracking`;

-- 4. visitor_tracking -------------------------------------------------------
-- The admin's insights group by feature and activity.
ALTER TABLE `visitor_tracking`
  ADD INDEX IF NOT EXISTS `idx_feature_activity` (`feature_tag`, `activity_tag`);

ALTER TABLE `visitor_tracking`
  ADD CONSTRAINT `fk_tracking_location` FOREIGN KEY IF NOT EXISTS (`fk_visitor_ip`)
  REFERENCES `visitor_locations` (`visitor_ip`);

-- 5. direct_messages --------------------------------------------------------
-- delete_flag is always 0 or 1; the admin lists a profile's live messages, newest first.
UPDATE `direct_messages` SET `delete_flag` = 0 WHERE `delete_flag` IS NULL;
ALTER TABLE `direct_messages`
  MODIFY `delete_flag` tinyint(1) NOT NULL DEFAULT 0;
ALTER TABLE `direct_messages`
  DROP INDEX IF EXISTS `fk_profile_id`,
  ADD INDEX IF NOT EXISTS `idx_profile_live_created` (`fk_profile_id`, `delete_flag`, `created`);

SET foreign_key_checks = 1;

-- 6. Check: should list exactly direct_messages, visitor_locations and
--    visitor_tracking, each with the collation utf8mb4_unicode_ci.
SHOW TABLE STATUS;
