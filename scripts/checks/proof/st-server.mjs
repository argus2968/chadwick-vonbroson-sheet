// The styles fixer's dev server: port 5234, no hot reload (a page only changes when the driver
// reloads it, so another agent's edit never reloads a page in the middle of a check). No window.
import { createServer } from 'vite';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const server = await createServer({ root, logLevel: 'error', server: { port: 5234, strictPort: true, open: false, hmr: false } });
await server.listen();
console.log(server.resolvedUrls.local[0]);
