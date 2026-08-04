# Sistem UAV Modular dengan Single Airframe Design

Dengan desain airframe tunggal ini, pesawat dapat menjalankan tiga misi operasional yang berbeda hanya dengan mengganti kotak modulnya.

## Modul Payload (Swappable Payload Pods)

### 1. Modul SAR (Search and Rescue)

Kotak ini dioptimalkan untuk misi pemantauan udara. Di dalamnya terintegrasi:

- Kamera beresolusi tinggi
- Spotlight (lampu sorot) berdaya tinggi untuk operasi dengan minim cahaya

Data visual dari kamera diproses secara langsung (**onboard**) menggunakan algoritma *computer vision* tingkat lanjut (seperti **YOLO**) untuk mengidentifikasi lokasi korban terdampak bencana secara presisi dan *real time*.

### 2. Modul Logistik

Kotak modul ini difungsikan sebagai wadah (*cargo bay*) untuk pengiriman bantuan medis darurat atau suplai ringan ke wilayah terisolasi.

- Dilengkapi dengan pintu bawah (*hatch*) mekanis yang dikendalikan oleh motor servo
- Melalui integrasi dengan sistem kendali terbang, servo akan memicu pintu untuk terbuka dan melepaskan muatan secara otonom tepat saat wahana memasuki titik koordinat yang telah diprogram

### 3. Modul Komunikasi (Airborne Communication Relay)

Sebagai respon terhadap masalah infrastruktur telekomunikasi yang lumpuh saat bencana (*blackout*), kotak ini berisi:

- Modul transceiver jarak jauh
- Antena omnidirectional yang terhubung dengan Computer Companion pada UAV

Modul ini mengubah wahana menjadi router udara atau *node relay* terbang, membentuk jaringan komunikasi darurat mandiri yang memungkinkan pertukaran data antar tim relawan di lapangan melalui protokol jaringan khusus.

---

## Sistem Kendali Terbang

Pesawat ini telah dilengkapi dengan fitur-fitur berikut untuk mendukung kelancaran misi:

- **Manual Pilot Control**
- **Autopilot** otonom

### Flight Controller (FC) Kustom

Sebagai inti dari sistem kendali terbang, dikembangkan Flight Controller (FC) kustom secara mandiri menggunakan mikrokontroler arsitektur **STM32H743**.

Pemilihan mikrokontroler ini didasari oleh kebutuhan komputasi yang tinggi untuk:

- Memproses algoritma kestabilan masa transisi VTOL
- Navigasi secara presisi dengan latensi yang sangat rendah

### Fitur Keamanan: Fail Safe

Sebagai fitur keamanan ekstra, pesawat ini juga telah dilengkapi dengan mode **Fail Safe**. Ketika pesawat terputus dari koneksi Ground Control Station (GCS) maupun sinyal radio pilot, pesawat akan:

- Melakukan **loiter** (terbang mengitari titik tertentu) secara otomatis, atau
- Menjalankan protokol **Return to Launch (RTL)**

---

## Ground Control Station (GCS) Berbasis Website

GCS memiliki peran krusial untuk melakukan:

- Perencanaan misi
- Pemantauan data penerbangan
- Penyesuaian parameter kontrol pesawat

Berbeda dengan GCS konvensional, dikembangkan GCS kustom berbasis website untuk memfasilitasi antarmuka yang lebih dinamis dan terintegrasi.

### Graphical User Interface (GUI)

Website ini dilengkapi dengan GUI interaktif yang menampilkan:

- **Heads Up Display (HUD)** untuk memantau parameter krusial:
  - Ketinggian
  - Pitch / roll / yaw
  - Kecepatan
  - Voltase baterai
- **Maps dinamis** yang terhubung secara real-time dengan modul GPS pesawat untuk melacak lokasi presisi serta lintasan terbang (*trajectory*) wahana di udara

Inovasi GCS berbasis website ini dirancang agar tersinkronisasi penuh dengan konsep wahana modular (*Swappable Payload Pods*).

### Webpage Khusus per Payload

Di dalam website GCS tersebut, terdapat halaman antarmuka (*webpage*) yang didedikasikan khusus untuk mengontrol dan memonitor ketiga fungsi payload secara spesifik:

#### Webpage SAR
- Menampilkan *live streaming* video dari kamera di wahana
- Antarmuka hasil deteksi *computer vision* untuk memetakan lokasi korban secara visual

#### Webpage Logistik
- Menyediakan panel kontrol untuk memantau status muatan
- Tombol aktuasi jarak jauh untuk memicu motor servo, sehingga pintu modul logistik dapat melepaskan bantuan (*dropping*) secara otonom di titik koordinat yang telah ditentukan

#### Webpage Komunikasi
- Menampilkan dasbor pemantauan lalu lintas data dari node relay udara secara terpusat
- Indikator kekuatan sinyal secara real-time antara wahana dengan tim darat
- Visualisasi estimasi radius cakupan pancaran sinyal pada peta dinamis berdasarkan ketinggian terbang pesawat
- Log aktivitas arsitektur jaringan untuk memastikan paket data tersalurkan tanpa jeda antar titik koordinat relawan
