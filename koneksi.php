<?php
/**
 * HUNARA - koneksi database (PDO).
 * Pengaturan bawaan XAMPP: user "root" tanpa password.
 * Pakai di file PHP lain:  require __DIR__ . '/koneksi.php';  $db = db();
 */
const DB_HOST = '127.0.0.1';
const DB_NAME = 'hunara';
const DB_USER = 'root';
const DB_PASS = '';          // XAMPP bawaan kosong. Isi kalau MySQL kamu pakai password.

function db(): PDO
{
    static $pdo = null;
    if ($pdo === null) {
        $dsn = 'mysql:host=' . DB_HOST . ';dbname=' . DB_NAME . ';charset=utf8mb4';
        $pdo = new PDO($dsn, DB_USER, DB_PASS, [
            PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES   => false,
        ]);
    }
    return $pdo;
}
