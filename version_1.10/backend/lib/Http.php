<?php
// Small helpers shared by every endpoint.

class Http
{
    public static function cors($methods = 'POST, OPTIONS')
    {
        header('Access-Control-Allow-Origin: *');
        header('Access-Control-Allow-Methods: ' . $methods);
        header('Access-Control-Allow-Headers: Origin, X-Requested-With, Content-Type, Accept');
        header('Content-Type: application/json');
    }

    /** Answers CORS preflight requests and stops. */
    public static function handlePreflight()
    {
        if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
            http_response_code(204);
            exit;
        }
    }

    public static function json($payload, $statusCode = 200)
    {
        http_response_code($statusCode);
        echo json_encode($payload);
        exit;
    }

    /**
     * Sends a JSON answer and closes the response, but lets the script carry on
     * (with slower work the client need not wait for, like a notification).
     * The caller exits when that work is done.
     */
    public static function jsonAndContinue($payload, $statusCode = 200)
    {
        ignore_user_abort(true);
        $body = json_encode($payload);
        http_response_code($statusCode);
        header('Content-Length: ' . strlen($body));
        header('Connection: close');
        echo $body;
        // PHP-FPM and LiteSpeed close the response here; elsewhere (PHP's own
        // test server) the client may wait for the rest, which is at most the
        // notifier's 3 second limit.
        if (function_exists('fastcgi_finish_request')) {
            fastcgi_finish_request();
            return;
        }
        if (function_exists('litespeed_finish_request')) {
            litespeed_finish_request();
            return;
        }
        while (ob_get_level() > 0) {
            ob_end_flush();
        }
        flush();
    }

    public static function error($message, $statusCode = 400)
    {
        self::json(array('success' => false, 'message' => $message), $statusCode);
    }

    /** Reads a JSON request body, falling back to form encoded input. */
    public static function input()
    {
        $raw = file_get_contents('php://input');
        $decoded = json_decode($raw, true);
        if (is_array($decoded)) {
            return $decoded;
        }
        return $_POST;
    }
}
