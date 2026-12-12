<?php

/** Messages sent through the contact form (direct_messages). */
class Messages
{
    public static function list(mysqli $db, string $profile, int $limit = 200): array
    {
        $stmt = $db->prepare(
            'SELECT message_id AS id, name, email, subject, message, created, notified, notified_at FROM direct_messages
             WHERE fk_profile_id = ? AND delete_flag = 0 ORDER BY created DESC LIMIT ?'
        );
        if (!$stmt) {
            return array();
        }
        $stmt->bind_param('si', $profile, $limit);
        $stmt->execute();
        $rows = $stmt->get_result()->fetch_all(MYSQLI_ASSOC);
        $stmt->close();
        return $rows;
    }

    public static function count(mysqli $db, string $profile): int
    {
        $stmt = $db->prepare('SELECT COUNT(*) FROM direct_messages WHERE fk_profile_id = ? AND delete_flag = 0');
        if (!$stmt) {
            return 0;
        }
        $stmt->bind_param('s', $profile);
        $stmt->execute();
        $row = $stmt->get_result()->fetch_row();
        $stmt->close();
        return (int)($row[0] ?? 0);
    }

    public static function archive(mysqli $db, string $profile, int $id): void
    {
        $stmt = $db->prepare('UPDATE direct_messages SET delete_flag = 1 WHERE message_id = ? AND fk_profile_id = ?');
        if ($stmt) {
            $stmt->bind_param('is', $id, $profile);
            $stmt->execute();
            $stmt->close();
        }
    }
}
