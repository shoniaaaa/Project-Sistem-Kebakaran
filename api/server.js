// API sederhana - Sistem Deteksi Dini Kebakaran (tahap 1)
// Fungsi: terima data sensor dari ESP32, simpan, sediakan data untuk dashboard,
// dan sediakan pengaturan (threshold/mode) yang bisa diubah dari aplikasi.

const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');

const app = express();
app.use(cors());
app.use(express.json());

const FILE_DATA = path.join(__dirname, 'data.json');
const STATUS_VALID = ['AMAN', 'WASPADA', 'BAHAYA'];

// ---- Penyimpanan data (file JSON; nanti bisa diganti MySQL/SQLite/Firebase) ----
let data = [];
try {
  data = JSON.parse(fs.readFileSync(FILE_DATA, 'utf8'));
} catch (e) {
  data = [];
}
let nextId = data.length ? data[data.length - 1].id + 1 : 1;

function simpan() {
  fs.writeFileSync(FILE_DATA, JSON.stringify(data, null, 2));
}

// ---- Pengaturan yang bisa diubah dari aplikasi (kontrol) ----
let pengaturan = {
  mode: 'otomatis',        // 'otomatis' atau 'manual'
  kipasManual: false,      // dipakai saat mode manual
  tWaspada: 35,
  tBahaya: 40
};

// Cek server hidup
app.get('/', (req, res) => {
  res.json({ pesan: 'API Deteksi Dini Kebakaran aktif', jumlahData: data.length });
});

// 1) Terima data dari alat (ESP32)
app.post('/api/data', (req, res) => {
  const { node, suhu, kelembapan, asap, status } = req.body;

  if (!node || typeof suhu !== 'number' || !STATUS_VALID.includes(status)) {
    return res.status(400).json({
      error: 'Data tidak valid. Wajib: node (teks), suhu (angka), status (AMAN/WASPADA/BAHAYA)'
    });
  }

  const baris = {
    id: nextId++,
    node,
    suhu,
    kelembapan: typeof kelembapan === 'number' ? kelembapan : null,
    asap: typeof asap === 'number' ? asap : null,
    status,
    waktu: new Date().toISOString()
  };

  data.push(baris);
  if (data.length > 5000) data.shift();   // batasi ukuran file
  simpan();
  res.status(201).json(baris);
});

// 2) Data terbaru per node (untuk tampilan real-time dashboard)
app.get('/api/data/terbaru', (req, res) => {
  const terakhir = {};
  for (const d of data) terakhir[d.node] = d;
  res.json(Object.values(terakhir));
});

// 3) Riwayat data (untuk grafik); contoh: /api/data?node=plafon1&limit=50
app.get('/api/data', (req, res) => {
  const { node } = req.query;
  const limit = Math.min(parseInt(req.query.limit) || 50, 500);
  let hasil = node ? data.filter(d => d.node === node) : data;
  res.json(hasil.slice(-limit));
});

// 4) Pengaturan (dibaca ESP32 dan diubah dari dashboard)
app.get('/api/pengaturan', (req, res) => {
  res.json(pengaturan);
});

app.put('/api/pengaturan', (req, res) => {
  const { mode, kipasManual, tWaspada, tBahaya } = req.body;

  if (mode !== undefined) {
    if (!['otomatis', 'manual'].includes(mode)) {
      return res.status(400).json({ error: "mode harus 'otomatis' atau 'manual'" });
    }
    pengaturan.mode = mode;
  }
  if (typeof kipasManual === 'boolean') pengaturan.kipasManual = kipasManual;
  if (typeof tWaspada === 'number') pengaturan.tWaspada = tWaspada;
  if (typeof tBahaya === 'number') pengaturan.tBahaya = tBahaya;

  if (pengaturan.tWaspada >= pengaturan.tBahaya) {
    return res.status(400).json({ error: 'tWaspada harus lebih kecil dari tBahaya' });
  }
  res.json(pengaturan);
});

const PORT = 3000;
app.listen(PORT, () => {
  console.log(`API berjalan di http://localhost:${PORT}`);
});
