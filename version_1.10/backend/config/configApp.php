<?php
// Application level configuration.

// The profile every visitor action and message is attributed to.
define('PROFILE_ID', getenv('PROFILE_ID') ?: 'farhan');

// Shared data folder served by the frontend as /data.
define('DATA_DIR', __DIR__ . '/../../data');
define('GAMING_DATA_FILE', DATA_DIR . '/gaming_videos.json');

// IP geolocation used to fill visitor_locations.
define('GEOAPIFY_API_KEY', getenv('GEOAPIFY_API_KEY') ?: 'b8568cb9afc64fad861a69edbddb2658');

// YouTube Data API, used by update-gaming-videos.php.
define('YOUTUBE_API_KEY', getenv('YOUTUBE_API_KEY') ?: 'AIzaSyCQz_ezpdhnVLlLD1jMKU4HRh4pDSe_8pY');
define('YOUTUBE_CHANNEL_HANDLE', getenv('YOUTUBE_CHANNEL_HANDLE') ?: 'runfzrun');
define('YOUTUBE_MAX_RESULTS_PER_PAGE', 50);

// Shared secret for the gaming refresh endpoint. Leave empty to disable the check.
define('UPDATE_TOKEN', getenv('UPDATE_TOKEN') ?: '');

// A location lookup that failed is retried after this many hours instead of by a cron job.
define('LOCATION_RETRY_HOURS', 24);

// The admin's days and times: where a day starts and ends in the analytics, as
// an offset from UTC. Bangladesh has no daylight saving, so a fixed offset is
// exact. The database server's own clock (US time on the host) is not used.
// Changing it makes the admin rebuild its summaries on the next visit.
define('ANALYTICS_UTC_OFFSET', getenv('ANALYTICS_UTC_OFFSET') ?: '+06:00');

// Secrets that must not be in git (the Discord webhook URL) live in
// configSecrets.php, made from configSecrets.example.php.
// An environment variable, where the host has them (or in a test), comes first.
if (getenv('DISCORD_WEBHOOK_URL')) {
    define('DISCORD_WEBHOOK_URL', getenv('DISCORD_WEBHOOK_URL'));
}
if (is_file(__DIR__ . '/configSecrets.php')) {
    require_once __DIR__ . '/configSecrets.php';
}
if (!defined('DISCORD_WEBHOOK_URL')) {
    define('DISCORD_WEBHOOK_URL', '');
}
// Notifications per hour before the rest are summed up in one "and more" note.
define('NOTIFY_PER_HOUR', 10);
