# 🛸 Buku Panduan Operator Ground Control Station (GCS)
## Fleet Control VTOL GCS

Selamat datang di Buku Panduan Resmi Operasional Ground Control Station (GCS) untuk wahana VTOL UAV modular TD. Buku panduan ini disusun khusus untuk operator penerbangan darat, komandan misi, dan teknisi sistem untuk mengoperasikan stasiun kendali berbasis web dengan aman dan terstandarisasi.

---

## BAB 1: Petunjuk Awal & Antarmuka Dasbor (Getting Started)

### 1.1 Prosedur Masuk Sistem (Login Flow)
1. Akses alamat web GCS melalui peramban (default: `http://localhost:5173`).
2. Masukkan PIN Keamanan Operator 6-digit yang diatur di `.env`.
3. Sistem akan memverifikasi PIN dan menerbitkan enkripsi kunci token JWT. Setelah terverifikasi, dasbor navigasi utama akan terbuka otomatis.

### 1.2 Tur Tata Letak Dasbor (Layout Tour)
Dasbor GCS mengusung desain *Floating Glassmorphism HUD* di atas peta digital interaktif *full-screen*:
- **Top Bar (Panel Atas)**: Menampilkan identitas sistem, tombol beralih tab modul (`CONTROL`, `SAR POD`, `LOGISTICS`, `COMM RELAY`), indikator status Mode Terbang (`GUIDED`, `AUTO`, `LOITER`, dll.), badge `ARMED` / `DISARMED`, tombol aksi kritis `⚡ ARM DRONE`, switch tema Terang/Gelap, dan jam sistem.
- **Side Panel Kiri (Navigasi Telemetri)**: Menampilkan indikator Ketinggian (*Altitude* m AGL), Kecepatan (*Speed* m/s), Orientasi Horizon Pitch/Roll & Kompas Heading, serta Status GPS (Fix Type, Jumlah Satelit, HDOP).
- **Side Panel Kanan (Kesehatan Sistem & Kontrol Terbang)**: Menampilkan persentase Baterai & Tegangan (V), Kekuatan Sinyal Data Link (%), serta tombol perintah penerbangan (`TAKEOFF`, `GUIDED`, `AUTO`, `LOITER`, `RETURN TO LAUNCH`, `LAND NOW`).
- **Panel Bawah (Log Terminal & Koordinat)**: Menampilkan koordinat GPS Latitude/Longitude presisi, konsol log aktivitas wahana (*Vehicle Console*), serta toggle perencanaan misi (`PLAN MISSION`).

---

## BAB 2: Memahami Panel Mode Terbang (Flight Mode Panel)

### 2.1 Mode Otonom & Posisi (Dapat Dikendalikan dari Web GCS)
- **GUIDED**: Mode navigasi otonom berbasis perintah titik target langsung dari GCS.
- **AUTO**: Mode penerbangan otomatis penuh mengikuti urutan waypoint yang telah diunggah melalui *Mission Planner*.
- **LOITER**: Mode menahan posisi 3D (ketinggian, koordinat GPS, dan arah sudut) secara otomatis di udara. Mode ini digunakan untuk menghentikan pergerakan drone secara instan tanpa menurunkan ketinggian.
- **RETURN TO LAUNCH (RTL)**: Mode keselamatan untuk mengembalikan wahana secara otomatis ke titik awal lepas landas (*Home Location*) dan melakukan pendaratan vertikal.
- **LAND NOW**: Mode pendaratan darurat langsung secara vertikal di posisi koordinat drone saat ini.

### 2.2 Mode Manual RC (Status Read-Only / Hanya Baca)
Indikator mode manual seperti **STABILIZE**, **ALT_HOLD**, **ACRO**, **SPORT**, **DRIFT**, dan **FLIP** ditandai dengan ikon gembok **RC ONLY** dan tidak dapat diklik dari web GCS. 

> **Penjelasan Operasional**: Mode-mode ini membutuhkan kendali stik fisik langsung dari *remote control* (RC transmitter) pilot di lapangan untuk menjaga kestabilan aerodinamis. Web GCS menampilkan status ini secara real-time untuk memberikan *situational awareness* penuh kepada operator dasbor saat pilot fisik mengambil alih kendali (*manual override*).

---

## BAB 3: Mengoperasikan Modul SAR (SAR Pod Operation)

Modul SAR (*Search and Rescue*) difungsikan untuk misi pemantauan udara, pencarian korban bencana, dan pemetaan area terisolasi.

### 3.1 Layar Video Live Stream & Analisis YOLO CV
- **Panel Video**: Menampilkan *live feed* kamera udara resolusi tinggi 1080P dari wahana. Badge hijau `LIVE 1080P` menandakan aliran video aktif.
- **Overlay Deteksi Korban**: Hasil komputasi *Computer Vision* (YOLO) dari komputer pendamping (*companion computer*) di atas drone secara otomatis menggambar kotak pembatas (*bounding box*) hijau/amber di atas objek manusia yang terdeteksi (contoh: `PERSON #1 (94%)`) lengkap dengan koordinat GPS presisi.

### 3.2 Panel Koordinat Korban (Victim Coordinates)
- Daftar korban di sebelah kanan panel video menampilkan urutan korban terdeteksi beserta koordinat Latitude/Longitude dan tingkat kepastian (*confidence score*).
- Koordinat ini terintegrasi langsung dengan posisi *overlay* video untuk memudahkan tim evakuasi darat menuju lokasi korban.

### 3.3 Lampu Sorot Berdaya Tinggi (Searchlight Control)
- Tombol **SPOTLIGHT ACTIVATED (ON/OFF)** digunakan untuk menyalakan lampu sorot pencarian saat operasi malam hari atau minim cahaya.
- Menekan tombol ON akan mengirimkan perintah aktuasi servo 10 (PWM 2000us) pada wahana, dan menekan OFF akan mematikannya (PWM 1000us).

---

## BAB 4: Mengoperasikan Modul Logistik (Logistics Pod Operation)

Modul Logistik difungsikan untuk pengiriman pasokan medis darurat atau bantuan bencana ke area terisolasi.

### 4.1 Status Pintu Kargo (*Cargo Bay Hatch*)
- Panel menampilkan status fisik pintu bawah modul (*Hatch Mechanism*): `CLOSED / SECURED` (Servo 9, PWM 1000us) saat muatan terkunci, atau `OPEN / RELEASED` (PWM 1900us) setelah pelepasan.
- Menampilkan berat muatan aktif (contoh: `1.25 KG - Medical Supply Kit A`).

### 4.2 Prosedur Keamanan Pelepasan Manual 2-Langkah (*2-Step Drop Safety*)
Untuk mencegah pelepasan bantuan secara tidak sengaja di udara akibat salah klik (*misclick*), sistem menerapkan mekanisme verifikasi dua langkah:
1. **Langkah 1**: Klik tombol **"STEP 1: ARM HATCH RELEASE"**. Sistem akan membuka kunci pengaman mekanis di UI dan merubah warna tombol menjadi merah berkedip.
2. **Langkah 2**: Klik tombol **"STEP 2: TRIGGER CARGO DROP NOW!"** untuk menginstruksikan motor servo memutar klem dan melepaskan bantuan ke tanah.
3. **Pembatalan**: Jika pelepasan tidak jadi dilakukan, klik **"CANCEL RELEASE"** untuk mengunci kembali mekanisme drop.

### 4.3 Pelepasan Otonom Berbasis Koordinat Target
Dalam misi otonom (`AUTO`), titik pelepasan diprogram melalui *Mission Planner*. Ketika wahana memasuki radius koordinat target pelepasan, sistem kendali terbang akan memicu servo 9 secara otomatis tanpa perlunya intervensi manual dari operator.

---

## BAB 5: Mengoperasikan Modul Relay Komunikasi (Comm Relay Pod)

Modul ini mengubah wahana VTOL menjadi pemancar komunikasi udara (*Airborne Relay Node*) untuk memulihkan jaringan darurat di area bencana.

### 5.1 Telemetri Node & Lalu Lintas Data
- **Status Node**: Badge `NODE ACTIVE` mengonfirmasi pemancar udara terhubung secara stabil dengan stasiun darat.
- **Laju Data (*Throughput Rate*)**: Menampilkan laju transfer data real-time (contoh: `1.42 Mbps`) dan tingkat keberhasilan pengiriman paket (`99.8% Packet Delivery`).

### 5.2 Kalibrasi Radius Cakupan Sinyal (Coverage Factor $K$)
- Pancaran sinyal komunikasi berbentuk lingkaran radius di atas peta Leaflet.
- Besarnya radius pancaran sinyal dipengaruhi oleh ketinggian terbang wahana ($h$) dan faktor kalibrasi lingkungan ($K$) dengan rumus:
  $$\text{Radius (m)} = \text{Ketinggian (m)} \times K$$
- **Slider Faktor Cakupan ($K$)**: Operator dapat menggeser slider $K$ (range: 2.0 – 30.0 m/m) untuk menyesuaikan estimasi cakupan sinyal berdasarkan kondisi topografis lapangan. Setiap penyesuaian akan dicatat di konsol log (`Signal coverage factor calibrated to X m/m`).

---

## BAB 6: Prosedur Failsafe & Darurat (Failsafe & Emergency Procedures)

### 6.1 Protokol Keamanan Liveness Heartbeat
- **Hilang Sinyal GCS (Link Lost)**: Jika koneksi WebSocket antara peramban dan backend terputus, dasbor akan menampilkan layar penuh *Telemetry Stream Lost* dengan blur latar belakang. Seluruh tombol perintah otomatis terkunci (*disabled*) demi keamanan. Sistem akan mencoba menyambung ulang (*auto-reconnect*) setiap 2 detik.
- **Pengamanan Otomatis Wahana**: Jika wahana kehilangan sinyal telemetri darat saat menjalankan misi `AUTO`, sistem kendali terbang wahana akan otomatis masuk ke mode **LOITER** (terbang mengitari titik pada ketinggian aman) atau **RTL** (kembali ke tempat lepas landas) sesuai konfigurasi parameter *failsafe*.

### 6.2 Tindakan Pendaratan Darurat
1. Jika wahana mengalami gangguan penerbangan, segera klik **"LAND NOW"** pada panel kanan. Drone akan segera turun secara vertikal dan mendarat di posisi saat ini.
2. Setelah wahana menyentuh tanah, klik tombol **"⚡ DISARM DRONE"** dan konfirmasikan dialog keamanan untuk mematikan seluruh mesin pemutar baling-baling.

---

## BAB 7: Kamus Pesan Konsol & Solusi Masalah (Troubleshooting)

| Pesan Log Konsol | Arti & Penyebab | Tindakan Operator |
|-------------------|-----------------|-------------------|
| `❌ Arm: RTL mode not armable` | Percobaan `ARM` ditolak karena drone berada di mode `RTL` | Ubah mode terbang ke `GUIDED` atau `STABILIZE` terlebih dahulu sebelum menekan tombol `ARM`. |
| `❌ Invalid altitude` | Ketinggian takeoff yang dimasukkan di luar batas aman (2–120m) | Masukkan angka ketinggian antara 2 meter hingga 120 meter pada modal Takeoff. |
| `CMD 400 REJECTED` | Perintah ARM/DISARM ditolak oleh sistem pengawas (*pre-arm check*) | Periksa status GPS (harus 3D/RTK Fix) dan pastikan baterai wahana di atas 20%. |
| `📦 LOGISTICS: Cargo hatch drop triggered` | Pintu kargo logistik berhasil dibuka via Servo 9 | Konfirmasikan visual atau telemetri pelepasan muatan. |
| `🔦 SAR: High-power spotlight ACTIVATED` | Lampu sorot SAR berhasil dinyalakan via Servo 10 | Lampu sorot siap mendukung pemantauan visual malam hari. |
| `📡 COMM RELAY: Signal coverage factor calibrated` | Radius pancaran sinyal berhasil dikalibrasi | Perhatikan perubahan ukuran lingkaran radius sinyal di atas peta. |

---
*Buku Panduan Operasional Resmi — TD VTOL GCS System*
