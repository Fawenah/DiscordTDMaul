export function validatePublicOrigin(value: string): string {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error('PUBLIC_ORIGIN must be an absolute HTTP or HTTPS origin.');
  }
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash
  )
    throw new Error(
      'PUBLIC_ORIGIN must contain only an HTTP or HTTPS scheme, host and optional port.',
    );
  return url.origin;
}

export function readServerEnvironment(env: NodeJS.ProcessEnv = process.env) {
  const rawPort = env.PORT ?? '2567';
  const port = Number(rawPort);
  if (!/^\d+$/.test(rawPort) || !Number.isInteger(port) || port < 1 || port > 65535)
    throw new Error('PORT must be an integer from 1 to 65535.');
  const host = env.HOST ?? '0.0.0.0';
  if (!host || /[\s/?#]/.test(host) || host.includes('://'))
    throw new Error('HOST must be a hostname or IP address, without a scheme or path.');
  const nodeEnv = env.NODE_ENV ?? 'development';
  if (!['development', 'test', 'production'].includes(nodeEnv))
    throw new Error('NODE_ENV must be development, test or production.');
  const publicOrigin =
    env.PUBLIC_ORIGIN === undefined ? undefined : validatePublicOrigin(env.PUBLIC_ORIGIN);
  return { port, host, nodeEnv, publicOrigin };
}
