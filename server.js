'use strict';

const os = require('node:os');
const { createServer } = require('./server/index.js');

const port = Number(process.env.PORT || process.argv[2] || 3000);
const server = createServer();

function lanAddresses() {
  const addresses = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const net of list || []) {
      if (net.family === 'IPv4' && !net.internal) addresses.push(net.address);
    }
  }
  return addresses;
}

server.listen(port, '0.0.0.0', () => {
  console.log('');
  console.log('  中国象棋 · 联网对弈服务已启动');
  console.log(`  本机访问:   http://localhost:${port}`);
  for (const address of lanAddresses()) {
    console.log(`  局域网访问: http://${address}:${port}`);
  }
  console.log('');
  console.log('  创建房间后，把邀请链接发给朋友即可对战。按 Ctrl+C 停止服务。');
  console.log('');
});

function shutdown() {
  console.log('\n正在关闭服务…');
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 1500).unref();
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
