<?php

/** Reads and writes data/portfolio.json, keeping timestamped backups of every save. */
class PortfolioStore
{
    private $path;
    private $backupDir;
    private $keepBackups;

    public function __construct(string $path, string $backupDir, int $keepBackups = 30)
    {
        $this->path = $path;
        $this->backupDir = $backupDir;
        $this->keepBackups = $keepBackups;
    }

    public function lastModified(): ?int
    {
        return file_exists($this->path) ? filemtime($this->path) : null;
    }

    public function load(): array
    {
        if (!file_exists($this->path)) {
            throw new RuntimeException('portfolio.json not found at ' . $this->path);
        }
        $data = json_decode((string)file_get_contents($this->path), true);
        if (!is_array($data) || !isset($data['projects'], $data['person'])) {
            throw new RuntimeException('portfolio.json is not valid JSON, or has no "person" and "projects".');
        }
        return $data;
    }

    /** One section as pretty JSON, decoded without arrays so {} stays {}. */
    public function sectionJson(string $section): string
    {
        $doc = json_decode((string)file_get_contents($this->path));
        $value = is_object($doc) && property_exists($doc, $section) ? $doc->{$section} : null;
        $json = json_encode($value, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
        return preg_replace_callback('/^( {4})+/m', function ($m) {
            return str_repeat('  ', strlen($m[0]) / 4);
        }, $json);
    }

    /**
     * Replaces one top-level section, keeping JSON objects as objects
     * ({} must not come back as []), and stamps meta.updated.
     */
    public function saveSection(string $section, string $json): void
    {
        $doc = json_decode((string)file_get_contents($this->path));
        $value = json_decode($json);
        if (!is_object($doc) || ($value === null && trim($json) !== 'null')) {
            throw new RuntimeException('The data could not be read as JSON.');
        }
        $doc->{$section} = $value;
        if (isset($doc->meta) && is_object($doc->meta)) {
            $doc->meta->updated = date('Y-m-d');
        }
        $this->write($doc);
    }

    /** Backs up the current file, then writes atomically. */
    private function write($data): void
    {
        $this->backup();
        $json = json_encode($data, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
        if ($json === false) {
            throw new RuntimeException('Could not encode the data: ' . json_last_error_msg());
        }
        // Two-space indent, like the file is written by hand.
        $json = preg_replace_callback('/^( {4})+/m', function ($m) {
            return str_repeat('  ', strlen($m[0]) / 4);
        }, $json);
        $temp = $this->path . '.tmp';
        if (file_put_contents($temp, $json . "\n") === false) {
            throw new RuntimeException('Could not write ' . $temp . ': check folder permissions.');
        }
        if (!rename($temp, $this->path)) {
            @unlink($temp);
            throw new RuntimeException('Could not replace ' . $this->path);
        }
    }

    private function backup(): void
    {
        if (!file_exists($this->path)) {
            return;
        }
        if (!is_dir($this->backupDir) && !mkdir($this->backupDir, 0755, true)) {
            return; // A missing backup folder must not block a save.
        }
        @copy($this->path, $this->backupDir . '/portfolio-' . date('Ymd-His') . '.json');
        $files = glob($this->backupDir . '/portfolio-*.json') ?: array();
        sort($files);
        for ($i = 0; $i < count($files) - $this->keepBackups; $i++) {
            @unlink($files[$i]);
        }
    }
}
