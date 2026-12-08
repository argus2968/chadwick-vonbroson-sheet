import { getMcpRuntimeInfo } from './index';

export function describeStdioEntrypoint(): string {
  const info = getMcpRuntimeInfo();
  return `@chadwick/mcp v${info.version} (${info.toolCount} tools, backend=${info.storageBackend})`;
}
