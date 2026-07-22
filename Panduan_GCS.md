# 🛸 Buku Panduan Ground Control Station (GCS)

Selamat datang di sistem **Web-Based Ground Control Station (GCS)**. Panduan komprehensif ini ditujukan bagi arsitek sistem dan operator penerbangan untuk memahami, menjalankan, dan mengoperasikan GCS dengan aman.

---

## 1. Arsitektur Sistem

Sistem GCS beroperasi dengan arsitektur tiga lapis (*Three-Tier Architecture*):

```
┌──────────────┐     UDP/14550      ┌────────────────────┐     WS/8080       ┌──────────────┐
│  Drone/SITL  │ ◄────────────────► │  Telemetry Bridge  │ ◄───────────────► │  Web Client   │
│  (ArduPilot) │   MAVLink Binary   │    (Node.js)       │   JSON over WS    │  (React)      │
└──────────────┘                    └────────────────────┘                    └──────────────┘
```

1. **Drone / SITL (Software In The Loop):** Firmware ArduCopter berjalan di dalam mesin virtual (Multipass Ubuntu). Ini adalah otak drone yang menyimulasikan fisika dan sensor.
2. **Telemetry Bridge (`gcs-telemetry-bridge`):** Layanan perantara Node.js yang menerjemahkan protokol MAVLink (UDP) dari drone menjadi pesan WebSocket (JSON) yang ringan untuk Web Client. Dilengkapi autentikasi token.
3. **Web Client (`gcs-web-client`):** Antarmuka pengguna (Dashboard) berbasis React + Leaflet tempat operator memantau telemetri real-time dan memberikan perintah.

---

## 2. Struktur Direktori

```
gcs/
├── ARCHITECTURE.md              ← Dokumen arsitektur teknis
├── Panduan_GCS.md               ← Panduan ini
├── README.md                    ← Dokumentasi utama (English)
│
├── gcs-telemetry-bridge/        ← Backend: MAVLink ↔ WebSocket bridge
│   ├── .env.example             ← Template konfigurasi environment
│   ├── server.js                ← Server utama
│   ├── package.json             ← Dependencies (mavlink, ws)
│   ├── index.html               ← Debug viewer telemetri mentah
│   └── test-ws.js               ← Skrip pengujian integrasi
│
└── gcs-web-client/              ← Frontend: React + Vite dashboard
    ├── .env.example             ← Template konfigurasi environment
    ├── src/
    │   ├── main.jsx             ← Entry point + Error Boundary
    │   ├── Dashboard.jsx        ← Komponen utama GCS
    │   └── index.css            ← Styling global + Tailwind
    ├── mock-server.mjs          ← Mock server untuk pengembangan UI
    ├── vite.config.js           ← Konfigurasi Vite
    └── package.json             ← Dependencies (react, leaflet, dll.)
```

---

## 3. Persiapan & Menjalankan GCS

### Prasyarat

- **Node.js** ≥ 18
- **npm** (bawaan Node.js)
- **Multipass** (untuk menjalankan SITL)
- VM `drone-sitl` sudah di-setup dengan ArduPilot

### Langkah 1: Install Dependencies (Pertama Kali Saja)

```bash
# Backend
cd gcs-telemetry-bridge
npm install

# Frontend
cd ../gcs-web-client
npm install
```

### Langkah 2: Konfigurasi Token Autentikasi

Sistem GCS menggunakan **token autentikasi bersama (shared secret)** antara backend dan frontend. Token ini **wajib** dikonfigurasi sebelum menjalankan sistem.

#### Backend (`gcs-telemetry-bridge`):
```bash
cd gcs-telemetry-bridge
cp .env.example .env
```
Edit file `.env` dan ubah nilai `GCS_AUTH_TOKEN`:
```env
SITL_HOST=192.168.252.2
SITL_UDP_PORT=14550
WS_PORT=8080
TRANSMISSION_RATE=100
GCS_AUTH_TOKEN=rahasia-token-anda-disini
```

#### Frontend (`gcs-web-client`):
```bash
cd gcs-web-client
cp .env.example .env
```
Edit file `.env` dan pastikan token **sama persis** dengan backend:
```env
VITE_GCS_AUTH_TOKEN=rahasia-token-anda-disini
```

> [!IMPORTANT]
> Nilai `GCS_AUTH_TOKEN` di backend **HARUS** sama dengan `VITE_GCS_AUTH_TOKEN` di frontend. Jika berbeda, koneksi WebSocket akan ditolak dengan error `4001 Unauthorized`.

> [!WARNING]
> Jangan pernah commit file `.env` ke Git! File ini sudah terdaftar di `.gitignore`.

### Langkah 3: Menjalankan Sistem (3 Terminal)

> [!IMPORTANT]
> **Urutan Eksekusi:** Selalu jalankan **Drone (SITL)** → **Telemetry Bridge** → **Web Client**.

#### Terminal 1 — Menghidupkan Drone (SITL)
```bash
multipass exec drone-sitl -- bash -c "export PATH=\$PATH:/home/ubuntu/.local/bin && cd ~/ardupilot/ArduCopter && python3 ~/ardupilot/Tools/autotest/sim_vehicle.py -v ArduCopter --no-rebuild -P SERIAL0_PROTOCOL=1 --out=udpin:0.0.0.0:14550"
```
Tunggu hingga muncul pesan `APM: EKF3 IMU0 is using GPS` (artinya GPS sudah siap).

#### Terminal 2 — Menghidupkan Telemetry Bridge
```bash
cd gcs-telemetry-bridge
node server.js
```
**Tanda berhasil:**
```
[GCS BRIDGE] Starting...
→ SITL: 192.168.252.2:14550 | WS: ws://0.0.0.0:8080
→ Auth: Token required (connect with ?token=<secret>)
[MAVLINK] Receiver ready.
[MAVLINK] Sender ready (sysid=254, compid=190).
[UDP] Receiving data from 192.168.252.2:xxxxx
```

> [!CAUTION]
> Jika muncul `[FATAL] GCS_AUTH_TOKEN environment variable is not set`, berarti file `.env` belum dikonfigurasi. Lihat **Langkah 2**.

#### Terminal 3 — Menjalankan Web Dashboard
```bash
cd gcs-web-client
npm run dev
```
Buka browser di alamat yang tertera (biasanya `http://localhost:5173/`).

### Mode Pengembangan (Tanpa Drone)

Jika Anda ingin mengembangkan UI tanpa menjalankan SITL dan Telemetry Bridge, gunakan mock server:
```bash
cd gcs-web-client
node mock-server.mjs
```
Kemudian di terminal lain:
```bash
npm run dev
```
Mock server akan mengirim data telemetri simulasi di `ws://localhost:8080` (10Hz).

> [!NOTE]
> Mock server **tidak memerlukan** token autentikasi. Ini hanya untuk pengembangan UI.

---

## 4. Pemahaman Antarmuka Pengguna (UI)

Dashboard GCS dirancang dengan prinsip **Human-Computer Interaction (HCI)** tingkat lanjut — full-screen map dengan floating glass-panel HUD overlay.

### Top Bar (Panel Atas)
| Elemen | Fungsi |
|--------|--------|
| **Flight Mode Badge** | Menampilkan mode penerbangan aktif (`STABILIZE`, `GUIDED`, `AUTO`, `RTL`, dll.) dengan warna kontekstual |
| **Arm Status Badge** | Indikator hijau `ARMED` atau abu-abu `DISARMED` |
| **Tombol ARM/DISARM** | Tombol dinamis. Merah **"⚡ ARM DRONE"** saat disarmed, oranye **"⚡ DISARM DRONE"** saat armed |
| **Clock & Connection** | Jam real-time dari server + indikator koneksi (hijau = terhubung) |
| **Theme Toggle** | Beralih antara Mode Terang ☀️ dan Mode Gelap 🌙 |

### Peta Operasional (Tengah)
- **Ikon Drone**: Berputar presisi mengikuti heading sebenarnya
- **Jejak Penerbangan**: Garis putus-putus yang merekam lintasan drone (maks. 500 titik)
- **Waypoint Markers**: Titik misi berwarna amber saat dalam mode perencanaan
- **Follow/Free Cam**: Tombol toggle untuk mengikuti drone atau eksplorasi peta bebas

### Panel Telemetri (Kiri)
| Panel | Data |
|-------|------|
| **Altitude** | Ketinggian AGL (Above Ground Level) dalam meter |
| **Speed** | Ground speed dalam m/s |
| **Heading** | Arah kompas dengan compass rose visual |

### Panel Sistem (Kanan)
| Panel | Data |
|-------|------|
| **Battery** | Gauge persentase baterai + tegangan (dengan fallback kalkulasi dari voltage) |
| **Data Link** | Kekuatan sinyal dalam persen + bar visual |
| **Flight Control** | Tombol perintah: TAKEOFF, GUIDED, AUTO, LOITER, RTL, LAND |

### Panel Bawah
- **Koordinat GPS**: Latitude/Longitude presisi 6 desimal
- **Vehicle Console**: Log terminal real-time dari drone
- **Mission Planner Toggle**: Tombol untuk masuk/keluar mode perencanaan misi

---

## 5. Operasi Penerbangan (SOP)

### A. Lepas Landas (Takeoff) Standar
1. Pastikan baterai dan sinyal dalam kondisi hijau.
2. **PENTING:** Pastikan Flight Mode berada di **STABILIZE**, **LOITER**, atau **GUIDED**. ArduPilot akan **menolak** Arming jika drone berada di mode otonom (`RTL`, `LAND`, `AUTO`).
3. Klik tombol **"⚡ ARM DRONE"**. Perhatikan perubahan status menjadi `ARMED` dan warna tombol berubah oranye.
   > ⏱ *Auto-Disarm:* Jika tidak Takeoff dalam 10 detik, sistem otomatis mematikan mesin demi keamanan.
4. Segera klik tombol **"TAKEOFF"** di panel kanan.
5. Modal akan muncul. Masukkan target ketinggian (2–120m), lalu klik **"⚡ LAUNCH"**.
6. Sistem akan otomatis: Switch ke GUIDED → ARM → TAKEOFF ke ketinggian target.

> [!TIP]
> Jika "Takeoff" ditolak, periksa panel **Vehicle Console**. Drone mungkin menolak karena GPS belum lock atau pre-arm check gagal.

### B. Perencanaan Misi (Mission Planner)
1. Klik tombol **"PLAN MISSION"** di panel bawah. Border kuning akan muncul menandakan mode planning aktif.
2. Klik titik-titik di peta secara berurutan untuk membentuk rute. Panel waypoint muncul di kanan.
3. Sesuaikan ketinggian per-waypoint (default 15m, range 2–120m).
4. Klik **"UPLOAD MISSION"**. Tunggu hingga console menampilkan `✅ MISSION UPLOADED`.
5. Klik **"EXIT PLANNING"** untuk keluar dari mode perencanaan.

### C. Menjalankan Misi
1. Pastikan drone sudah di udara (sudah Takeoff).
2. Klik tombol **"AUTO"** di panel Flight Control.
3. Drone akan menyusuri waypoint-waypoint yang telah di-upload.

### D. Kembali & Mendarat (RTL)
- Klik **"RETURN TO LAUNCH"** (RTL) di panel kontrol. Drone akan kembali ke titik awal dan mendarat otomatis.
- Untuk mendarat di posisi saat ini, klik **"LAND NOW"**.

### E. Pendaratan Darurat (Emergency)
1. Klik **"LAND NOW"** — drone mendarat vertikal di posisi saat ini.
2. Jika drone sudah mendarat, klik **"⚡ DISARM DRONE"** untuk mematikan mesin.

---

## 6. Fail-Safe & Penanganan Error

| Skenario | Respons Sistem |
|----------|---------------|
| **WebSocket terputus** | Overlay "Telemetry Stream Lost" muncul. Semua tombol kontrol dinonaktifkan. Auto-reconnect setiap 2 detik. |
| **Token salah** | Koneksi WS ditolak (code 4001). Overlay link-lost tetap tampil. |
| **Drone heartbeat hilang (5s)** | Backend menandai drone sebagai disconnected. Log warning dikirim ke console. |
| **Mission upload timeout (15s)** | Upload dibatalkan otomatis. Pesan timeout muncul di console. |
| **Takeoff gagal ARM** | Sistem membatalkan takeoff. Pesan "Takeoff aborted: drone not armed" muncul di console. |
| **React crash** | Error Boundary menangkap error. Layar fallback muncul dengan tombol RELOAD. |
| **Server shutdown (SIGINT)** | Semua klien diberi notifikasi. Koneksi ditutup gracefully. |

---

## 7. Konfigurasi Lanjutan

### Environment Variables — Backend (`gcs-telemetry-bridge/.env`)

| Variable | Default | Deskripsi |
|----------|---------|-----------|
| `SITL_HOST` | `192.168.252.2` | IP mesin virtual SITL |
| `SITL_UDP_PORT` | `14550` | Port UDP MAVLink di SITL |
| `WS_PORT` | `8080` | Port WebSocket server |
| `TRANSMISSION_RATE` | `100` | Interval broadcast telemetri dalam ms (100 = 10Hz) |
| `GCS_AUTH_TOKEN` | *(wajib)* | Token autentikasi bersama |

### Environment Variables — Frontend (`gcs-web-client/.env`)

| Variable | Default | Deskripsi |
|----------|---------|-----------|
| `VITE_GCS_AUTH_TOKEN` | *(wajib)* | Token autentikasi — harus sama dengan `GCS_AUTH_TOKEN` backend |

---

## 8. Troubleshooting

| Masalah | Solusi |
|---------|--------|
| `[FATAL] GCS_AUTH_TOKEN not set` | Buat file `.env` di `gcs-telemetry-bridge/` dengan `GCS_AUTH_TOKEN=<token>` |
| Dashboard stuck di "Telemetry Stream Lost" | Pastikan Bridge sudah running. Cek token frontend = token backend. |
| SITL tidak mengirim data | Cek IP VM: `multipass info drone-sitl`. Pastikan `--out=udpin:0.0.0.0:14550` ada. |
| ARM ditolak | Cek Vehicle Console. Biasanya GPS belum lock atau pre-arm check gagal. Tunggu 30 detik. |
| Tombol tidak merespons | Cek indikator koneksi di kanan atas. Hijau = terhubung. Merah = terputus. |
| Peta tidak muncul | Pastikan ada koneksi internet (untuk tile CARTO). Atau gunakan offline tiles. |
| `npm run dev` gagal | Jalankan `npm install` terlebih dahulu. |
