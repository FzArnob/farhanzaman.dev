<?php
require_once __DIR__ . '/../lib/Http.php';
require_once __DIR__ . '/../lib/Notifier.php';

class MessageController
{
    private $model;

    public function __construct($model)
    {
        $this->model = $model;
    }

    /**
     * Saves the message and answers the visitor, then tells the owner on
     * Discord: the answer never waits for the notification, and a failed
     * notification never fails the message (the admin retries it later).
     */
    public function send($profileId, $name, $email, $subject, $message)
    {
        $result = $this->model->sendDirectMessage($profileId, $name, $email, $subject, $message);
        if (!$result['success']) {
            Http::json($result, 500);
        }
        Http::jsonAndContinue($result, 200);

        try {
            Notifier::notify($this->model, (string)$profileId, array(
                'id' => (int)$result['data']['id'],
                'name' => $name,
                'email' => $email,
                'subject' => $subject,
                'message' => $message,
            ));
        } catch (Throwable $exception) {
            error_log('MessageController: notification failed: ' . $exception->getMessage());
        }
        exit;
    }
}
