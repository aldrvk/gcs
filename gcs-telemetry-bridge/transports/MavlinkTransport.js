/**
 * MavlinkTransport — Abstract base class for MAVLink transport layers.
 *
 * Defines the interface contract that all transport implementations
 * (UDP, Serial, TCP, MQTT) must satisfy. The bridge (server.js) programs
 * against this interface, never against a concrete transport.
 *
 * Events emitted:
 *   'data'              (buffer: Buffer, meta: object)  — raw MAVLink bytes received
 *   'error'             (err: Error)                    — transport-level error
 *   'open'              ()                              — transport is listening/connected
 *   'close'             ()                              — transport has been shut down
 *   'endpoint-resolved' (endpoint: object)              — destination address is known
 *                         For UDP: { address, port } learned from first HEARTBEAT
 *                         For Serial: {} on port open
 *                         For TCP: { address, port } on socket connect
 *
 * Lifecycle:
 *   const t = new SomeTransport();
 *   await t.open(config);   // start listening / connect
 *   t.write(buffer, cb);    // send MAVLink frame to resolved endpoint
 *   t.broadcast(buffer, cb);// send to broadcast address (UDP-only; no-op elsewhere)
 *   await t.close();        // graceful shutdown
 */

const EventEmitter = require('events');

class MavlinkTransport extends EventEmitter {
  constructor() {
    super();
  }

  /**
   * Start the transport (bind socket, open port, connect to broker, etc.).
   * Must emit 'open' when ready to receive data.
   *
   * @param {Object} config — Transport-specific configuration.
   * @returns {Promise<void>}
   */
  async open(config) {
    throw new Error('MavlinkTransport.open() must be implemented by subclass');
  }

  /**
   * Send raw MAVLink bytes to the resolved endpoint.
   * If no endpoint is resolved yet, calls back with an error.
   *
   * @param {Buffer} buffer — Raw MAVLink frame bytes.
   * @param {Function} [callback] — (err: Error | null) => void
   */
  write(buffer, callback) {
    throw new Error('MavlinkTransport.write() must be implemented by subclass');
  }

  /**
   * Send raw bytes via broadcast (UDP-specific concept).
   * For non-UDP transports, this is a successful no-op — calls back
   * immediately with no error so server.js logic stays transport-agnostic.
   *
   * @param {Buffer} buffer — Raw MAVLink frame bytes.
   * @param {number} port — Destination port for broadcast.
   * @param {string} address — Broadcast address (e.g. '255.255.255.255').
   * @param {Function} [callback] — (err: Error | null) => void
   */
  broadcast(buffer, port, address, callback) {
    // Default: successful no-op for non-UDP transports
    if (callback) callback(null);
  }

  /**
   * Gracefully close the transport.
   * Must emit 'close' when teardown is complete.
   *
   * @returns {Promise<void>}
   */
  async close() {
    throw new Error('MavlinkTransport.close() must be implemented by subclass');
  }

  /**
   * Whether a vehicle endpoint has been resolved and the transport
   * can deliver bytes. This reflects endpoint-resolved status ONLY,
   * not heartbeat liveness (which is tracked at the application layer).
   *
   * For UDP:    true once a HEARTBEAT rinfo is captured.
   * For Serial: true once the port is open.
   * For TCP:    true once the socket is connected.
   *
   * @returns {boolean}
   */
  get isConnected() {
    return false;
  }
}

module.exports = MavlinkTransport;
