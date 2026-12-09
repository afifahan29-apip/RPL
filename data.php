<?php
/**
 * GET -> data untuk halaman setelah login.
 * Admin  : semua data.
 * Mahasiswa: hanya pengajuan, hunian, pembayaran, dan akun miliknya sendiri.
 */
require __DIR__ . '/_init.php';

$u = wajibLogin();
$pdo = db();

if ($u['role'] === 'admin') {
    $apps = $pdo->query('SELECT * FROM pengajuan ORDER BY id')->fetchAll();
    $res  = $pdo->query('SELECT * FROM penghuni ORDER BY id')->fetchAll();
    $pay  = $pdo->query('SELECT * FROM pembayaran ORDER BY id')->fetchAll();
    $usr  = $pdo->query('SELECT username, role, nama FROM users ORDER BY username')->fetchAll();
} else {
    $st = $pdo->prepare('SELECT * FROM pengajuan WHERE username = ? ORDER BY id');
    $st->execute([$u['username']]);
    $apps = $st->fetchAll();

    $st = $pdo->prepare('SELECT * FROM penghuni WHERE username = ? ORDER BY id');
    $st->execute([$u['username']]);
    $res = $st->fetchAll();

    $st = $pdo->prepare(
        'SELECT p.* FROM pembayaran p JOIN penghuni h ON h.id = p.penghuni_id
         WHERE h.username = ? ORDER BY p.id'
    );
    $st->execute([$u['username']]);
    $pay = $st->fetchAll();

    $usr = [$u];
}

jsonOut([
    'ok'        => true,
    'rooms'     => daftarKamar(),
    'apps'      => array_map('petaPengajuan', $apps),
    'residents' => array_map('petaPenghuni', $res),
    'payments'  => array_map('petaPembayaran', $pay),
    'users'     => array_map(function ($x) {
        return ['username' => $x['username'], 'role' => $x['role'], 'name' => $x['nama']];
    }, $usr),
]);
