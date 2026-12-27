#!/usr/bin/env node

/**
 * Verify Server Start & Connectivity
 * Checks environment, port availability, and server health endpoints.
 */

console.log('🔍 Verifying WebZoneBW Server Status & Connectivity');
console.log('====================================================');

const http = require('http');
const net = require('net');

const MAIN_PORT = Number(process.env.PORT) || 3000;
const MCP_PORT = Number(process.env.MCP_PORT) || 6011;
const MAIN_HOST = process.env.HOST || 'localhost';
const MCP_HOST = process.env.MCP_HOST || '127.0.0.1';

let allChecksPassed = true;

// 1. Environment variables
console.log('\n📋 Environment Variables:');
console.log(`   NODE_ENV: ${process.env.NODE_ENV || 'not set (default: development)'}`);
console.log(`   MAIN PORT: ${MAIN_PORT}`);
console.log(`   MAIN HOST: ${MAIN_HOST}`);
console.log(`   MCP PORT: ${MCP_PORT}`);
console.log(`   MCP HOST: ${MCP_HOST}`);

// 2. Port availability check
function checkPort(port, host) {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.on('error', () => resolve(false));
    server.listen(port, host, () => {
      server.close(() => resolve(true));
    });
    setTimeout(() => { try { server.close(); } catch (_) {} resolve(true); }, 2000).unref();
  });
}

async function runChecks() {
  console.log('\n🔍 Checking port availability...');

  const mainPortAvailable = await checkPort(MAIN_PORT, MAIN_HOST === '0.0.0.0' ? 'localhost' : MAIN_HOST);
  console.log(mainPortAvailable ? `✅ Port ${MAIN_PORT} is available` : `❌ Port ${MAIN_PORT} is in use`);
  if (!mainPortAvailable) allChecksPassed = false;

  const mcpPortAvailable = await checkPort(MCP_PORT, MCP_HOST);
  console.log(mcpPortAvailable ? `✅ MCP Port ${MCP_PORT} is available` : `❌ MCP Port ${MCP_PORT} is in use`);
  if (!mcpPortAvailable) allChecksPassed = false;

  // 3. Connectivity test (only if servers are running)
  console.log('\n🌐 Testing connectivity to health endpoints...');

  async function testHealth(label, hostname, port, path) {
    return new Promise((resolve) => {
      const req = http.get({
        hostname,
        port,
        path,
        timeout: 5000,
        headers: { 'Connection': 'close' }
      }, (res) => {
        let data = '';
        res.on('data', (chunk) => data += chunk);
        res.on('end', () => {
          if (res.statusCode === 200) {
            console.log(`✅ ${label} (${hostname}:${port}${path}) - HTTP ${res.statusCode} - healthy`);
            resolve(true);
          } else {
            console.log(`⚠️  ${label} (${hostname}:${port}${path}) - HTTP ${res.statusCode}`);
            resolve(false);
          }
        });
      });
      req.on('error', (err) => {
        console.log(`❌ ${label} (${hostname}:${port}${path}) - connection failed: ${err.code}`);
        resolve(false);
      });
      req.on('timeout', () => {
        req.destroy();
        console.log(`❌ ${label} (${hostname}:${port}${path}) - request timed out`);
        resolve(false);
      });
    });
  }

  const mainHealthy = await testHealth('Main Server', MAIN_HOST === '0.0.0.0' ? 'localhost' : MAIN_HOST, MAIN_PORT, '/api/health');
  const mcpHealthy = await testHealth('MCP Server', MCP_HOST, MCP_PORT, '/mcp/health');

  if (!mainHealthy) allChecksPassed = false;
  if (!mcpHealthy) allChecksPassed = false;

  // 4. Next steps
  console.log('\n💡 Next steps:');
  if (!mainHealthy) {
    console.log('1. Start main server: npm run start');
    console.log('   Or enhanced starter: npm run start:enhanced');
  }
  if (!mcpHealthy) {
    console.log('2. Start MCP server: npm run start:mcp');
  }
  if (allChecksPassed) {
    console.log('✅ All connectivity checks passed. Servers are healthy.');
  } else {
    console.log('⚠️  Some checks failed. Start the servers and re-run: npm run test:working');
  }
}

runChecks().catch((err) => {
  console.error('❌ Verify script error:', err.message);
  process.exit(1);
});
