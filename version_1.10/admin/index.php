<?php
/**
 * The site's admin: Insights (visitor tracking), Content (data/portfolio.json)
 * and Messages (the contact form).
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
require_once __DIR__ . '/lib/PortfolioStore.php';
require_once __DIR__ . '/lib/Insights.php';
require_once __DIR__ . '/../backend/config/configDatabase.php';
require_once __DIR__ . '/../backend/config/configApp.php';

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

$view = in_array($_GET['view'] ?? '', array('insights', 'content', 'messages'), true) ? $_GET['view'] : 'insights';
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
    return $db;
}

// ---------------------------------------------------------------- actions ---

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

    if ($action === 'archive_message') {
        $db = admin_db($dbError);
        if ($db) {
            Insights::archiveMessage($db, PROFILE_ID, (int)($_POST['id'] ?? 0));
            $_SESSION['flash'] = array('type' => 'success', 'message' => 'Message archived.');
        }
        header('Location: ' . $self . '?view=messages');
        exit;
    }
}

// ------------------------------------------------------------------ views ---

$csrf = admin_csrf_token();
$dbError = null;

if ($view === 'insights') {
    $days = (int)($_GET['days'] ?? 30);
    $days = in_array($days, array(1, 7, 30, 90, 365), true) ? $days : 30;
    $db = admin_db($dbError);
    $insights = $db ? (new Insights($db, PROFILE_ID, $days))->all() : null;
    if (isset($_GET['format']) && $_GET['format'] === 'json') {
        header('Content-Type: application/json');
        echo json_encode($insights);
        exit;
    }
    $portfolio = null;
    try {
        $portfolio = $store->load();
    } catch (Throwable $exception) {
        $portfolio = null;
    }
    $content = __DIR__ . '/views/insights.php';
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
    $db = admin_db($dbError);
    $messages = $db ? Insights::messages($db, PROFILE_ID) : array();
    $content = __DIR__ . '/views/messages.php';
}

include __DIR__ . '/views/layout.php';
