// In stdio mode stdout carries only JSON-RPC frames. Any stray console.log from this
// project or a dependency (pdfjs warnings, for example) would corrupt the stream and
// make clients drop the connection, so route console output to stderr instead.
// Import this module first so it runs before any other module is evaluated.
for (const level of ['log', 'info', 'debug', 'warn']) console[level] = (...args) => console.error(...args);
