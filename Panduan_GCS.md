# 🛸 Buku Panduan Ground Control Station (GCS)

Selamat datang di sistem **Web-Based Ground Control Station (GCS)**. Panduan komprehensif ini ditujukan bagi arsitek sistem dan operator penerbangan untuk memahami, menjalankan, dan mengoperasikan GCS dengan aman.

---

## 1. Arsitektur Sistem

Sistem GCS kita beroperasi dengan arsitektur tiga lapis (*Three-Tier Architecture*):
1. **Drone / SITL (Software In The Loop):** Firmware ArduCopter berjalan di dalam mesin virtual (Multipass Ubuntu). Ini adalah otak drone yang menyimulasikan fisika dan sensor.
2. **Telemetry Bridge (Node.js):** Layanan perantara yang menerjemahkan protokol MAVLink (UDP) dari drone menjadi pesan WebSocket (JSON) yang ringan untuk Web Client.
3. **Web Client (React + Leaflet):** Antarmuka pengguna (*Dashboard*) tempat operator memantau telemetri real-time dan memberikan perintah.

---

## 2. Persiapan & Menjalankan GCS Lokal

Untuk menghidupkan seluruh sistem dari awal, Anda perlu menjalankan tiga komponen di terminal yang terpisah.

> [!IMPORTANT]
> **Urutan Eksekusi:** Selalu jalankan Drone (SITL) terlebih dahulu, lalu Telemetry Bridge, dan terakhir Web Client.

### Terminal 1: Menghidupkan Drone (SITL)
Buka terminal dan aktifkan drone virtual menggunakan MAVLink 1.0 (sangat penting untuk stabilitas jembatan Node.js):
```bash
multipass exec drone-sitl -- bash -c "export PATH=\$PATH:/home/ubuntu/.local/bin && cd ~/ardupilot/ArduCopter && python3 ~/ardupilot/Tools/autotest/sim_vehicle.py -v ArduCopter --no-rebuild -P SERIAL0_PROTOCOL=1 --out=udpin:0.0.0.0:14550"
```

### Terminal 2: Menghidupkan Telemetry Bridge
Buka terminal baru dan jalankan server jembatan:
```bash
cd /Users/aldriknoel/gcs/gcs-telemetry-bridge
node server.js
```
*(Pastikan Anda melihat pesan "UDP Bridge listening..." dan "MAVLink ready")*

### Terminal 3: Menjalankan UI Web Dashboard
Buka terminal ketiga untuk menjalankan antarmuka:
```bash
cd /Users/aldriknoel/gcs/gcs-web-client
npm run dev
```
Setelah itu, buka peramban Anda di **http://localhost:5174/** (atau port yang tertera).

---

## 3. Pemahaman Antarmuka Pengguna (UI)

Dashboard GCS dirancang dengan prinsip **Interaksi Manusia Komputer (HCI)** tingkat lanjut:

*   **Top Bar (Panel Utama):**
    *   **Flight Mode Badge:** Menampilkan mode penerbangan saat ini (contoh: `STABILIZE`, `GUIDED`, `AUTO`).
    *   **Arm Status Badge:** Indikator visual hijau (`ARMED`) atau merah (`DISARMED`).
    *   **Tombol Arming Utama:** Tombol ini dinamis. Saat drone mati, tombol berwarna merah bertuliskan **"⚡ ARM DRONE"**. Saat drone menyala, ia berubah oranye menjadi **"⚡ DISARM DRONE"** untuk mencegah *misclick* fatal.
*   **Peta Operasional (Tengah):**
    *   Peta interaktif menggunakan citra satelit (secara opsional disesuaikan dengan tema gelap/terang).
    *   **Ikon Drone:** Berputar presisi mengikuti pergerakan nyata *(Heading)* dari drone.
    *   **Jejak Penerbangan (Trail):** Garis putus-putus (`dashArray`) di belakang drone yang merekam riwayat perjalanan drone sejak awal lepas landas secara permanen (kapasitas rekaman hingga 10.000 titik lokasi / ~10 km).
*   **Panel Telemetri (Kiri):**
    *   Menampilkan metrik presisi untuk *Altitude*, *Ground Speed*, dan *Heading*.
*   **Panel Sistem & Log (Kanan):**
    *   **Indikator Baterai:** Mengalkulasi persentase baterai. *(Catatan: Di SITL, variabel baterai default kadang mengirim `0`, namun sistem kita kini otomatis mengkalkulasi persentasenya berdasarkan pembacaan tegangan/Voltage `bat_vol` sebagai fallback!).*
    *   **Sistem Log:** Menampilkan jejak komunikasi sistem (seperti notifikasi "Mission Uploaded" atau penolakan perintah).

---

## 4. Operasi Penerbangan (SOP)

Berikut adalah Standar Operasional Prosedur untuk menerbangkan drone dari Dashboard:

### A. Lepas Landas (Takeoff) Standar
1. Pastikan baterai dan sinyal dalam kondisi hijau.
2. **PENTING:** Pastikan Flight Mode berada di **STABILIZE**, **LOITER**, atau **GUIDED**. ArduPilot memiliki sistem keamanan yang akan **menolak (Reject)** perintah Arming jika drone berada di mode otonom seperti RTL, LAND, atau AUTO.
3. Klik tombol merah **"⚡ ARM DRONE"**. Perhatikan putaran baling-baling pada simulator dan perubahan warna tombol.
    *   *(Catatan Auto-Disarm: Jika Anda tidak melakukan Takeoff dalam waktu 10 detik setelah Arming, sistem akan mematikan mesin secara otomatis demi keamanan)*.
4. Segera klik tombol **"TAKEOFF"** di panel kanan sebelum 10 detik berlalu.
5. Sebuah modal akan muncul. Masukkan target ketinggian (contoh: `15` meter), lalu klik **"LAUNCH"**.
6. Drone akan beralih ke mode `GUIDED` dan mendaki secara otomatis.

> [!TIP]
> Jika "Takeoff" ditekan namun ditolak, periksa panel **Log**. Drone mungkin menolak lepas landas jika GPS belum mengunci kordinat awal.

### B. Perencanaan Misi (Mission Planner)
1. Klik **Ikon Peta (Waypoints)** yang mengambang di pojok kanan bawah peta. Layar akan menjadi agak gelap (*Planning Mode*).
2. Klik beberapa titik di peta secara berurutan untuk membentuk rute. Garis biru akan menghubungkan target Anda.
3. Klik tombol **"UPLOAD MISSION"** yang muncul.
4. Jika berhasil, sistem log akan menampilkan konfirmasi "MISSION UPLOADED". Garis rute putus-putus kini menghubungkan langsung dari hidung drone menuju titik pertama.

### C. Menjalankan Misi
1. Pastikan drone sudah berada di udara (telah di-Takeoff).
2. Klik opsi mode **"AUTO"** dari panel kanan.
3. Drone akan bergerak menyusuri titik-titik koordinat yang telah Anda unggah.

### D. Kembali & Mendarat (RTL)
- Dalam keadaan darurat, atau jika misi telah selesai, klik tombol **"RETURN TO LAUNCH" (RTL)** di panel kontrol kanan.
- Drone akan kembali ke titik lepas landas awal pada ketinggian stabil dan perlahan turun untuk **LAND** otomatis. Mesin akan mati (Disarmed) segera setelah mendarat.

---

## 5. Dokumentasi Pengujian Fungsional

Semua fungsi di atas telah diuji secara komprehensif oleh *subagent* kecerdasan buatan. Anda dapat meninjau video bukti pengujian *End-to-End* pada rekaman interaksi peramban berikut:

![Bukti Pengujian Komprehensif](/Users/aldriknoel/.gemini/antigravity-ide/brain/da30be76-73c7-442c-affd-be4260d58c4a/gcs_comprehensive_test_1782287088642.webp)

> [!NOTE]
> Sistem GCS kita telah mencapai tingkat **Stabilitas Fase 5 (Full Two-Way Control & Flight Trajectory Logging)**. Selamat menggunakan sistem ini untuk operasi perusahaan Anda!
