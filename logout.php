<?php
/** POST -> keluar (hapus sesi di server). */
require __DIR__ . '/_init.php';

wajibPost();
$_SESSION = [];
if (ini_get('session.use_cookies')) {
    $p = session_get_cookie_params();
    setcookie(session_name(), '', time() - 42000, $p['path'], $p['domain'], $p['secure'], $p['httponly']);
}
session_destroy();

jsonOut(['ok' => true]);
