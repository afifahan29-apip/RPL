<?php
/**
 * HUNARA - bagian bersama semua file API: sesi, format JSON, dan pengamanan dasar.
 * Dipakai di tiap file API lewat:  require __DIR__ . '/_init.php';
 * Berjalan di PHP 7.4 ke atas (XAMPP versi terbaru sudah cukup).
 */
require_once __DIR__ . '/../koneksi.php';

date_default_timezone_set('Asia/Jakarta');

// Sesi di server berakhir kalau tidak ada permintaan ke API selama 30 menit.
// (Di browser, script.js sudah logout otomatis setelah 15 menit tanpa aktivitas.)
const SESI_IDLE_DETIK = 1800;

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');

session_name('hunara_sid');
session_set_cookie_params([
    'lifetime' => 0,
    'path'     => '/',
    'httponly' => true,
    'samesite' => 'Lax',
    'secure'   => !empty($_SERVER['HTTPS']),
]);
session_start();

if (isset($_SESSION['uid'])) {
    if (time() - (int) ($_SESSION['last'] ?? 0) > SESI_IDLE_DETIK) {
        $_SESSION = [];
        session_regenerate_id(true);
    } else {
        $_SESSION['last'] = time();
    }
}

/* ---------- Respons JSON ---------- */

function jsonOut(array $data, int $code = 200)
{
    http_response_code($code);
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function gagal(string $pesan, int $code = 400)
{
    jsonOut(['ok' => false, 'error' => $pesan], $code);
}

/** Batalkan transaksi yang sedang jalan (kalau ada), lalu kirim pesan gagal. */
function gagalTx(string $pesan, int $code = 400)
{
    if (db()->inTransaction()) {
        db()->rollBack();
    }
    gagal($pesan, $code);
}

// Kesalahan tak terduga: catat di log PHP, jangan bocorkan detail ke pengguna.
set_exception_handler(function ($e) {
    error_log('[HUNARA] ' . get_class($e) . ': ' . $e->getMessage());
    try {
        if (db()->inTransaction()) {
            db()->rollBack();
        }
    } catch (Throwable $t) {
        // koneksi database memang sedang bermasalah, abaikan
    }
    gagal('Terjadi kesalahan di server. Coba lagi sebentar, ya.', 500);
});

/* ---------- Permintaan masuk ---------- */

function wajibPost()
{
    if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
        gagal('Metode permintaan tidak diizinkan.', 405);
    }
}

function bacaJson(): array
{
    $raw = file_get_contents('php://input');
    if ($raw === false || $raw === '') {
        return [];
    }
    $data = json_decode($raw, true);
    if (!is_array($data)) {
        gagal('Data yang dikirim tidak valid.');
    }
    return $data;
}

/* ---------- Login, peran, dan token CSRF ---------- */

function userSaatIni(): ?array
{
    if (empty($_SESSION['uid'])) {
        return null;
    }
    $st = db()->prepare('SELECT username, role, nama FROM users WHERE username = ?');
    $st->execute([$_SESSION['uid']]);
    $u = $st->fetch();
    return $u ?: null;
}

function wajibLogin(): array
{
    $u = userSaatIni();
    if (!$u) {
        gagal('Silakan masuk dulu.', 401);
    }
    return $u;
}

function wajibRole(string $role): array
{
    $u = wajibLogin();
    if ($u['role'] !== $role) {
        gagal('Kamu tidak punya akses untuk aksi ini.', 403);
    }
    return $u;
}

function cekCsrf()
{
    $token = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? '';
    if (empty($_SESSION['csrf']) || !hash_equals($_SESSION['csrf'], $token)) {
        gagal('Token keamanan tidak cocok. Muat ulang halaman, ya.', 403);
    }
}

/** Untuk semua aksi yang mengubah data: harus POST, sudah login dengan peran yang benar, dan token CSRF cocok. */
function aksiTulis(string $role): array
{
    wajibPost();
    $u = wajibRole($role);
    cekCsrf();
    return [$u, bacaJson()];
}

/* ---------- Validasi kecil-kecilan ---------- */

function teks($nilai, int $maks): string
{
    return mb_substr(trim((string) $nilai), 0, $maks);
}

function tanggalValid($s): bool
{
    if (!is_string($s)) {
        return false;
    }
    $d = DateTime::createFromFormat('Y-m-d', $s);
    return $d !== false && $d->format('Y-m-d') === $s;
}

function hariIni(): string
{
    return date('Y-m-d');
}

/** Tambahan untuk SELECT di dalam transaksi supaya baris terkunci (MySQL saja). */
function kunci(): string
{
    return db()->getAttribute(PDO::ATTR_DRIVER_NAME) === 'mysql' ? ' FOR UPDATE' : '';
}

/* ---------- Pengubah bentuk data: kolom database -> bentuk yang dipakai script.js ---------- */

function daftarKamar(): array
{
    $rows = db()->query(
        'SELECT no_kamar, kapasitas, fasilitas, terisi FROM v_status_kamar ORDER BY no_kamar'
    )->fetchAll();
    return array_map(function ($r) {
        return [
            'no'     => $r['no_kamar'],
            'cap'    => (int) $r['kapasitas'],
            'fac'    => $r['fasilitas'],
            'terisi' => (int) $r['terisi'],
        ];
    }, $rows);
}

function petaPengajuan(array $r): array
{
    return [
        'id'     => (int) $r['id'],
        'user'   => $r['username'],
        'room'   => $r['no_kamar'],
        'date'   => $r['tanggal_pengajuan'],
        'start'  => $r['mulai'],
        'end'    => $r['selesai'],
        'kelas'  => $r['kelas'],
        'phone'  => $r['telepon'],
        'reason' => $r['alasan'],
        'status' => $r['status'],
    ];
}

function petaPenghuni(array $r): array
{
    return [
        'id'     => (int) $r['id'],
        'user'   => $r['username'],
        'room'   => $r['no_kamar'],
        'start'  => $r['mulai'],
        'end'    => $r['selesai'],
        'status' => $r['status'],
    ];
}

function petaPembayaran(array $r): array
{
    return [
        'id'         => (int) $r['id'],
        'resident'   => (int) $r['penghuni_id'],
        'room'       => $r['no_kamar'],
        'month'      => $r['periode'],
        'amount'     => (int) $r['nominal'],
        'paidOn'     => $r['tanggal_bayar'] ?? '',
        'verifiedOn' => $r['tanggal_verifikasi'] ?? '',
        'status'     => $r['status'],
    ];
}
