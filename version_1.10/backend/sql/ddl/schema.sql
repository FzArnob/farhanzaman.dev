-- Portfolio 1.10 schema, for a fresh database.
-- Profile content lives in data/portfolio.json, so the database holds visitor
-- tracking, SyncBot conversations, contact messages and the admin's daily
-- summaries. An existing database is brought to this shape by the files in
-- migrations/, in date order.

create table visitor_locations (
  visitor_ip varchar(45) not null primary key,
  is_tracked tinyint(1) default 0,
  continent varchar(255),
  country_name varchar(255),
  location_latitude decimal(10, 8),
  location_longitude decimal(11, 8),
  state_name varchar(255),
  city_name varchar(255),
  created_date timestamp default current_timestamp not null,
  # Timestamp of the most recent geolocation attempt, successful or not.
  # A failed lookup is retried on a later visit instead of by a cron job.
  tracked_date timestamp null,
  index idx_country_state_city (country_name, state_name, city_name)
) engine = InnoDB default charset = utf8mb4 collate = utf8mb4_unicode_ci;

-- One row per visitor action. The site queues actions in the browser and sends
-- them in batches to backend/api/collect.php (see frontend/src/lib/collect.ts).
create table visitor_tracking (
  tracking_id int auto_increment primary key,
  # Made by the browser for every action. Unique, so a batch that is sent twice
  # (a retry, or a closing tab racing a normal send) is stored once.
  event_id varchar(24) null,
  # The browser tab's visit: a new one after 30 minutes without activity.
  session_id varchar(24) null,
  # Device id: a long lived cookie, or the id the page keeps in localStorage.
  device_fingerprint varchar(64) not null,
  # When the action happened, on the database's clock: the server corrects the
  # browser's clock by how long the action waited in the queue.
  visit_timestamp timestamp default current_timestamp not null,
  fk_visitor_ip varchar(45) not null,
  # Device and browser (parsed from the user agent; the rest is sent by the page)
  browser_name varchar(255),
  browser_version varchar(50),
  operating_system varchar(255),
  device_type varchar(255),
  screen_resolution varchar(20),
  color_depth int,
  timezone_offset int,
  language varchar(10),
  rendering_engine varchar(255),
  # What happened (see the tag vocabulary below)
  page_tag varchar(255),
  feature_tag varchar(255),
  activity_tag varchar(255),
  action_tag varchar(255),
  # Where the visit came from (document.referrer when the visit began)
  referrer_url varchar(500),
  # The page's path, e.g. /work/syncbot
  page_path varchar(255) null,
  # A number that belongs to the action: seconds on the page, percent scrolled
  event_value int null,
  # Small JSON with anything else (page view id, utm tags, window size)
  event_data text null,
  fk_profile_id varchar(20) not null,
  unique key uniq_event (event_id),
  index idx_session (session_id),
  index idx_device_fingerprint (device_fingerprint),
  index idx_visitor_ip (fk_visitor_ip),
  index idx_visit_timestamp (visit_timestamp),
  # A day's rows, and (for the summaries' parts) a visitor's share of them, from the index alone
  index idx_profile_time_device (fk_profile_id, visit_timestamp, device_fingerprint),
  index idx_feature_activity (feature_tag, activity_tag),
  constraint fk_tracking_location foreign key (fk_visitor_ip) references visitor_locations (visitor_ip)
) engine = InnoDB default charset = utf8mb4 collate = utf8mb4_unicode_ci;

create table direct_messages (
  message_id int auto_increment primary key,
  name varchar(255) not null,
  email varchar(255) not null,
  subject varchar(255) not null,
  message text not null,
  created timestamp default current_timestamp not null,
  delete_flag tinyint(1) not null default 0,
  # The Discord notification (backend/lib/Notifier.php): 0 waiting, 1 sent,
  # 2 summed up in a "busy hour" note; and when
  notified tinyint(1) not null default 0,
  notified_at timestamp null default null,
  fk_profile_id varchar(20) not null,
  index idx_profile_live_created (fk_profile_id, delete_flag, created)
) engine = InnoDB default charset = utf8mb4 collate = utf8mb4_unicode_ci;

-- SyncBot conversations, as the visitor had them. Sent with the tracking batches.
-- Timestamps carry explicit defaults so MariaDB never adds ON UPDATE to them.
create table syncbot_chats (
  chat_id varchar(24) not null primary key,
  fk_profile_id varchar(20) not null,
  device_fingerprint varchar(64) not null,
  session_id varchar(24) null,
  fk_visitor_ip varchar(45) not null,
  # The first question, as the visitor's chat list shows it
  title varchar(255) not null default '',
  device_type varchar(255) null,
  browser_name varchar(255) null,
  operating_system varchar(255) null,
  started timestamp(3) not null default current_timestamp(3),
  last_at timestamp(3) not null default current_timestamp(3),
  index idx_profile_last (fk_profile_id, last_at),
  index idx_profile_started (fk_profile_id, started),
  index idx_fingerprint (device_fingerprint)
) engine = InnoDB default charset = utf8mb4 collate = utf8mb4_unicode_ci;

create table syncbot_messages (
  message_id varchar(24) not null primary key,
  chat_id varchar(24) not null,
  fk_profile_id varchar(20) not null,
  role enum('user', 'bot') not null,
  body mediumtext not null,
  # Questions: ASK, WEB (web search on) or FOLLOWUP (a suggested follow-up)
  ask_kind varchar(10) null,
  # Answers: the model that wrote it, whether it searched the web, and how it ended
  model varchar(100) null,
  web tinyint(1) not null default 0,
  outcome varchar(10) null,
  # JSON: sources and suggested follow-ups
  meta text null,
  created timestamp(3) not null default current_timestamp(3),
  index idx_chat_created (chat_id, created),
  index idx_profile_created (fk_profile_id, created)
) engine = InnoDB default charset = utf8mb4 collate = utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------------
-- The admin's daily summaries (admin/lib/Rollup.php). Brought up to date when
-- the admin is opened: the days that received new rows are summarised again,
-- in small steps. Every dashboard query reads these, never the raw events, so
-- the admin stays fast however much history there is. Safe to empty: they are rebuilt.
-- ---------------------------------------------------------------------------

create table stats_state (
  fk_profile_id varchar(20) not null primary key,
  # Last finished day that is summarised; null before the first build
  built_through date null,
  # When the summaries were last brought up to date
  today_built_at timestamp null default null,
  # Summary logic version: a different one rebuilds everything
  version smallint not null default 0,
  # The UTC offset (minutes) the days were cut by: a different one rebuilds everything
  utc_offset smallint not null default 0,
  # The newest raw row summarised, and how many messages there were: anything
  # beyond these is new data, and its days are summarised again
  seen_id bigint unsigned not null default 0,
  seen_messages int unsigned not null default 0,
  # The day being built, in parts when it is busy (see Rollup): which part is next
  building_day date null,
  building_part smallint not null default 0,
  building_parts smallint not null default 0,
  # 1 when that day came from stats_pending
  building_pending tinyint(1) not null default 0,
  building_rows int unsigned not null default 0,
  # Progress of a run over past days, in raw rows
  rows_total int unsigned not null default 0,
  rows_done int unsigned not null default 0,
  updated timestamp not null default current_timestamp
) engine = InnoDB default charset = utf8mb4 collate = utf8mb4_unicode_ci;

-- Days with new rows since they were summarised, waiting to be summarised again
create table stats_pending (
  fk_profile_id varchar(20) not null,
  day date not null,
  primary key (fk_profile_id, day)
) engine = InnoDB default charset = utf8mb4 collate = utf8mb4_unicode_ci;

-- Counts per day: metric + dimension (page, section, project, question...)
create table stats_daily (
  fk_profile_id varchar(20) not null,
  metric varchar(24) not null,
  day date not null,
  dim varchar(191) collate utf8mb4_bin not null default '',
  value int unsigned not null default 0,
  primary key (fk_profile_id, metric, day, dim)
) engine = InnoDB default charset = utf8mb4 collate = utf8mb4_unicode_ci;

-- One row per visitor per day: distinct visitors over any period, and who they are
create table stats_visitor_days (
  fk_profile_id varchar(20) not null,
  day date not null,
  device_fingerprint varchar(64) not null,
  # The fingerprint as a 60-bit number: distinct visitors are counted on this, fast
  visitor bigint unsigned not null default 0,
  # First day this visitor was ever seen
  is_new tinyint(1) not null default 0,
  country varchar(100) not null default '',
  device_type varchar(40) not null default '',
  browser_name varchar(60) not null default '',
  operating_system varchar(60) not null default '',
  screen_class varchar(20) not null default '',
  sessions smallint unsigned not null default 0,
  primary key (fk_profile_id, day, device_fingerprint),
  index idx_fingerprint_day (fk_profile_id, device_fingerprint, day)
) engine = InnoDB default charset = utf8mb4 collate = utf8mb4_unicode_ci;

-- One row per visit (session), on the day it began
create table stats_sessions (
  fk_profile_id varchar(20) not null,
  day date not null,
  # The browser's session id, or fingerprint + start for rows from before 1.10
  session_key varchar(100) not null,
  device_fingerprint varchar(64) not null,
  visitor bigint unsigned not null default 0,
  started timestamp not null default current_timestamp,
  seconds int unsigned not null default 0,
  pages smallint unsigned not null default 0,
  events smallint unsigned not null default 0,
  entry_page varchar(40) not null default '',
  exit_page varchar(40) not null default '',
  # JSON list: the pages in order, with what the visitor did marked
  path varchar(1000) not null default '[]',
  channel varchar(20) not null default 'Direct',
  referrer_host varchar(120) not null default '',
  campaign varchar(120) not null default '',
  country varchar(100) not null default '',
  device_type varchar(40) not null default '',
  is_returning tinyint(1) not null default 0,
  engaged tinyint(1) not null default 0,
  # Furthest step: 0 arrived, 1 read on, 2 explored, 3 engaged deeply, 4 reached out
  stage tinyint not null default 0,
  asked tinyint(1) not null default 0,
  demo tinyint(1) not null default 0,
  resume tinyint(1) not null default 0,
  social tinyint(1) not null default 0,
  form_sent tinyint(1) not null default 0,
  outcome varchar(30) not null default '',
  primary key (fk_profile_id, day, session_key),
  index idx_profile_started (fk_profile_id, started),
  index idx_profile_key (fk_profile_id, session_key)
) engine = InnoDB default charset = utf8mb4 collate = utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------------
-- Tag vocabulary written into visitor_tracking (frontend/src/site/track.ts).
-- Documentation only: new actions need no migration.
--
-- page_tag      HOME, WORK, CASE_STUDY, ABOUT, HOBBIES, SYNCBOT, NOT_FOUND
-- feature_tag   FULL_PAGE, SECTION, NAV, CTA, PROJECT, PROJECT_LINK, AGENT,
--               CONTACT_FORM, SOCIAL, RESUME, ART_ITEM, GAMING_VIDEO,
--               SCROLL_DEPTH, SESSION, FILTER, THEME
-- activity_tag  PAGE_VIEW, VIEW, CLICK, SUBMIT, ASK, SCROLL, LEAVE
-- action_tag    the detail: a section id, a project slug, "ASK:<question>",
--               a scroll mark ("50"), a time bucket ("1-3m")...
-- event_value   SCROLL: percent reached; LEAVE: seconds the page was on screen
-- event_data    PAGE_VIEW: {"pv", "landing", "utm_source", "utm_medium",
--               "utm_campaign", "vw", "vh"}; SCROLL, LEAVE: {"pv"};
--               AGENT ASK: {"chat"}
--
-- Rows from the previous sites (1.06, 1.07) use their own tags (WORKS,
-- WORK_DETAILS, PAGE_SESSION, LEAVE_PAGE:<seconds>S...); the summaries read
-- them where they fit.
-- ---------------------------------------------------------------------------
