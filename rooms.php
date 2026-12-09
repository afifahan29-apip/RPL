<?php
/** GET -> daftar kamar + jumlah terisi. Terbuka untuk pengunjung yang belum login (halaman umum). */
require __DIR__ . '/_init.php';

jsonOut(['ok' => true, 'rooms' => daftarKamar()]);
