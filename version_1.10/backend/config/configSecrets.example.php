<?php
// Copy this file to configSecrets.php (same folder) and fill it in. That copy
// is ignored by git and never committed; build.bat ships it with the release,
// and it can also be uploaded to backend/config/ on the host by hand.

// Discord channel webhook that gets a notification for every contact-form
// message. Discord: channel settings > Integrations > Webhooks > New Webhook >
// Copy Webhook URL. Leave empty to turn the notifications off.
defined('DISCORD_WEBHOOK_URL') || define('DISCORD_WEBHOOK_URL', '');
