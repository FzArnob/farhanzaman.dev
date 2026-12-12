<?php

class MessageModel
{
    /** direct_messages.notified: waiting, sent to Discord, or summed up in a "busy hour" note. */
    const PENDING = 0;
    const SENT = 1;
    const COVERED = 2;

    private $conn;

    public function __construct($conn)
    {
        $this->conn = $conn;
    }

    /** Stores one contact form submission. */
    public function sendDirectMessage($profileId, $name, $email, $subject, $message)
    {
        $stmt = $this->conn->prepare(
            'INSERT INTO direct_messages (name, email, subject, message, fk_profile_id) VALUES (?, ?, ?, ?, ?)'
        );
        $stmt->bind_param('sssss', $name, $email, $subject, $message, $profileId);

        if ($stmt->execute()) {
            $data = array(
                'id' => $stmt->insert_id,
                'name' => $name,
                'email' => $email,
                'subject' => $subject,
            );
            $stmt->close();
            return array('success' => true, 'message' => 'Success: add', 'data' => $data);
        }

        $error = $stmt->error;
        $stmt->close();
        return array('success' => false, 'message' => 'Error: ' . $error);
    }

    /* ------------------------------------------------- notifications */

    /** Notifications sent in the last hour (the "busy hour" note not counted). */
    public function sentLastHour(string $profileId): int
    {
        return (int)$this->scalar(
            'SELECT COUNT(*) FROM direct_messages WHERE fk_profile_id = ? AND notified = ' . self::SENT . ' AND notified_at >= NOW() - INTERVAL 1 HOUR',
            $profileId
        );
    }

    /** Whether a "busy hour" note already went out in the last hour. */
    public function coveredLastHour(string $profileId): bool
    {
        return (bool)$this->scalar(
            'SELECT COUNT(*) FROM direct_messages WHERE fk_profile_id = ? AND notified = ' . self::COVERED . ' AND notified_at >= NOW() - INTERVAL 1 HOUR',
            $profileId
        );
    }

    /** Messages received in the last hour. */
    public function receivedLastHour(string $profileId): int
    {
        return (int)$this->scalar(
            'SELECT COUNT(*) FROM direct_messages WHERE fk_profile_id = ? AND created >= NOW() - INTERVAL 1 HOUR',
            $profileId
        );
    }

    public function markNotified(int $id, int $how): void
    {
        $stmt = $this->conn->prepare('UPDATE direct_messages SET notified = ?, notified_at = NOW() WHERE message_id = ?');
        $stmt->bind_param('ii', $how, $id);
        $stmt->execute();
        $stmt->close();
    }

    /** Messages of the last day whose notification has not gone out, oldest first. */
    public function waiting(string $profileId, int $limit): array
    {
        $stmt = $this->conn->prepare(
            'SELECT message_id AS id, name, email, subject, message, created FROM direct_messages
             WHERE fk_profile_id = ? AND notified = ' . self::PENDING . ' AND delete_flag = 0 AND created >= NOW() - INTERVAL 1 DAY
             ORDER BY created, message_id LIMIT ?'
        );
        $stmt->bind_param('si', $profileId, $limit);
        $stmt->execute();
        $rows = $stmt->get_result()->fetch_all(MYSQLI_ASSOC);
        $stmt->close();
        return $rows;
    }

    private function scalar(string $sql, string $profileId)
    {
        $stmt = $this->conn->prepare($sql);
        $stmt->bind_param('s', $profileId);
        $stmt->execute();
        $row = $stmt->get_result()->fetch_row();
        $stmt->close();
        return $row ? $row[0] : null;
    }
}
