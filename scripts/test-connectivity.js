#!/usr/bin/env node

/**
 * WebZoneBW Connectivity Test
 * Tests HTTP connectivity to both the main server and MCP server health endpoints.
 * Usage: node scripts/test-connectivity.js
 *        npm run test:working
 */

console.log('🌐 WebZoneBW Connectivity Test');
console.log('==============================');

const http = require('http');

const MAIN_PORT = Number(process.env.PORT) || 3000;
const MCP_PORT = Number(process.env.MCP_PORT) || 6011;
const MAIN_HOST = process.env.HOST === '0.0.0.0' ? 'localhost' : (process.env.HOST || 'localhost');
const MCP_HOST = process.env.MCP_HOST || '127.0.0.1';

let testsPassed = 0;
let testsFailed = 0;

function testEndpoint(label, hostname, port, path) {
  return new Promise((resolve) => {
    const start = Date.now();
    const req = http.get({
      hostname,
      port,
      path,
      timeout: 5000,
      headers: { 'Connection': 'close' }
    }, (res) => {
      const duration = Date.now() - start;
      let data = '';
      res.on('data', (chunk) => data += chunk);
      res.on('end', () => {
        if (res.statusCode === 200) {
          try {
            const body = JSON.parse(data);
            console.log(`✅ ${label}: HTTP ${res.statusCode} (${duration}ms) - ${JSON.stringify(body).substring(0, 120)}`);
          } catch (_) {
            console.log(`✅ ${label}: HTTP ${res.statusCode} (${duration}ms)`);
          }
          testsPassed++;
          resolve(true);
        } else {
          console.log(`⚠️  ${label}: HTTP ${res.statusCode} (${duration}ms)`);
          testsFailed++;
          resolve(false);
        }
      });
    });
    req.on('error', (err) => {
      const duration = Date.now() - start;
      console.log(`❌ ${label}: connection failed (${duration}ms) - ${err.code}`);
      testsFailed++;
      resolve(false);
    });
    req.on('timeout', () => {
      req.destroy();
      console.log(`❌ ${label}: request timed out (5000ms)`);
      testsFailed++;
      resolve(false);
    });
  });
}

async function run() {
  console.log(`\n📋 Targets:`);
  console.log(`   Main Server:  http://${MAIN_HOST}:${MAIN_PORT}/api/health`);
  console.log(`   MCP Server:   http://${MCP_HOST}:${MCP_PORT}/mcp/health\n`);

  await testEndpoint('Main Server /api/health', MAIN_HOST, MAIN_PORT, '/api/health');
  await testEndpoint('MCP Server /mcp/health', MCP_HOST, MCP_PORT, '/mcp/health');

  console.log(`\n📊 Results: ${testsPassed} passed, ${testsFailed} failed`);
  if (testsFailed === 0) {
    console.log('✅ All connectivity tests passed.');
    process.exit(0);
  } else {
    console.log('❌ Some connectivity tests failed. Ensure both servers are running:');
    console.log('   npm run start        (main server on port 3000)');
    console.log('   npm run start:mcp    (MCP server on port 6011)');
    process.exit(1);
  }
}

run().catch((err) => {
  console.error('❌ Test script error:', err.message);
  process.exit(1);
});
