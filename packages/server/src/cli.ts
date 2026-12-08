import { defaultServerConfig } from './index';

export function resolveCliConfig(): ReturnType<typeof defaultServerConfig> {
  const envPort = process.env.PORT ? Number(process.env.PORT) : undefined;
  return defaultServerConfig(Number.isFinite(envPort) ? envPort : undefined);
}
