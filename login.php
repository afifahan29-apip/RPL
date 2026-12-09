<?php
/** POST {username, password} -> masuk. Password dicek dengan password_verify (hash bcrypt di tabel users). */
require __DIR__ . '/_init.php';

wajibPost();
$in = bacaJson();
$username = teks($in['username'] ?? '', 30);
$password = (string) ($in['password'] ?? '');

$st = db()->prepare('SELECT username, password_hash, role, nama FROM users WHERE username = ?');
$st->execute([$username]);
$u = $st->fetch();

// Hash cadangan supaya waktu proses sama walau username tidak ada.
$hash = $u ? $u['password_hash'] : '$2y$10$TYhb4vk0JuYk46DX7HFrg.XkHKDOmy5HNe6QCSrBpqajs6vO8VbDS';
$cocok = password_verify($password, $hash) && $u;

if (!$cocok) {
    usleep(500000); // jeda setengah detik untuk memperlambat tebak-tebakan password
    gagal('Username atau password belum cocok. Coba cek lagi, ya.', 401);
}

if (password_needs_rehash($u['password_hash'], PASSWORD_DEFAULT)) {
    $up = db()->prepare('UPDATE users SET password_hash = ? WHERE username = ?');
    $up->execute([password_hash($password, PASSWORD_DEFAULT), $u['username']]);
}

session_regenerate_id(true);
$_SESSION['uid']  = $u['username'];
$_SESSION['last'] = time();
$_SESSION['csrf'] = bin2hex(random_bytes(32));

jsonOut([
    'ok'   => true,
    'user' => ['username' => $u['username'], 'role' => $u['role'], 'name' => $u['nama']],
    'csrf' => $_SESSION['csrf'],
]);
