<?php
// Database credentials. Set the matching environment variables in production to
// override the values baked in here.

// // Local development
define('DB_HOST', 'localhost');
define('DB_USERNAME', 'root');
define('DB_PASSWORD', 'root');
// Same name as production, so a production export imports as it is. Holds the
// generated test data; a migrated copy of production is if0_34434817_portfolio_live
// (start the PHP server with DB_DATABASE set to that name to use it).
define('DB_DATABASE', getenv('DB_DATABASE') ?: 'if0_34434817_portfolio');

// define('DB_HOST', getenv('DB_HOST') ?: 'sql112.infinityfree.com');
// define('DB_USERNAME', getenv('DB_USERNAME') ?: 'if0_34434817');
// define('DB_PASSWORD', getenv('DB_PASSWORD') ?: 'sBvRopmB4I0QGkB');
// define('DB_DATABASE', getenv('DB_DATABASE') ?: 'if0_34434817_portfolio');
