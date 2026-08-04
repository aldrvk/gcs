/**
 * SerialTransport — MAVLink transport over a USB/UART serial connection.
 *
 * Responsibilities:
 *   - Open a serial port and emit 'data' for every incoming chunk
 *   - Emit 'endpoint-resolved' immediately on port open (serial has a
 *     fixed, known endpoint — no discovery needed)
 *   - Provide write() to send bytes to the serial port
 *   - broadcast() is a no-op (inherits default from MavlinkTransport)
 *   - Emit 'open' / 'close' / 'error' lifecycle events
 *
 * This transport does NOT handle:
 *   - MAVLink parsing (that's server.js / mavReceiver)
 *   - MAVLink framing/sync-byte detection (raw bytes are forwarded;
 *     the MAVLink parser in server.js handles frame boundaries)
 *   - Heartbeat liveness / staleness (application-layer in server.js)
 *
 * Config shape (passed to open()):
 *   {
 *     path: string,       // Serial port path (e.g. '/dev/tty.usbmodem3101')
 *     baudRate: number,    // Baud rate (default 115200)
 *   }
 */

const { SerialPort } = require('serialport');
const MavlinkTransport = require('./MavlinkTransport');

class SerialTransport extends MavlinkTransport {
  constructor() {
    super();
    this._port = null;
    this._config = null;
    this._closed = false;
  }

  /**
   * @param {Object} config
   * @param {string} config.path — Serial port device path
   * @param {number} [config.baudRate=115200]
   */
  async open(config) {
    this._config = {
      path: config.path,
      baudRate: config.baudRate || 115200,
    };

    if (!this._config.path) {
      throw new Error('SerialTransport: config.path is required');
    }

    return new Promise((resolve, reject) => {
      this._port = new SerialPort({
        path: this._config.path,
        baudRate: this._config.baudRate,
        autoOpen: false,
      });

      this._port.on('data', (data) => {
        this.emit('data', data, {
          remoteAddress: this._config.path,
          remotePort: 0,
        });
      });

      this._port.on('error', (err) => {
        this.emit('error', err);
      });

      this._port.on('close', () => {
        if (!this._closed) {
          // Unexpected close (cable disconnect, etc.)
          console.warn(`[SERIAL] Port ${this._config.path} closed unexpectedly`);
          this.emit('error', new Error(`Serial port ${this._config.path} closed unexpectedly`));
        }
      });

      this._port.open((err) => {
        if (err) {
          reject(new Error(`SerialTransport: failed to open ${this._config.path} @ ${this._config.baudRate} — ${err.message}`));
          return;
        }

        console.log(`[SERIAL] Port opened: ${this._config.path} @ ${this._config.baudRate} baud`);
        this.emit('open');

        // Serial has no discovery — endpoint is resolved immediately on port open
        this.emit('endpoint-resolved', {});

        resolve();
      });
    });
  }

  /**
   * Send raw bytes to the serial port.
   */
  write(buffer, callback) {
    if (!this._port || !this._port.isOpen) {
      const err = new Error('[SERIAL] Cannot send: port not open');
      if (callback) callback(err);
      else console.warn(err.message);
      return;
    }
    this._port.write(buffer, (err) => {
      if (err) {
        if (callback) callback(err);
        else console.warn(`[SERIAL] Write error: ${err.message}`);
        return;
      }
      // Drain ensures bytes are flushed to the OS serial buffer
      this._port.drain(callback);
    });
  }

  // broadcast() — inherits no-op from MavlinkTransport base class.
  // Serial has no broadcast concept.

  /**
   * No-op — serial has no dynamic endpoint concept.
   * Called by server.js when entering DISCOVERING state (UDP-specific
   * behavior); safe to ignore for serial connections.
   */
  clearEndpoint() {
    // Intentional no-op
  }

  /**
   * Whether the serial port is open.
   */
  get isConnected() {
    return this._port?.isOpen === true;
  }

  /**
   * Gracefully close the serial port.
   */
  async close() {
    this._closed = true;
    return new Promise((resolve) => {
      if (this._port && this._port.isOpen) {
        this._port.close((err) => {
          if (err) {
            console.warn(`[SERIAL] Close error: ${err.message}`);
          }
          console.log('[SERIAL] Port closed.');
          this.emit('close');
          resolve();
        });
      } else {
        this.emit('close');
        resolve();
      }
    });
  }
}

module.exports = SerialTransport;
