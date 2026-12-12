<?php
/**
 * The site's admin: Overview (visitor analytics, from the daily summaries),
 * Conversations (SyncBot chats in full), Content (data/portfolio.json) and
 * Messages (the contact form).
 *
 * Single hard coded account: the password below is stored as a bcrypt hash and
 * checked with password_verify.
 */

declare(strict_types=1);

// bcrypt hash of the admin password.
const ADMIN_PASSWORD_HASH = '$2y$10$ZQhuyX1vjHoEKY1QTFHzyO1j6bZcjzbWTum/fGuiiuz/NWxsuE7zG';

const LOGIN_MAX_ATTEMPTS = 5;
const LOGIN_LOCKOUT_SECONDS = 300;
const SESSION_IDLE_SECONDS = 3600;

require_once __DIR__ . '/lib/helpers.php';
require_once __DIR__ . '/lib/view_helpers.php';
require_once __DIR__ . '/lib/PortfolioStore.php';
require_once __DIR__ . '/lib/Rollup.php';
require_once __DIR__ . '/lib/Dashboard.php';
require_once __DIR__ . '/lib/Conversations.php';
require_once __DIR__ . '/lib/Messages.php';
require_once __DIR__ . '/../backend/config/configDatabase.php';
require_once __DIR__ . '/../backend/config/configApp.php';
require_once __DIR__ . '/../backend/models/MessageModel.php';
require_once __DIR__ . '/../backend/lib/Notifier.php';

$isHttps = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off')
    || (isset($_SERVER['HTTP_X_FORWARDED_PROTO']) && $_SERVER['HTTP_X_FORWARDED_PROTO'] === 'https');

session_name('portfolio_admin');
session_set_cookie_params(array(
    'lifetime' => 0,
    'path' => dirname($_SERVER['SCRIPT_NAME']),
    'secure' => $isHttps,
    'httponly' => true,
    'samesite' => 'Strict',
));
session_start();

header('X-Frame-Options: DENY');
header('X-Content-Type-Options: nosniff');
header('Referrer-Policy: no-referrer');
header('Cache-Control: no-store');

// ---------------------------------------------------------------- session ---

function admin_is_authenticated(): bool
{
    if (empty($_SESSION['admin_authenticated'])) {
        return false;
    }
    if (isset($_SESSION['last_seen']) && time() - $_SESSION['last_seen'] > SESSION_IDLE_SECONDS) {
        admin_logout();
        return false;
    }
    $_SESSION['last_seen'] = time();
    return true;
}

function admin_logout(): void
{
    $_SESSION = array();
    if (ini_get('session.use_cookies')) {
        $params = session_get_cookie_params();
        setcookie(session_name(), '', time() - 42000, $params['path'], $params['domain'], $params['secure'], $params['httponly']);
    }
    session_destroy();
}

function admin_csrf_token(): string
{
    if (empty($_SESSION['csrf'])) {
        $_SESSION['csrf'] = bin2hex(random_bytes(32));
    }
    return $_SESSION['csrf'];
}

function admin_check_csrf(): bool
{
    return !empty($_SESSION['csrf'])
        && isset($_POST['csrf'])
        && hash_equals($_SESSION['csrf'], (string)$_POST['csrf']);
}

function admin_lockout_remaining(): int
{
    if (empty($_SESSION['login_locked_until'])) {
        return 0;
    }
    return max(0, $_SESSION['login_locked_until'] - time());
}

// ---------------------------------------------------------------- actions ---

$loginError = '';
$flash = isset($_SESSION['flash']) ? $_SESSION['flash'] : null;
unset($_SESSION['flash']);

if (isset($_GET['logout'])) {
    admin_logout();
    header('Location: ' . $_SERVER['SCRIPT_NAME']);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] === 'POST' && isset($_POST['action']) && $_POST['action'] === 'login') {
    $remaining = admin_lockout_remaining();
    if ($remaining > 0) {
        $loginError = 'Too many attempts. Try again in ' . ceil($remaining / 60) . ' minute(s).';
    } elseif (!admin_check_csrf()) {
        $loginError = 'Your session expired. Please try again.';
    } elseif (password_verify((string)($_POST['password'] ?? ''), ADMIN_PASSWORD_HASH)) {
        session_regenerate_id(true);
        $_SESSION['admin_authenticated'] = true;
        $_SESSION['last_seen'] = time();
        unset($_SESSION['login_attempts'], $_SESSION['login_locked_until'], $_SESSION['csrf']);
        header('Location: ' . $_SERVER['SCRIPT_NAME']);
        exit;
    } else {
        usleep(400000); // Slow down guessing.
        $_SESSION['login_attempts'] = (int)($_SESSION['login_attempts'] ?? 0) + 1;
        if ($_SESSION['login_attempts'] >= LOGIN_MAX_ATTEMPTS) {
            $_SESSION['login_locked_until'] = time() + LOGIN_LOCKOUT_SECONDS;
            $_SESSION['login_attempts'] = 0;
            $loginError = 'Too many attempts. Locked for ' . (LOGIN_LOCKOUT_SECONDS / 60) . ' minutes.';
        } else {
            $left = LOGIN_MAX_ATTEMPTS - $_SESSION['login_attempts'];
            $loginError = 'Incorrect password. ' . $left . ' attempt(s) left.';
        }
    }
}

// ------------------------------------------------------------- login view ---

if (!admin_is_authenticated()) {
    $csrf = admin_csrf_token();
    include __DIR__ . '/views/login.php';
    exit;
}

// ------------------------------------------------------------------ setup ---

$view = (string)($_GET['view'] ?? 'overview');
if ($view === 'insights') {
    $view = 'overview'; // the old name, in bookmarks
}
if (!in_array($view, array('overview', 'conversations', 'session', 'content', 'messages'), true)) {
    $view = 'overview';
}
$self = $_SERVER['SCRIPT_NAME'];
$store = new PortfolioStore(__DIR__ . '/../data/portfolio.json', __DIR__ . '/../data/backups');

/** The tracking database, or null with $dbError set when it can't be reached. */
function admin_db(?string &$error): ?mysqli
{
    mysqli_report(MYSQLI_REPORT_OFF);
    $db = @new mysqli(DB_HOST, DB_USERNAME, DB_PASSWORD, DB_DATABASE);
    if ($db->connect_error) {
        $error = 'The tracking database could not be reached (' . $db->connect_error . '). Check backend/config/configDatabase.php.';
        return null;
    }
    $db->set_charset('utf8mb4');
    // The admin's days follow ANALYTICS_UTC_OFFSET, not the host's clock: the
    // session's time zone decides CURDATE() and how stored times read back.
    if (preg_match('/^[+-](0\d|1[0-4]):[0-5]\d$/', ANALYTICS_UTC_OFFSET)) {
        $db->query("SET time_zone = '" . ANALYTICS_UTC_OFFSET . "'");
    }
    // Every time the admin shows is on that clock: PHP follows its offset
    // (whole hours; a half-hour zone stays as PHP has it).
    $offset = $db->query('SELECT TIMESTAMPDIFF(MINUTE, UTC_TIMESTAMP(), NOW())');
    $minutes = $offset ? (int)$offset->fetch_row()[0] : 0;
    if ($minutes % 60 === 0 && abs($minutes) <= 14 * 60) {
        $hours = (int)($minutes / 60);
        // Etc/GMT zones are named with the sign reversed: Etc/GMT-6 is UTC+6.
        date_default_timezone_set($hours === 0 ? 'UTC' : 'Etc/GMT' . ($hours > 0 ? '-' : '+') . abs($hours));
    }
    return $db;
}

// ---------------------------------------------------------------- actions ---

/*
 * One step of building the daily summaries, for the page's own script: it is
 * called again after each answer until "ready", with no page reloads. A few
 * bytes of JSON each time; each call stays inside Rollup::TIME_BUDGET.
 */
if ($_SERVER['REQUEST_METHOD'] === 'POST' && ($_POST['action'] ?? '') === 'build_summaries') {
    header('Content-Type: application/json');
    if (!admin_check_csrf()) {
        http_response_code(403);
        echo json_encode(array('error' => 'Your session expired. Reload the page.'));
        exit;
    }
    $buildError = null;
    $db = admin_db($buildError);
    if (!$db) {
        http_response_code(503);
        echo json_encode(array('error' => $buildError));
        exit;
    }
    try {
        $portfolio = null;
        try {
            $portfolio = $store->load();
        } catch (Throwable $exception) {
            $portfolio = null;
        }
        echo json_encode((new Rollup($db, PROFILE_ID, $portfolio))->refresh());
    } catch (Throwable $exception) {
        http_response_code(500);
        echo json_encode(array('error' => 'The summaries could not be built: ' . $exception->getMessage()));
    }
    exit;
}

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    $action = $_POST['action'] ?? '';
    if (!admin_check_csrf()) {
        $_SESSION['flash'] = array('type' => 'error', 'message' => 'Your session expired before that went through. Nothing was changed: please try again.');
        header('Location: ' . $self . '?' . http_build_query($_GET));
        exit;
    }

    if ($action === 'save_section') {
        $section = (string)($_POST['section'] ?? '');
        $raw = (string)($_POST['json'] ?? '');
        $back = $self . '?view=content&section=' . rawurlencode($section);
        try {
            $data = $store->load();
            if (!array_key_exists($section, admin_sections()) || !array_key_exists($section, $data)) {
                throw new RuntimeException('Unknown section.');
            }
            $value = json_decode($raw, true);
            if ($value === null && trim($raw) !== 'null') {
                throw new RuntimeException('That is not valid JSON: ' . json_last_error_msg() . '.');
            }
            $problems = admin_validate_section($section, $value, $data);
            if ($problems) {
                $_SESSION['flash'] = array('type' => 'error', 'message' => 'Not saved.', 'list' => $problems);
                $_SESSION['draft'] = array('section' => $section, 'json' => $raw);
            } else {
                $store->saveSection($section, $raw);
                $_SESSION['flash'] = array('type' => 'success', 'message' => 'Saved "' . $section . '" to data/portfolio.json. The previous version is in data/backups.');
            }
        } catch (Throwable $exception) {
            $_SESSION['flash'] = array('type' => 'error', 'message' => 'Not saved: ' . $exception->getMessage());
            $_SESSION['draft'] = array('section' => $section, 'json' => $raw);
        }
        header('Location: ' . $back);
        exit;
    }

    if ($action === 'test_notification') {
        $result = Notifier::test();
        $_SESSION['flash'] = array('type' => $result['ok'] ? 'success' : 'error', 'message' => 'Discord: ' . $result['detail']);
        header('Location: ' . $self . '?view=messages');
        exit;
    }

    if ($action === 'archive_message') {
        $db = admin_db($dbError);
        if ($db) {
            Messages::archive($db, PROFILE_ID, (int)($_POST['id'] ?? 0));
            $_SESSION['flash'] = array('type' => 'success', 'message' => 'Message archived.');
        }
        header('Location: ' . $self . '?view=messages');
        exit;
    }
}

// ------------------------------------------------------------------ views ---

$csrf = admin_csrf_token();
$dbError = null;
$db = $view === 'content' ? null : admin_db($dbError);

// Contact messages whose Discord notification did not go out (Discord was down,
// the network failed) are tried again whenever the admin is opened, for a day.
// It stops at the first failure, so a page waits for one timeout at most.
if ($db) {
    try {
        Notifier::retryWaiting(new MessageModel($db), PROFILE_ID);
    } catch (Throwable $exception) {
        error_log('admin: notification retry failed: ' . $exception->getMessage());
    }
}

/** Project slug => name, for the analytics. */
function admin_project_names(?array $portfolio): array
{
    $names = array();
    foreach (($portfolio['projects'] ?? array()) as $project) {
        if (!empty($project['slug'])) {
            $names[$project['slug']] = (string)($project['name'] ?? $project['slug']);
        }
    }
    return $names;
}

$portfolio = null;
try {
    $portfolio = $store->load();
} catch (Throwable $exception) {
    $portfolio = null;
}

// The analytics views bring the daily summaries up to date first: the days
// that received new rows since the last visit (see lib/Rollup.php). A page
// spends at most a few seconds on it, which covers the usual day; a longer
// backlog (the first run) is built by the page's script through the
// build_summaries action above, with a progress bar, and no page reloads.
$summary = null;
if ($db && in_array($view, array('overview', 'conversations', 'session'), true)) {
    try {
        $summary = (new Rollup($db, PROFILE_ID, $portfolio))->refresh(3.0);
    } catch (Throwable $exception) {
        $dbError = 'The summaries could not be built: ' . $exception->getMessage() . ' Has backend/sql/migrations/2026-12-11_batched_tracking.sql been run?';
    }
}

// The sidebar's counts.
$counts = array('conversations' => null, 'messages' => null);
if ($db && !$dbError) {
    try {
        $counts['conversations'] = (new Conversations($db, PROFILE_ID))->recentCount(7);
        $counts['messages'] = Messages::count($db, PROFILE_ID);
    } catch (Throwable $exception) {
        // The counts are a nicety; the page still works without them.
    }
}

if ($view === 'overview') {
    $days = (int)($_GET['days'] ?? 30);
    $days = in_array($days, array(1, 7, 30, 90, 365), true) ? $days : 30;
    $overview = null;
    // While the summaries are still being built the page shows only the progress: no queries.
    if ($db && !$dbError && (!$summary || $summary['ready'])) {
        try {
            $overview = (new Dashboard($db, PROFILE_ID, $days, admin_project_names($portfolio)))->all();
        } catch (Throwable $exception) {
            $dbError = 'The overview could not be read: ' . $exception->getMessage();
        }
    }
    $content = __DIR__ . '/views/overview.php';
} elseif ($view === 'conversations') {
    $range = (int)($_GET['days'] ?? 30);
    $range = in_array($range, array(7, 30, 90, 0), true) ? $range : 30;
    $filter = in_array($_GET['filter'] ?? '', array('web', 'error', 'returning'), true) ? $_GET['filter'] : 'all';
    $query = mb_substr(trim((string)($_GET['q'] ?? '')), 0, 100);
    $before = (string)($_GET['before'] ?? '');
    $list = array('chats' => array(), 'next' => null);
    $thread = null;
    if ($db && !$dbError) {
        try {
            $conversations = new Conversations($db, PROFILE_ID);
            $list = $conversations->list($range, $query, $filter, $before);
            $chatId = (string)($_GET['chat'] ?? ($list['chats'][0]['chat_id'] ?? ''));
            $thread = $chatId !== '' ? $conversations->chat($chatId) : null;
        } catch (Throwable $exception) {
            $dbError = 'The conversations could not be read: ' . $exception->getMessage();
        }
    }
    $content = __DIR__ . '/views/conversations.php';
} elseif ($view === 'session') {
    $visit = null;
    if ($db && !$dbError) {
        try {
            $visit = (new Conversations($db, PROFILE_ID))->session((string)($_GET['key'] ?? ''));
        } catch (Throwable $exception) {
            $dbError = 'The visit could not be read: ' . $exception->getMessage();
        }
    }
    $names = admin_project_names($portfolio);
    $content = __DIR__ . '/views/session.php';
} elseif ($view === 'content') {
    $loadError = '';
    try {
        $portfolio = $store->load();
    } catch (Throwable $exception) {
        $portfolio = null;
        $loadError = $exception->getMessage();
    }
    $sections = admin_sections();
    $section = (string)($_GET['section'] ?? 'projects');
    if (!array_key_exists($section, $sections)) {
        $section = 'projects';
    }
    $draft = (isset($_SESSION['draft']) && $_SESSION['draft']['section'] === $section) ? $_SESSION['draft']['json'] : null;
    unset($_SESSION['draft']);
    $content = __DIR__ . '/views/content.php';
} else {
    $messages = $db ? Messages::list($db, PROFILE_ID) : array();
    $content = __DIR__ . '/views/messages.php';
}

include __DIR__ . '/views/layout.php';
