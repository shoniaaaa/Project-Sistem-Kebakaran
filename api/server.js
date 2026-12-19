
const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');
const mqtt = require('mqtt');

const app = express();
app.use(cors());
app.use(express.json());

// ==========================================
// KONFIGURASI
// =========================================

const PORT = process.env.PORT || 3000;
console.log("PORT Railway:", process.env.PORT);
console.log("PORT yang digunakan:", PORT);

const FILE_DATA = path.join(__dirname, 'data.json');

const STATUS_VALID = ['AMAN', 'WASPADA', 'BAHAYA'];

// MQTT HiveMQ
const MQTT_BROKER = 'mqtt://broker.hivemq.com:1883';
const MQTT_TOPIC = 'esp32/pie/monitoring';

// Untuk sementara hanya memantau plafon
const NODE_NAME = 'plafon1';

// ==========================================
// PENYIMPANAN DATA
// ==========================================

let data = [];

try {
  data = JSON.parse(fs.readFileSync(FILE_DATA, 'utf8'));

  if (!Array.isArray(data)) {
    data = [];
  }
} catch (e) {
  data = [];
}

let nextId = data.length
  ? Math.max(...data.map(d => d.id || 0)) + 1
  : 1;

function simpan() {
  fs.writeFileSync(FILE_DATA, JSON.stringify(data, null, 2));
}

// Fungsi menyimpan data sensor
function simpanDataSensor(sensor) {
  const {
    node,
    suhu,
    kelembapan,
    asap,
    api,
    status
  } = sensor;

  if (
    !node ||
    typeof suhu !== 'number' ||
    !STATUS_VALID.includes(status)
  ) {
    console.log('Data sensor tidak valid:', sensor);
    return null;
  }

  const baris = {
    id: nextId++,
    node,
    suhu,
    kelembapan: typeof kelembapan === 'number' ? kelembapan : null,
    asap: typeof asap === 'number' ? asap : null,
    api: typeof api === 'boolean' ? api : null,
    status,
    waktu: new Date().toISOString()
  };

  data.push(baris);

  if (data.length > 5000) {
    data.shift();
  }

  simpan();

  return baris;
}

// ==========================================
// PENGATURAN
// ==========================================

let pengaturan = {
  mode: 'otomatis',
  kipasManual: false,
  tWaspada: 35,
  tBahaya: 40
};

// ==========================================
// MQTT HIVE MQ
// ==========================================

const mqttClient = mqtt.connect(MQTT_BROKER);

mqttClient.on('connect', () => {
  console.log('MQTT berhasil terhubung ke HiveMQ');

  mqttClient.subscribe(MQTT_TOPIC, (err) => {
    if (err) {
      console.error('Gagal subscribe MQTT:', err.message);
    } else {
      console.log('Berhasil subscribe ke topic:', MQTT_TOPIC);
    }
  });
});

mqttClient.on('message', (topic, message) => {
  try {
    const sensor = JSON.parse(message.toString());

    // Sesuaikan data ESP32 dengan format API
    const dataSensor = {
      node: NODE_NAME,
      suhu: Number(sensor.suhu),
      kelembapan: Number(sensor.kelembapan),
      asap: Number(sensor.gas),
      api: typeof sensor.api === 'boolean' ? sensor.api : null,
      status: sensor.status
    };

    const hasil = simpanDataSensor(dataSensor);

    if (hasil) {
      console.log('Data MQTT berhasil disimpan:');
      console.log(hasil);
    }

  } catch (error) {
    console.error('Gagal membaca pesan MQTT:', error.message);
  }
});

mqttClient.on('error', (error) => {
  console.error('MQTT error:', error.message);
});

// ==========================================
// ROUTE API
// ==========================================

// Cek server hidup
// Menampilkan dashboard
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, '..', 'dashboard', 'index.html'));
});

// Cek status API
app.get('/api/status', (req, res) => {
  res.json({
    pesan: 'API Deteksi Dini Kebakaran aktif',
    jumlahData: data.length,
    mqtt: mqttClient.connected ? 'terhubung' : 'belum terhubung'
  });
});

// 1. Menerima data melalui REST API
app.post('/api/data', (req, res) => {
  const { node, suhu, kelembapan, asap, api, status } = req.body;

  const hasil = simpanDataSensor({
    node,
    suhu,
    kelembapan,
    asap,
    api,
    status
  });

  if (!hasil) {
    return res.status(400).json({
      error: 'Data tidak valid. Periksa node, suhu, dan status.'
    });
  }

  res.status(201).json(hasil);
});

// 2. Data terbaru per node
app.get('/api/data/terbaru', (req, res) => {
  const terakhir = {};

  for (const d of data) {
    terakhir[d.node] = d;
  }

  res.json(Object.values(terakhir));
});

// 3. Riwayat data sensor
app.get('/api/data', (req, res) => {
  const { node } = req.query;

  const limit = Math.min(
    Math.max(parseInt(req.query.limit) || 50, 1),
    500
  );

  const hasil = node
    ? data.filter(d => d.node === node)
    : data;

  res.json(hasil.slice(-limit));
});

// 4. Membaca pengaturan
app.get('/api/pengaturan', (req, res) => {
  res.json(pengaturan);
});

// 5. Mengubah pengaturan
app.put('/api/pengaturan', (req, res) => {
  const { mode, kipasManual, tWaspada, tBahaya } = req.body;

  const pengaturanBaru = { ...pengaturan };

  if (mode !== undefined) {
    if (!['otomatis', 'manual'].includes(mode)) {
      return res.status(400).json({
        error: "mode harus 'otomatis' atau 'manual'"
      });
    }

    pengaturanBaru.mode = mode;
  }

  if (typeof kipasManual === 'boolean') {
    pengaturanBaru.kipasManual = kipasManual;
  }

  if (typeof tWaspada === 'number') {
    pengaturanBaru.tWaspada = tWaspada;
  }

  if (typeof tBahaya === 'number') {
    pengaturanBaru.tBahaya = tBahaya;
  }

  if (pengaturanBaru.tWaspada >= pengaturanBaru.tBahaya) {
    return res.status(400).json({
      error: 'tWaspada harus lebih kecil dari tBahaya'
    });
  }

  pengaturan = pengaturanBaru;

  res.json(pengaturan);
});

// ==========================================
// MENJALANKAN SERVER
// ==========================================

app.listen(PORT, () => {
  console.log(`API berjalan di http://localhost:${PORT}`);
});
