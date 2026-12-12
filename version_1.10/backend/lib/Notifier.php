<?php
require_once __DIR__ . '/../config/configApp.php';

/**
 * Tells the site's owner about a new contact-form message, as a card in a
 * private Discord channel (a webhook: free, no bot, no account of its own).
 * Discord pushes it to the phone and the desktop like any message there.
 *
 * Rules:
 *   - one HTTPS POST out, with a 3 second limit; a failure is logged and the
 *     visitor's message is saved and answered regardless;
 *   - nothing the visitor typed can ping anyone (allowed_mentions is empty) or
 *     become a link or formatting (Discord markdown is escaped);
 *   - after NOTIFY_PER_HOUR notifications in an hour, one "more are arriving"
 *     note stands for the rest, so a flood of spam cannot flood the phone;
 *   - a message whose notification failed is tried again when the admin is
 *     opened, for a day (direct_messages.notified_at says which went out).
 *
 * The webhook URL is a secret (anyone who has it can post to the channel): it
 * lives in config/configSecrets.php, outside git.
 */
class Notifier
{
    const TIMEOUT = 3;
    const MESSAGE_CHARS = 1500;
    const COLOR = 0x00D3B4;

    /**
     * Notifies about one saved message, within the hourly limit, and records
     * how (MessageModel::SENT or COVERED). Returns false when nothing went out,
     * so the message stays waiting and the admin tries again later.
     * $m: id, name, email, subject, message, created (optional).
     */
    public static function notify(MessageModel $model, string $profileId, array $m): bool
    {
        if (!self::configured()) {
            return false;
        }
        if ($model->sentLastHour($profileId) < NOTIFY_PER_HOUR) {
            if (!self::directMessage($m)) {
                return false;
            }
            $model->markNotified((int)$m['id'], MessageModel::SENT);
            return true;
        }
        // A busy hour: one note stands for every further message.
        if (!$model->coveredLastHour($profileId) && !self::flood($model->receivedLastHour($profileId))) {
            return false;
        }
        $model->markNotified((int)$m['id'], MessageModel::COVERED);
        return true;
    }

    /**
     * The admin's retry, when it is opened: messages of the last day whose
     * notification did not go out. Stops at the first failure (Discord is down,
     * or the host blocks it), so a page waits for one timeout at most.
     */
    public static function retryWaiting(MessageModel $model, string $profileId, int $limit = 3): int
    {
        $done = 0;
        if (!self::configured()) {
            return 0;
        }
        foreach ($model->waiting($profileId, $limit) as $m) {
            if (!self::notify($model, $profileId, $m)) {
                break;
            }
            $done++;
        }
        return $done;
    }

    /** A Discord webhook (or, for local tests only, a stand-in on this machine). */
    public static function configured(): bool
    {
        return (bool)preg_match('#^https://(?:ptb\.|canary\.)?discord(?:app)?\.com/api/webhooks/\d+/[\w-]+$#', DISCORD_WEBHOOK_URL)
            || (bool)preg_match('#^http://127\.0\.0\.1:\d+/#', DISCORD_WEBHOOK_URL);
    }

    /**
     * A new message. $m: id, name, email, subject, message, created (optional).
     * Returns whether Discord took it.
     */
    public static function directMessage(array $m): bool
    {
        if (!self::configured()) {
            return false;
        }
        $text = (string)$m['message'];
        if (mb_strlen($text, 'UTF-8') > self::MESSAGE_CHARS) {
            $text = mb_substr($text, 0, self::MESSAGE_CHARS, 'UTF-8') . '…';
        }
        $at = isset($m['created']) ? strtotime((string)$m['created']) : time();
        $embed = array(
            // Titles are not markdown in Discord: the subject goes in as it is.
            'title' => self::clip('New message: ' . trim(preg_replace('/\s+/u', ' ', (string)$m['subject'])), 256),
            'description' => self::escape($text),
            'color' => self::COLOR,
            'fields' => array(
                array('name' => 'From', 'value' => self::clip(self::escape((string)$m['name']) . ' · ' . self::escape((string)$m['email']), 1024), 'inline' => true),
                // Discord shows <t:…> in the reader's own time zone.
                array('name' => 'Sent', 'value' => '<t:' . ($at ?: time()) . ':f>', 'inline' => true),
            ),
            'footer' => array('text' => 'Contact form · message #' . (int)$m['id']),
        );
        $url = self::adminUrl();
        if ($url) {
            $embed['url'] = $url;
        }
        return self::post(array('embeds' => array($embed)))['ok'];
    }

    /** The one note that stands for every further message in a busy hour. */
    public static function flood(int $count): bool
    {
        if (!self::configured()) {
            return false;
        }
        $url = self::adminUrl();
        return self::post(array('content' => '⚠️ ' . $count . ' contact messages in the last hour. Notifications are paused until it quiets down'
            . ($url ? ': read them all in the admin, ' . $url : '; read them in the admin.')))['ok'];
    }

    /** From the admin's "Send a test notification". @return array{ok:bool, detail:string} */
    public static function test(): array
    {
        if (!self::configured()) {
            return array('ok' => false, 'detail' => DISCORD_WEBHOOK_URL === ''
                ? 'No webhook URL yet: put it in backend/config/configSecrets.php.'
                : 'That webhook URL does not look like a Discord one (https://discord.com/api/webhooks/…).');
        }
        $r = self::post(array('content' => '✅ Test from the portfolio admin: new contact messages will appear here.'));
        return array('ok' => $r['ok'], 'detail' => $r['ok'] ? 'Sent: check your Discord channel.' : 'Discord did not take it: ' . $r['error']);
    }

    /** @return array{ok:bool, error:string} */
    private static function post(array $payload): array
    {
        $payload['username'] = 'Portfolio inbox';
        // Nobody is pinged, whatever the text says (@everyone, @here, <@id>).
        $payload['allowed_mentions'] = array('parse' => array());
        $body = json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        $status = 0;
        $error = '';
        if (function_exists('curl_init')) {
            $ch = curl_init(DISCORD_WEBHOOK_URL);
            curl_setopt_array($ch, array(
                CURLOPT_POST => true,
                CURLOPT_POSTFIELDS => $body,
                CURLOPT_HTTPHEADER => array('Content-Type: application/json'),
                CURLOPT_RETURNTRANSFER => true,
                CURLOPT_CONNECTTIMEOUT => self::TIMEOUT,
                CURLOPT_TIMEOUT => self::TIMEOUT,
            ));
            $response = curl_exec($ch);
            $status = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
            if ($response === false) {
                $error = curl_error($ch);
            } elseif ($status >= 300) {
                $error = 'HTTP ' . $status . ' ' . substr((string)$response, 0, 200);
            }
        } else {
            $context = stream_context_create(array('http' => array(
                'method' => 'POST',
                'header' => "Content-Type: application/json\r\n",
                'content' => $body,
                'timeout' => self::TIMEOUT,
                'ignore_errors' => true,
            )));
            $response = @file_get_contents(DISCORD_WEBHOOK_URL, false, $context);
            if (isset($http_response_header[0]) && preg_match('#\s(\d{3})\s#', $http_response_header[0], $m)) {
                $status = (int)$m[1];
            }
            if ($response === false && !$status) {
                $error = 'no answer';
            } elseif ($status >= 300) {
                $error = 'HTTP ' . $status . ' ' . substr((string)$response, 0, 200);
            }
        }
        $ok = $error === '' && $status >= 200 && $status < 300;
        if (!$ok) {
            error_log('Notifier: Discord webhook failed: ' . ($error ?: 'HTTP ' . $status));
        }
        return array('ok' => $ok, 'error' => $error ?: 'HTTP ' . $status);
    }

    /** The admin's inbox, from site.base_url in data/portfolio.json (never from the request). */
    private static function adminUrl(): ?string
    {
        $data = @json_decode((string)@file_get_contents(DATA_DIR . '/portfolio.json'), true);
        $base = is_array($data) ? (string)($data['site']['base_url'] ?? '') : '';
        return preg_match('#^https?://#', $base) ? rtrim($base, '/') . '/admin/index.php?view=messages' : null;
    }

    /**
     * Discord markdown made literal, so a visitor's text stays text: emphasis,
     * code, spoilers, links ([a](b)), mentions and timestamps (<…>) anywhere;
     * headings, lists and quotes where they would start a line.
     */
    private static function escape(string $text): string
    {
        $text = preg_replace('/([\\\\*_~`|\[\]()<])/u', '\\\\$1', $text);
        return preg_replace('/^(\s*)([#>-])/mu', '$1\\\\$2', $text);
    }

    private static function clip(string $text, int $length): string
    {
        return mb_strlen($text, 'UTF-8') > $length ? mb_substr($text, 0, $length - 1, 'UTF-8') . '…' : $text;
    }
}
