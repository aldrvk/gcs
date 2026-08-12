#!/usr/bin/env python3
"""
FC Diagnostic Tool — koneksi persisten ke Flight Controller via serial,
dengan logging ke file supaya hasil test tidak hilang.

Cara pakai:
    python3 fc_diagnostic.py heartbeat      # cek heartbeat + mode saat ini
    python3 fc_diagnostic.py sensors        # cek EKF + sensor health + GPS + decode bitmask
    python3 fc_diagnostic.py discover [sec]  # listen & log semua message type yang diterima
    python3 fc_diagnostic.py params         # fetch & dump semua parameter ke params_dump.txt
    python3 fc_diagnostic.py setmode 19     # ganti mode ke nomor tertentu
    python3 fc_diagnostic.py setparam GPS1_TYPE 1   # set 1 parameter di FC
    python3 fc_diagnostic.py watch          # pantau heartbeat terus-menerus (Ctrl+C berhenti)
"""

import os
import sys
import time
import logging
from datetime import datetime
from pymavlink import mavutil

# ── CHANGED: FC is no longer wired directly to this Mac. ──
# FC → Raspberry Pi (USB serial) → Rpanion (mavlink-router) → forwards
# via UDP to this Mac's ZeroTier IP. server.js/GCS already listens on
# port 14550, so this diagnostic script uses a SEPARATE port (14551)
# added as an extra "Telemetry Destination" in Rpanion's Flight
# Controller page — this way it runs independently without stealing
# packets from the live GCS.
#
# Old direct-serial config (kept for reference / rollback):
# PORT = '/dev/tty.usbmodem3101'
# BAUD = 115200
UDP_LISTEN = 'udpin:0.0.0.0:14551'

# Write log next to this script, not cwd
LOGFILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'fc_diagnostic.log')

logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s | %(message)s',
    handlers=[
        logging.FileHandler(LOGFILE),
        logging.StreamHandler(sys.stdout)
    ]
)
log = logging.getLogger()


def connect():
    log.info(f'Listening on {UDP_LISTEN} (forwarded from Raspberry Pi via Rpanion)...')
    conn = mavutil.mavlink_connection(UDP_LISTEN)
    # Longer timeout than the old serial version: there's now a Pi +
    # network hop in between, so allow a bit more time for the first
    # HEARTBEAT to arrive.
    hb = conn.wait_heartbeat(timeout=15)
    if hb:
        conn.target_system = hb.get_srcSystem()
        conn.target_component = hb.get_srcComponent()
        log.info(f'Connected. sysid={conn.target_system} compid={conn.target_component}')
        log.info(f'[WIRE RAW PYMAVLINK] srcSystem={hb.get_srcSystem()} srcComponent={hb.get_srcComponent()} msgId={hb.get_msgId()}')
    return conn


def flush_buffer(conn):
    """Kosongkan pesan HEARTBEAT lama supaya pembacaan berikutnya genuinely fresh."""
    while conn.recv_match(type='HEARTBEAT', blocking=False):
        pass


def cmd_heartbeat(conn):
    hb = conn.messages.get('HEARTBEAT')
    if hb:
        log.info(f'[WIRE RAW PYMAVLINK HB] srcSystem={hb.get_srcSystem()} srcComponent={hb.get_srcComponent()}')
        log.info(f'type={hb.type} autopilot={hb.autopilot} base_mode={hb.base_mode} '
                  f'custom_mode={hb.custom_mode} system_status={hb.system_status}')
        armed = bool(hb.base_mode & mavutil.mavlink.MAV_MODE_FLAG_SAFETY_ARMED)
        log.info(f'ARMED: {armed}')


def decode_sys_status_sensors(present, enabled, health):
    log.info("\n=== PROGRAMMATIC SYS_STATUS SENSOR DECODER ===")
    log.info(f"{'Sensor Name':<32} | {'Present':<7} | {'Enabled':<7} | {'Healthy':<7}")
    log.info("-" * 62)
    
    sensor_enum = mavutil.mavlink.enums.get('MAV_SYS_STATUS_SENSOR', {})
    for val, item in sorted(sensor_enum.items(), key=lambda x: x[0]):
        name = item.name.replace('MAV_SYS_STATUS_SENSOR_', '')
        is_present = bool(present & val)
        is_enabled = bool(enabled & val)
        is_healthy = bool(health & val)
        log.info(f"{name:<32} | {str(is_present):<7} | {str(is_enabled):<7} | {str(is_healthy):<7}")


def cmd_sensors(conn):
    conn.mav.request_data_stream_send(
        conn.target_system, conn.target_component,
        mavutil.mavlink.MAV_DATA_STREAM_ALL, 4, 1)  # 4Hz
    time.sleep(0.5)

    sys_status = conn.recv_match(type='SYS_STATUS', blocking=True, timeout=5)
    if sys_status:
        log.info(f'Sensor present bitmask:  {sys_status.onboard_control_sensors_present}')
        log.info(f'Sensor enabled bitmask:  {sys_status.onboard_control_sensors_enabled}')
        log.info(f'Sensor health bitmask:   {sys_status.onboard_control_sensors_health}')
        log.info(f'Battery: {sys_status.voltage_battery}mV, {sys_status.battery_remaining}%')
        decode_sys_status_sensors(
            sys_status.onboard_control_sensors_present,
            sys_status.onboard_control_sensors_enabled,
            sys_status.onboard_control_sensors_health
        )
    else:
        log.warning('Tidak ada SYS_STATUS diterima dalam 5 detik')

    gps = conn.recv_match(type='GPS_RAW_INT', blocking=True, timeout=5)
    if gps:
        log.info(f'GPS fix_type={gps.fix_type} sats={gps.satellites_visible} eph={gps.eph}')
    else:
        log.warning('Tidak ada GPS_RAW_INT diterima dalam 5 detik.')

    ekf = conn.recv_match(type='EKF_STATUS_REPORT', blocking=True, timeout=5)
    if ekf:
        log.info(f'EKF flags={ekf.flags} velocity_variance={ekf.velocity_variance} pos_horiz_variance={ekf.pos_horiz_variance}')
    else:
        log.warning('Tidak ada EKF_STATUS_REPORT diterima dalam 5 detik.')


def cmd_discover(conn, duration=15):
    log.info(f'Listening on serial for {duration} seconds to discover all MAVLink message types...')
    conn.mav.request_data_stream_send(
        conn.target_system, conn.target_component,
        mavutil.mavlink.MAV_DATA_STREAM_ALL, 4, 1)
    
    start_time = time.time()
    counts = {}
    
    while time.time() - start_time < duration:
        msg = conn.recv_match(blocking=True, timeout=1.0)
        if msg:
            msg_type = msg.get_type()
            if msg_type != 'BAD_DATA':
                counts[msg_type] = counts.get(msg_type, 0) + 1
            
    elapsed = time.time() - start_time
    log.info(f"\n=== MAVLINK MESSAGE DISCOVERY SUMMARY ({elapsed:.1f}s) ===")
    log.info(f"{'Message Type':<30} | {'Count':<8} | {'Rate (Hz)':<10}")
    log.info("-" * 54)
    for msg_type, count in sorted(counts.items(), key=lambda x: x[1], reverse=True):
        rate = count / elapsed
        log.info(f"{msg_type:<30} | {count:<8} | {rate:<10.2f}")
    return counts


def cmd_params(conn):
    log.info("Requesting full parameter list (PARAM_REQUEST_LIST)...")
    conn.mav.param_request_list_send(conn.target_system, conn.target_component)
    
    params = {}
    start_time = time.time()
    last_msg_time = time.time()
    
    while time.time() - last_msg_time < 4.0 and time.time() - start_time < 30.0:
        msg = conn.recv_match(type='PARAM_VALUE', blocking=True, timeout=2.0)
        if msg:
            param_id = msg.param_id.rstrip('\x00') if isinstance(msg.param_id, str) else msg.param_id.decode('utf-8', errors='ignore').rstrip('\x00')
            params[param_id] = msg.param_value
            last_msg_time = time.time()
            if len(params) % 50 == 0 or (hasattr(msg, 'param_index') and msg.param_index == msg.param_count - 1):
                log.info(f"Fetched {len(params)} / {getattr(msg, 'param_count', '?')} params... (latest: {param_id}={msg.param_value})")

    log.info(f"Finished fetching parameters. Total retrieved: {len(params)}")
    
    dump_path = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'params_dump.txt')
    with open(dump_path, 'w') as f:
        for name in sorted(params.keys()):
            f.write(f"{name} = {params[name]}\n")
    log.info(f"Full parameter list dumped to: {dump_path}")
    
    key_params = ['Q_ENABLE', 'Q_RTL_MODE', 'FRAME_CLASS', 'GPS_TYPE', 'BATT_MONITOR']
    log.info("\n=== TARGET PARAMETER VALUES ===")
    for k in key_params:
        val = params.get(k, 'NOT_FOUND')
        log.info(f"  {k:<15} = {val}")
    return params


def cmd_getparam(conn, param_name):
    flush_buffer(conn)
    log.info(f'Meminta nilai saat ini: {param_name}')
    conn.mav.param_request_read_send(
        conn.target_system, conn.target_component,
        param_name.encode('utf-8'), -1
    )
    for _ in range(10):
        msg = conn.recv_match(type='PARAM_VALUE', blocking=True, timeout=2)
        if msg:
            name = msg.param_id.rstrip('\x00') if isinstance(msg.param_id, str) else msg.param_id.decode('utf-8', errors='ignore').rstrip('\x00')
            if name == param_name:
                log.info(f'NILAI SAAT INI: {param_name} = {msg.param_value}')
                return msg.param_value
    log.warning(f'Tidak dapat balasan untuk {param_name}.')
    return None


def cmd_setparam(conn, param_name, param_value):
    flush_buffer(conn)
    val = float(param_value)
    log.info(f'Mengirim PARAM_SET: {param_name} = {val}')
    conn.mav.param_set_send(
        conn.target_system, conn.target_component,
        param_name.encode('utf-8'),
        val,
        mavutil.mavlink.MAV_PARAM_TYPE_REAL32
    )
    # FC harus echo balik PARAM_VALUE sebagai konfirmasi param benar-benar tersimpan
    for _ in range(10):
        msg = conn.recv_match(type='PARAM_VALUE', blocking=True, timeout=2)
        if msg:
            name = msg.param_id.rstrip('\x00') if isinstance(msg.param_id, str) else msg.param_id.decode('utf-8', errors='ignore').rstrip('\x00')
            if name == param_name:
                log.info(f'DIKONFIRMASI: {param_name} = {msg.param_value}')
                return True
    log.warning(f'TIDAK ADA KONFIRMASI untuk {param_name} — kemungkinan gagal tersimpan. Cek manual.')
    return False


def cmd_setmode(conn, mode_num):
    flush_buffer(conn)
    log.info(f'Mengirim SET_MODE ke custom_mode={mode_num}')
    conn.mav.set_mode_send(conn.target_system, 1, mode_num)
    for i in range(5):
        msg = conn.recv_match(type='HEARTBEAT', blocking=True, timeout=3)
        if msg:
            log.info(f'  HEARTBEAT #{i}: custom_mode={msg.custom_mode}')
        time.sleep(0.5)


def cmd_watch(conn):
    log.info('Memantau HEARTBEAT terus-menerus. Ctrl+C untuk berhenti.')
    try:
        while True:
            msg = conn.recv_match(type='HEARTBEAT', blocking=True, timeout=5)
            if msg:
                armed = bool(msg.base_mode & mavutil.mavlink.MAV_MODE_FLAG_SAFETY_ARMED)
                log.info(f'mode={msg.custom_mode} armed={armed} status={msg.system_status}')
    except KeyboardInterrupt:
        log.info('Dihentikan oleh user.')


def main():
    if len(sys.argv) < 2:
        print(__doc__)
        sys.exit(1)

    action = sys.argv[1]
    conn = connect()

    if action == 'heartbeat':
        cmd_heartbeat(conn)
    elif action == 'sensors':
        cmd_sensors(conn)
    elif action == 'discover':
        duration = int(sys.argv[2]) if len(sys.argv) > 2 else 15
        cmd_discover(conn, duration)
    elif action == 'params':
        cmd_params(conn)
    elif action == 'getparam':
        if len(sys.argv) < 3:
            print('Butuh nama param, contoh: python3 fc_diagnostic.py getparam GPS1_TYPE')
            sys.exit(1)
        cmd_getparam(conn, sys.argv[2])
    elif action == 'setparam':
        if len(sys.argv) < 4:
            print('Butuh nama param + nilai, contoh: python3 fc_diagnostic.py setparam GPS1_TYPE 1')
            sys.exit(1)
        cmd_setparam(conn, sys.argv[2], sys.argv[3])
    elif action == 'setmode':
        if len(sys.argv) < 3:
            print('Butuh nomor mode, contoh: python3 fc_diagnostic.py setmode 0')
            sys.exit(1)
        cmd_setmode(conn, int(sys.argv[2]))
    elif action == 'watch':
        cmd_watch(conn)
    else:
        print(f'Aksi tidak dikenal: {action}')
        print(__doc__)
        sys.exit(1)


if __name__ == '__main__':
    main()