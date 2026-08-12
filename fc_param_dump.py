"""
FC Parameter Dumper & Segmenter
================================
Menarik SELURUH parameter langsung dari Flight Controller (live, via MAVLink
PARAM protocol) -- bukan daftar asumsi -- lalu mengelompokkannya berdasarkan
prefix nama parameter sesuai konvensi resmi ArduPilot.

PENTING soal keakuratan:
- Daftar PARAMETER dan NILAINYA: 100% ditarik langsung dari FC Anda saat
  script ini dijalankan. Tidak ada yang di-hardcode/ditebak.
- Deskripsi KATEGORI (mis. "COMPASS_ = pengaturan magnetometer"): ini dari
  dokumentasi resmi ArduPilot (https://ardupilot.org/plane/docs/parameters.html),
  karena penamaan prefix adalah konvensi standar ArduPilot, bukan spesifik
  per-board. Prefix yang tidak saya kenali akan ditandai "PERLU DICEK MANUAL"
  -- bukan dipaksa masuk kategori yang belum tentu benar.

Cara pakai:
    python3 fc_param_dump.py

Output:
    - fc_params_raw_<timestamp>.csv   -> daftar lengkap semua parameter + nilai
    - fc_params_grouped_<timestamp>.txt -> ringkasan dikelompokkan per kategori
"""

import sys
import csv
import time
from datetime import datetime
from collections import defaultdict
from pymavlink import mavutil

PORT = '/dev/tty.usbmodem3101'
BAUD = 115200
TIMEOUT_TOTAL = 60      # detik maksimum menunggu semua parameter
RETRY_ROUNDS = 3        # berapa kali coba ulang minta parameter yang hilang

# Prefix -> (Nama Kategori, Deskripsi) berdasarkan dokumentasi resmi ArduPilot.
# Sumber: https://ardupilot.org/plane/docs/parameters.html dan
#         https://ardupilot.org/copter/docs/parameters.html
# Ini deskripsi UMUM ArduPilot -- bukan klaim spesifik tentang board Anda.
PREFIX_MAP = {
    'ACRO_':     ('Mode ACRO',                'Pengaturan mode akrobatik manual'),
    'AHRS_':     ('Attitude Estimation',      'Pengaturan sistem estimasi orientasi (AHRS)'),
    'AIRSPEED_': ('Sensor Airspeed',          'Kalibrasi & failsafe sensor kecepatan udara'),
    'ARSPD_':    ('Sensor Airspeed',          'Kalibrasi & failsafe sensor kecepatan udara'),
    'ARMING_':   ('Arming Checks',            'Aturan pre-arm check sebelum motor boleh nyala'),
    'ATC_':      ('Attitude Control',         'Tuning PID kontrol attitude (roll/pitch/yaw)'),
    'AVD_':      ('Obstacle Avoidance',       'Pengaturan penghindaran objek/tabrakan'),
    'BATT':      ('Battery Monitor',          'Konfigurasi monitor baterai & failsafe'),
    'BRD_':      ('Board / Hardware',         'Pengaturan level board (safety switch, dsb.)'),
    'CAM':       ('Camera / Gimbal',          'Kontrol kamera dan gimbal'),
    'COMPASS_':  ('Compass / Magnetometer',   'Kalibrasi kompas, offset, deklinasi'),
    'EK2_':      ('EKF2 (legacy)',            'Extended Kalman Filter versi 2 (estimasi posisi/attitude)'),
    'EK3_':      ('EKF3',                     'Extended Kalman Filter versi 3 (estimasi posisi/attitude)'),
    'FENCE_':    ('Geofence',                 'Batas area terbang otomatis'),
    'FLTMODE':   ('Flight Mode Channel',      'Mapping channel RC ke mode terbang'),
    'FS_':       ('Failsafe',                 'Perilaku saat link/baterai/GPS hilang'),
    'GPS_':      ('GPS',                      'Konfigurasi module GPS'),
    'INS_':      ('Inertial Sensors (IMU)',   'Kalibrasi accelerometer & gyroscope'),
    'LAND_':     ('Landing',                  'Parameter fase pendaratan otomatis'),
    'LOG_':      ('Logging',                  'Pengaturan dataflash log onboard'),
    'MOT_':      ('Motor Output',             'Mapping & limit output motor/ESC'),
    'NAVL1_':    ('L1 Navigation Controller', 'Tuning controller navigasi lateral (fixed-wing)'),
    'NTUN_':     ('Navigation Tuning',        'Tuning navigasi VTOL/Copter'),
    'PTCH2SRV_': ('Pitch to Servo',           'Mapping kontrol pitch ke servo (fixed-wing)'),
    'Q_':        ('QuadPlane / VTOL',         'SELURUH pengaturan VTOL: transisi, motor, mode hover'),
    'RC':        ('RC Input',                 'Mapping & kalibrasi channel radio control'),
    'RCMAP_':    ('RC Channel Mapping',       'Pemetaan fungsi ke channel RC tertentu'),
    'RLL2SRV_':  ('Roll to Servo',            'Mapping kontrol roll ke servo (fixed-wing)'),
    'RNGFND':    ('Rangefinder',              'Sensor jarak (lidar/sonar) untuk ketinggian'),
    'RTL_':      ('Return to Launch',         'Parameter perilaku mode RTL'),
    'SCHED_':    ('Scheduler',                'Pengaturan loop rate internal firmware'),
    'SERIAL':    ('Serial Ports',             'Konfigurasi tiap port serial FC (baud, protokol)'),
    'SERVO':     ('Servo Output',             'Mapping & range tiap channel output servo'),
    'SIM_':      ('Simulation (SITL only)',   'Parameter khusus simulasi -- tidak relevan di hardware asli'),
    'STAT_':     ('Statistics',               'Statistik internal (waktu terbang, dsb.)'),
    'TECS_':     ('Total Energy Control',     'Tuning kontrol energi (kecepatan+ketinggian) fixed-wing'),
    'TERRAIN_':  ('Terrain Following',        'Pengaturan navigasi mengikuti kontur tanah'),
    'TRIM_':     ('Trim',                     'Kalibrasi netral servo/kontrol'),
    'TUNE_':     ('In-flight Tuning',         'Tuning parameter via channel RC saat terbang'),
    'WP_':       ('Waypoint Navigation',      'Perilaku navigasi antar-waypoint'),
    'WPNAV_':    ('Waypoint Navigation',      'Kecepatan & akselerasi navigasi waypoint (Copter/VTOL)'),
}


def categorize(param_name):
    """Cari prefix yang cocok, urutkan dari yang paling spesifik/panjang dulu
    supaya 'ARSPD_' tidak keliru ketangkep prefix pendek lain."""
    for prefix in sorted(PREFIX_MAP.keys(), key=len, reverse=True):
        if param_name.startswith(prefix):
            return PREFIX_MAP[prefix]
    return ('PERLU DICEK MANUAL', 'Prefix tidak dikenali di daftar dokumentasi ArduPilot yang saya punya')


def dump_all_params(conn):
    print('Meminta daftar seluruh parameter dari FC...')
    conn.mav.param_request_list_send(conn.target_system, conn.target_component)

    params = {}       # index -> (name, value, type)
    expected_count = None
    start = time.time()

    while time.time() - start < TIMEOUT_TOTAL:
        msg = conn.recv_match(type='PARAM_VALUE', blocking=True, timeout=2)
        if msg is None:
            continue
        expected_count = msg.param_count
        params[msg.param_index] = (msg.param_id, msg.param_value, msg.param_type)

        if len(params) % 100 == 0:
            print(f'  ... {len(params)}/{expected_count} diterima')

        if expected_count and len(params) >= expected_count:
            break

    print(f'Diterima {len(params)} dari total {expected_count} parameter (tahap 1).')

    # Retry untuk index yang hilang (kadang ada paket drop di serial)
    if expected_count:
        for round_num in range(RETRY_ROUNDS):
            missing = [i for i in range(expected_count) if i not in params]
            if not missing:
                break
            print(f'Retry ronde {round_num+1}: meminta ulang {len(missing)} parameter yang hilang...')
            for idx in missing:
                conn.mav.param_request_read_send(
                    conn.target_system, conn.target_component, b'', idx)
                msg = conn.recv_match(type='PARAM_VALUE', blocking=True, timeout=1)
                if msg and msg.param_index == idx:
                    params[idx] = (msg.param_id, msg.param_value, msg.param_type)

    still_missing = expected_count - len(params) if expected_count else 0
    if still_missing > 0:
        print(f'PERINGATAN: {still_missing} parameter tetap tidak terbaca setelah {RETRY_ROUNDS} retry.')

    return params, expected_count


def main():
    print(f'Menyambung ke {PORT} @ {BAUD} baud...')
    conn = mavutil.mavlink_connection(PORT, baud=BAUD)
    conn.wait_heartbeat(timeout=10)
    print(f'Terhubung. sysid={conn.target_system} compid={conn.target_component}\n')

    params, expected_count = dump_all_params(conn)

    timestamp = datetime.now().strftime('%Y%m%d_%H%M%S')
    raw_file = f'fc_params_raw_{timestamp}.csv'
    grouped_file = f'fc_params_grouped_{timestamp}.txt'

    # --- Tulis raw CSV: daftar lengkap, apa adanya dari FC ---
    with open(raw_file, 'w', newline='') as f:
        writer = csv.writer(f)
        writer.writerow(['index', 'param_name', 'value', 'mavlink_type'])
        for idx in sorted(params.keys()):
            name, value, ptype = params[idx]
            writer.writerow([idx, name, value, ptype])
    print(f'\nRaw dump tersimpan: {raw_file} ({len(params)} baris)')

    # --- Kelompokkan per kategori ---
    grouped = defaultdict(list)
    for idx, (name, value, ptype) in params.items():
        category, description = categorize(name)
        grouped[(category, description)].append((name, value))

    with open(grouped_file, 'w') as f:
        header = (
            f'FC Parameter Segmentation Report\n'
            f'Sumber: {PORT} (live dari FC, {timestamp})\n'
            f'Total parameter di FC ini: {expected_count}\n'
            f'Berhasil dibaca: {len(params)}\n'
            f'{"="*70}\n\n'
        )
        f.write(header)
        print('\n' + header)

        # Urutkan kategori dari yang paling banyak parameternya
        for (category, description), items in sorted(
                grouped.items(), key=lambda kv: -len(kv[1])):
            block = (
                f'## {category}  ({len(items)} parameter)\n'
                f'{description}\n'
                f'{"-"*60}\n'
            )
            for name, value in sorted(items):
                block += f'  {name:<20} = {value}\n'
            block += '\n'
            f.write(block)
            print(block)

    print(f'Ringkasan per kategori tersimpan: {grouped_file}')


if __name__ == '__main__':
    main()