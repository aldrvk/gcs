/**
 * UdpTransport — MAVLink transport over UDP datagrams.
 *
 * Responsibilities:
 *   - Bind a UDP socket and emit 'data' for every incoming packet
 *   - Auto-discover the drone endpoint from incoming HEARTBEAT rinfo
 *   - Provide write() to unicast to the discovered endpoint
 *   - Provide broadcast() for discovery heartbeat probing
 *   - Emit 'endpoint-resolved' when the drone address is first learned
 *     or when it changes (network rebind)
 *
 * This transport does NOT handle:
 *   - MAVLink parsing (that's server.js / mavReceiver)
 *   - Heartbeat liveness / staleness (that's application-layer in server.js)
 *   - Heartbeat message construction (server.js owns the MAVLink sender)
 *
 * KNOWN LAYERING COMPROMISE: This transport inspects raw MAVLink v1/v2
 * header bytes (magic, sysid, msgid) to identify HEARTBEAT packets for
 * auto-discovery. This means UdpTransport has baked-in MAVLink protocol
 * knowledge — it is NOT fully protocol-agnostic. This is intentional:
 * UDP auto-discovery requires identifying the vehicle before the MAVLink
 * parser in server.js has a chance to process the packet. Future transports
 * (serial, TCP, MQTT) will NOT need this because their endpoint is known
 * at connection time (port open, socket connect, broker subscribe).
 *
 * Config shape (passed to open()):
 *   {
 *     port: number,              // Local UDP port to bind (default 14550)
 *     discoveryMode: string,     // 'auto' | 'static' | 'broadcast'
 *     staticHost: string | null, // Required if discoveryMode === 'static'
 *     staticPort: number | null, // Defaults to config.port
 *   }
 */

const dgram = require('dgram');
const MavlinkTransport = require('./MavlinkTransport');

class UdpTransport extends MavlinkTransport {
  constructor() {
    super();
    this._socket = null;
    this._endpoint = null;  // { address, port } or null
    this._config = null;
    this._closed = false;
    // Rate-limited debug logging for non-matching packets during discovery
    this._lastDiscoveryDebugTime = 0;
    this._discoveryDebugCount = 0;
  }

  /**
   * @param {Object} config
   * @param {number} [config.port=14550]
   * @param {string} [config.discoveryMode='auto']
   * @param {string|null} [config.staticHost=null]
   * @param {number|null} [config.staticPort=null]
   */
  async open(config) {
    this._config = {
      port: config.port || 14550,
      discoveryMode: (config.discoveryMode || 'auto').toLowerCase(),
      staticHost: config.staticHost || null,
      staticPort: config.staticPort || null,
    };

    // In static mode, endpoint is known immediately
    if (this._config.discoveryMode === 'static') {
      if (!this._config.staticHost) {
        throw new Error('UdpTransport: static mode requires staticHost');
      }
      this._endpoint = {
        address: this._config.staticHost,
        port: this._config.staticPort || this._config.port,
      };
    }

    return new Promise((resolve, reject) => {
      this._socket = dgram.createSocket({ type: 'udp4', reuseAddr: true });

      this._socket.on('message', (data, rinfo) => {
        // ── Auto-discovery: inspect raw MAVLink header for HEARTBEAT from sysid 1 ──
        this._handleDiscovery(data, rinfo);

        // ── Emit raw bytes to the application layer (server.js) ──
        this.emit('data', data, {
          remoteAddress: rinfo.address,
          remotePort: rinfo.port,
        });
      });

      this._socket.on('error', (err) => {
        this.emit('error', err);
      });

      this._socket.bind(this._config.port, '0.0.0.0', () => {
        this._socket.setBroadcast(true);

        const modeLabel = this._config.discoveryMode === 'static'
          ? `static → ${this._config.staticHost}:${this._endpoint.port}`
          : `${this._config.discoveryMode} mode (listening for drone HEARTBEAT)`;
        console.log(`[UDP] Socket bound on 0.0.0.0:${this._config.port} | ${modeLabel}`);

        this.emit('open');

        // If static mode, emit endpoint-resolved immediately
        if (this._endpoint) {
          this.emit('endpoint-resolved', { ...this._endpoint });
        }

        resolve();
      });

      // Handle bind error
      this._socket.once('error', (err) => {
        if (!this._closed) {
          reject(err);
        }
      });
    });
  }

  /**
   * Inspect raw MAVLink bytes for HEARTBEAT from sysid 1.
   * If found, update the cached endpoint and emit 'endpoint-resolved'.
   *
   * KNOWN LAYERING COMPROMISE: This method reads raw MAVLink header bytes
   * (magic 0xFE/0xFD, sysid at offset 3/5, msgid at offset 5/7-9) to
   * identify HEARTBEAT packets without a full MAVLink parser. See module
   * JSDoc for rationale.
   *
   * @private
   */
  _handleDiscovery(data, rinfo) {
    if (this._config.discoveryMode === 'static') return;
    if (data.length < 6) return; // Too short for any MAVLink frame

    const magic = data[0];
    let sysid, msgid, mavVer;

    if (magic === 0xFE && data.length >= 6) {
      // MAVLink v1: [0xFE, len, seq, sysid, compid, msgid, ...]
      sysid = data[3];
      msgid = data[5];
      mavVer = 'v1';
    } else if (magic === 0xFD && data.length >= 10) {
      // MAVLink v2: [0xFD, len, incompat, compat, seq, sysid, compid, msgid_lo, msgid_mid, msgid_hi, ...]
      sysid = data[5];
      msgid = data[7] | (data[8] << 8) | (data[9] << 16);
      mavVer = 'v2';
    } else {
      // Not a recognized MAVLink frame — skip silently
      return;
    }

    // Ignore our own outbound packets (GCS sysid 254/255)
    if (sysid === 254 || sysid === 255) return;

    const isHeartbeat = (sysid === 1 && msgid === 0);

    if (!isHeartbeat) {
      // Debug: log non-matching packets during discovery so we can diagnose
      // if HEARTBEAT detection is failing (rate-limited to once per 5s)
      if (!this._endpoint) {
        this._discoveryDebugCount++;
        const now = Date.now();
        if (now - this._lastDiscoveryDebugTime > 5000) {
          console.log(`[DISCOVERY-DBG] ${this._discoveryDebugCount} non-HB packet(s) in last ${Math.round((now - this._lastDiscoveryDebugTime) / 1000)}s | last: ${rinfo.address}:${rinfo.port} ${mavVer} sysid=${sysid} msgid=${msgid} len=${data.length}`);
          this._lastDiscoveryDebugTime = now;
          this._discoveryDebugCount = 0;
        }
      }
      return;
    }

    // Matched: HEARTBEAT from sysid 1
    const sender = `${rinfo.address}:${rinfo.port}`;

    if (!this._endpoint) {
      // First discovery
      this._endpoint = { address: rinfo.address, port: rinfo.port };
      console.log(`[DISCOVERY] 🎯 Drone auto-discovered at ${sender} (MAVLink ${mavVer})`);
      this.emit('endpoint-resolved', { ...this._endpoint });
    } else if (this._endpoint.address !== rinfo.address || this._endpoint.port !== rinfo.port) {
      // IP changed — network rebind
      const oldTarget = `${this._endpoint.address}:${this._endpoint.port}`;
      this._endpoint = { address: rinfo.address, port: rinfo.port };
      console.log(`[DISCOVERY] 🔄 Drone endpoint rebind: ${oldTarget} → ${sender}`);
      this.emit('endpoint-resolved', { ...this._endpoint });
    }
    // If same endpoint, no event needed — heartbeat liveness is tracked by server.js
  }

  /**
   * Send raw bytes to the resolved drone endpoint (unicast).
   */
  write(buffer, callback) {
    if (!this._endpoint) {
      const err = new Error('[UDP] Cannot send: no drone endpoint discovered yet');
      if (callback) callback(err);
      else console.warn(err.message);
      return;
    }
    if (!this._socket) {
      const err = new Error('[UDP] Cannot send: socket not open');
      if (callback) callback(err);
      else console.warn(err.message);
      return;
    }
    this._socket.send(buffer, this._endpoint.port, this._endpoint.address, callback);
  }

  /**
   * Send raw bytes via UDP broadcast (for discovery probing).
   */
  broadcast(buffer, port, address, callback) {
    if (!this._socket) {
      const err = new Error('[UDP] Cannot broadcast: socket not open');
      if (callback) callback(err);
      else console.warn(err.message);
      return;
    }
    this._socket.send(buffer, port, address, callback);
  }

  /**
   * Whether a drone endpoint has been resolved.
   */
  get isConnected() {
    return this._endpoint !== null;
  }

  /**
   * Clear the cached endpoint (e.g., after heartbeat timeout triggers
   * re-discovery). Called by server.js when entering DISCOVERING state.
   */
  clearEndpoint() {
    this._endpoint = null;
  }

  /**
   * Gracefully close the UDP socket.
   */
  async close() {
    this._closed = true;
    return new Promise((resolve) => {
      if (this._socket) {
        try {
          this._socket.close(() => {
            console.log('[UDP] Socket closed.');
            this.emit('close');
            resolve();
          });
        } catch {
          // Already closed
          this.emit('close');
          resolve();
        }
      } else {
        this.emit('close');
        resolve();
      }
    });
  }
}

module.exports = UdpTransport;
