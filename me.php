<?php
/** GET -> siapa yang sedang login (dipanggil sekali saat halaman dibuka). */
require __DIR__ . '/_init.php';

$u = userSaatIni();
if (!$u) {
    jsonOut(['ok' => true, 'user' => null]);
}

if (empty($_SESSION['csrf'])) {
    $_SESSION['csrf'] = bin2hex(random_bytes(32));
}

jsonOut([
    'ok'   => true,
    'user' => ['username' => $u['username'], 'role' => $u['role'], 'name' => $u['nama']],
    'csrf' => $_SESSION['csrf'],
]);
