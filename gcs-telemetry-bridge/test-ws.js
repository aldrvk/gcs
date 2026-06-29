const WebSocket = require('ws');

const ws = new WebSocket('ws://localhost:8080');

ws.on('open', () => {
    console.log('[TEST] Connected to Telemetry Bridge');
    
    // Step 1: ARM
    console.log('[TEST] Sending ARM command...');
    ws.send(JSON.stringify({ action: 'ARM' }));

    // Step 2: TAKEOFF after 5s
    setTimeout(() => {
        console.log('[TEST] Sending TAKEOFF command to 15m...');
        ws.send(JSON.stringify({ action: 'TAKEOFF', altitude: 15 }));
    }, 5000);

    // Step 3: UPLOAD_MISSION after 15s (gives takeoff time to start)
    setTimeout(() => {
        console.log('[TEST] Uploading Mission (2 waypoints)...');
        ws.send(JSON.stringify({
            action: 'UPLOAD_MISSION',
            waypoints: [
                { lat: 3.593, lng: 98.675, alt: 20 },
                { lat: 3.594, lng: 98.676, alt: 20 }
            ]
        }));
    }, 15000);

    // Step 4: SET_MODE LOITER after 20s
    setTimeout(() => {
        console.log('[TEST] Sending SET_MODE LOITER...');
        ws.send(JSON.stringify({ action: 'SET_MODE', mode: 'LOITER' }));
    }, 20000);

    // Step 5: SET_MODE RTL after 25s
    setTimeout(() => {
        console.log('[TEST] Sending SET_MODE RTL...');
        ws.send(JSON.stringify({ action: 'SET_MODE', mode: 'RTL' }));
    }, 25000);

    // End after 30s
    setTimeout(() => {
        console.log('[TEST] Finished!');
        process.exit(0);
    }, 30000);
});

ws.on('message', (data) => {
    const msg = JSON.parse(data);
    if (msg.type === 'SYS_LOG') {
        console.log(`[BRIDGE LOG] ${msg.text}`);
    } else if (msg.type === 'MISSION_ACK') {
        console.log(`[MISSION STATUS] Success: ${msg.success}, Text: ${msg.text}`);
    } else if (msg.timestamp) {
        // Telemetry stream (reduce noise, just log state changes occasionally)
        // console.log(`[TELEMETRY] Mode: ${msg.state.mode}, Armed: ${msg.state.is_armed}, Alt: ${msg.nav.alt}m`);
    }
});

ws.on('error', (err) => console.error('[TEST ERROR]', err));
