const http = require('http');
const WebSocket = require('ws');

async function getJwtToken() {
    return new Promise((resolve, reject) => {
        const req = http.request({
            hostname: 'localhost',
            port: 8080,
            path: '/api/login',
            method: 'POST',
            headers: { 'Content-Type': 'application/json' }
        }, (res) => {
            let body = '';
            res.on('data', chunk => body += chunk);
            res.on('end', () => {
                const parsed = JSON.parse(body);
                resolve(parsed.token);
            });
        });
        req.on('error', reject);
        req.write(JSON.stringify({ pin: process.env.LOGIN_PIN }));
        req.end();
    });
}

async function run() {
    const token = await getJwtToken();
    console.log('[TEST] JWT token obtained');
    const ws = new WebSocket(`ws://localhost:8080?token=${encodeURIComponent(token)}`);

    ws.on('open', () => {
        console.log('[TEST] WS connected to bridge');

        setTimeout(() => {
            console.log('[TEST] Sending SET_MODE FBWA...');
            ws.send(JSON.stringify({ action: 'SET_MODE', mode: 'FBWA' }));
        }, 1000);

        setTimeout(() => {
            console.log('[TEST] Sending SET_MODE MANUAL...');
            ws.send(JSON.stringify({ action: 'SET_MODE', mode: 'MANUAL' }));
        }, 3000);

        setTimeout(() => {
            console.log('[TEST] Sending ARM command...');
            ws.send(JSON.stringify({ action: 'ARM' }));
        }, 5000);

        setTimeout(() => {
            console.log('[TEST] Finished trigger commands');
            ws.close();
            process.exit(0);
        }, 7000);
    });

    ws.on('message', (raw) => {
        const data = JSON.parse(raw);
        if (data.type === 'SYS_LOG') {
            console.log(`[WS SYS_LOG] ${data.text}`);
        } else if (data.telemetrySource) {
            console.log(`[WS TELEMETRY] Source: ${data.telemetrySource} | Mode: ${data.state.mode} | Armed: ${data.state.is_armed}`);
        } else {
            console.log('[WS MSG]', data);
        }
    });

    ws.on('error', err => console.error('[WS ERROR]', err));
}

run();
