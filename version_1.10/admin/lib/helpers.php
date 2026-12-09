<?php

function e($value): string
{
    return htmlspecialchars((string)$value, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
}

/** Sections of portfolio.json, in the order the editor lists them, with a one-line purpose. */
function admin_sections(): array
{
    return array(
        'person' => 'Name, location, photo, resume and links',
        'positioning' => 'Headline, roles, intro, thesis, About, principles, availability',
        'numbers' => 'The proof strip under the thesis',
        'projects' => 'Every project: summary, stack, architecture, engineering (title, problem, fix, optional result), features, results. Screenshots go in media.images: a path, or {"src": ..., "caption": ...}; the first leads the page',
        'career' => 'Roles, from newest',
        'approach' => 'How I work: six steps',
        'focus' => 'What I do: three panels (title and one line each)',
        'build_layers' => 'Build layers: not on the site, SyncBot only',
        'loop' => 'How a living tool works',
        'work_agents' => 'Agent names on the threads behind Selected work',
        'education' => 'Schools and degrees',
        'research' => 'Research and thesis',
        'certifications' => 'Certificates',
        'problem_solving' => 'Competitive programming profiles',
        'activities' => 'Along the way',
        'toolbox' => 'Tools, with the year you started',
        'art' => 'The gallery',
        'gaming' => 'Gaming channel',
        'ideas' => 'Product ideas (hidden while empty)',
        'testimonials' => 'Quotes (hidden while empty)',
        'contact' => 'Contact section',
        'syncbot' => 'SyncBot: suggested questions; idle_gap_seconds (pause between its little animations on the corner button) and chat_idle_gap_seconds (the same at the top of an empty chat); 0 turns them off',
        'resume' => 'Resume: its own wording (summary, skills, bullets, project text). Facts come from the other sections. Supports **bold**, [text](url) and {years} {projects} {gaming_channel} {gaming_url} {gaming_views}',
        'meta' => 'Groups and version',
        'site' => 'Profile id and site address (used by the APIs)',
    );
}

/** A short name for one item of a list section. */
function admin_item_label($item): string
{
    if (!is_array($item)) {
        return (string)$item;
    }
    foreach (array('name', 'title', 'org', 'degree', 'label', 'site', 'quote', 'text') as $key) {
        if (!empty($item[$key]) && is_string($item[$key])) {
            return $item[$key];
        }
    }
    return 'Item';
}

/** Checks a section before it is written. Returns error messages; empty means fine. */
function admin_validate_section(string $name, $value, array $data): array
{
    $errors = array();
    $before = $data[$name] ?? null;
    if (is_array($before) && array_keys($before) === range(0, count($before) - 1) && count($before) > 0) {
        if (!is_array($value) || ($value && array_keys($value) !== range(0, count($value) - 1))) {
            $errors[] = 'This section is a list: keep the outer [ ].';
            return $errors;
        }
    } elseif (is_array($before) && !is_array($value)) {
        $errors[] = 'This section is an object: keep the outer { }.';
        return $errors;
    }

    if ($name === 'projects') {
        $groups = array_keys($data['meta']['groups'] ?? array());
        $slugs = array();
        foreach ($value as $i => $p) {
            $at = 'Project ' . ($i + 1) . (isset($p['name']) ? ' (' . $p['name'] . ')' : '');
            foreach (array('slug', 'name', 'group', 'tagline') as $key) {
                if (empty($p[$key]) || !is_string($p[$key])) {
                    $errors[] = "$at: \"$key\" is missing.";
                }
            }
            foreach (($p['engineering'] ?? array()) as $j => $item) {
                foreach (array('title', 'problem', 'fix') as $key) {
                    if (empty($item[$key]) || !is_string($item[$key])) {
                        $errors[] = "$at: engineering " . ($j + 1) . " needs \"$key\".";
                    }
                }
            }
            if (!empty($p['slug'])) {
                if (!preg_match('/^[a-z0-9-]+$/', $p['slug'])) {
                    $errors[] = "$at: slug may use only a-z, 0-9 and dashes.";
                }
                if (isset($slugs[$p['slug']])) {
                    $errors[] = "$at: slug \"{$p['slug']}\" is used twice.";
                }
                $slugs[$p['slug']] = true;
            }
            if (!empty($p['group']) && $groups && !in_array($p['group'], $groups, true)) {
                $errors[] = "$at: group \"{$p['group']}\" is not one of " . implode(', ', $groups) . '.';
            }
            if (empty($p['period']['start']) || !preg_match('/^\d{4}(-(0[1-9]|1[0-2]))?$/', (string)$p['period']['start'])) {
                $errors[] = "$at: period.start should look like 2025-09 or 2025.";
            }
            if (!empty($p['period']['end']) && !preg_match('/^\d{4}(-(0[1-9]|1[0-2]))?$/', (string)$p['period']['end'])) {
                $errors[] = "$at: period.end should look like 2025-09, 2025 or null.";
            }
        }
    }
    if ($name === 'syncbot' && is_array($value)) {
        foreach (array('idle_gap_seconds', 'chat_idle_gap_seconds') as $key) {
            if (!array_key_exists($key, $value)) {
                continue;
            }
            $gap = $value[$key];
            if (!is_int($gap) && !is_float($gap)) {
                $errors[] = "$key must be a number of seconds, like 4.";
            } elseif ($gap < 0 || $gap > 600) {
                $errors[] = "$key must be between 0 (animations off) and 600.";
            }
        }
    }
    if (in_array($name, array('career', 'education'), true)) {
        foreach ($value as $i => $item) {
            if (empty($item['period']['start'])) {
                $errors[] = ucfirst($name) . ' ' . ($i + 1) . ': period.start is missing.';
            }
        }
    }
    return $errors;
}
