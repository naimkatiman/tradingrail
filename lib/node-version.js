// Imported first by the command line and the MCP server, so an old Node stops with a plain
// sentence before any other module runs. Not loaded by the browser app.
const [major, minor] = String(globalThis.process?.versions?.node ?? '').split('.').map(Number)
if (globalThis.process?.versions?.node && (major < 22 || (major === 22 && minor < 13))) {
  console.error(`TradingRail needs Node.js 22.13 or newer. This is Node.js ${process.versions.node}. Install a current version from https://nodejs.org and run the command again.`)
  process.exit(1)
}
