// Run Playmate on your own computer: demo sign-in on (no wallet needed), data saved in ./data.
// Works the same on Windows, Mac and Linux:  npm run dev   (or double-click start.bat / start.command)
const [major, minor] = process.versions.node.split('.').map(Number);
if (major < 22 || (major === 22 && minor < 13)) {
  console.error(`\nPlaymate needs Node.js 22.13 or newer. You have ${process.version}.\nInstall the LTS version from https://nodejs.org and try again.\n`);
  process.exit(1);
}
process.env.DEMO_LOGIN ??= 'true';
process.env.PORT ??= '3000';
const config = require('../server/config');
const { server } = require('../server/index.js');
server.listen(config.port, () => {
  console.log(`\n  Playmate is running: http://localhost:${config.port}  (demo sign-in on, no wallet needed)\n`);
});
server.on('error', (e) => {
  console.error(e.code === 'EADDRINUSE' ? `\nPort ${config.port} is busy: Playmate may already be running. Open http://localhost:${config.port}\n` : e);
  process.exit(1);
});
