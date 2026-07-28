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
   * @private
   */
  _handleDiscovery(data, rinfo) {
    if (this._config.discoveryMode === 'static') return;

    // MAVLink v1: [0xFE, len, seq, sysid, compid, msgid, ...]
    const isV1Heartbeat = data.length >= 6 && data[0] === 0xFE && data[3] === 1 && data[5] === 0;
    // MAVLink v2: [0xFD, len, incompat, compat, seq, sysid, compid, msgid_lo, msgid_mid, msgid_hi, ...]
    const isV2Heartbeat = data.length >= 10 && data[0] === 0xFD && data[5] === 1 && data[7] === 0 && data[8] === 0 && data[9] === 0;

    if (!isV1Heartbeat && !isV2Heartbeat) return;

    const sender = `${rinfo.address}:${rinfo.port}`;
    const mavVer = isV1Heartbeat ? 'v1' : 'v2';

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
