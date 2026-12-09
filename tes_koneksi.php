<?php
/**
 * Halaman uji: buka http://localhost/hunara/tes_koneksi.php
 * Kalau tabel kamar tampil, koneksi dan database sudah benar.
 * Hapus file ini kalau web sudah dipublikasikan.
 */
require __DIR__ . '/koneksi.php';

header('Content-Type: text/html; charset=utf-8');
$h = fn($s) => htmlspecialchars((string) $s, ENT_QUOTES, 'UTF-8');

try {
    $kamar   = db()->query('SELECT * FROM v_status_kamar ORDER BY no_kamar')->fetchAll();
    $ringkas = db()->query('SELECT * FROM v_ringkasan_dashboard')->fetch();
} catch (PDOException $e) {
    http_response_code(500);
    exit('Koneksi gagal: ' . $h($e->getMessage()));
}
?>
<!doctype html>
<html lang="id">
<head>
    <meta charset="utf-8">
    <title>Tes koneksi HUNARA</title>
    <style>
        body { font: 14px system-ui, sans-serif; margin: 32px; color: #12213a; }
        table { border-collapse: collapse; margin-top: 12px; }
        th, td { border: 1px solid #d9e0ea; padding: 8px 14px; text-align: left; }
        th { background: #e9eff8; }
    </style>
</head>
<body>
    <h1>Koneksi database berhasil</h1>
    <p>
        Kamar tersedia: <b><?= $h($ringkas['kamar_tersedia']) ?></b> |
        Kamar terisi: <b><?= $h($ringkas['kamar_terisi']) ?></b> |
        Penghuni aktif: <b><?= $h($ringkas['penghuni_aktif']) ?></b> |
        Pengajuan menunggu: <b><?= $h($ringkas['pengajuan_menunggu']) ?></b>
    </p>
    <table>
        <tr><th>No. kamar</th><th>Kapasitas</th><th>Terisi</th><th>Sisa</th><th>Fasilitas</th><th>Status</th></tr>
        <?php foreach ($kamar as $k): ?>
            <tr>
                <td><?= $h($k['no_kamar']) ?></td>
                <td><?= $h($k['kapasitas']) ?></td>
                <td><?= $h($k['terisi']) ?></td>
                <td><?= $h($k['sisa']) ?></td>
                <td><?= $h($k['fasilitas']) ?></td>
                <td><?= $h($k['status']) ?></td>
            </tr>
        <?php endforeach; ?>
    </table>
</body>
</html>
