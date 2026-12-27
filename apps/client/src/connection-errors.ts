export type ConnectionFailure = 'camp-gone' | 'credential' | 'version' | 'network';

/** SDK errors vary between HTTP matchmaking and WebSocket admission. Never show raw credentials. */
export function connectionFailure(error: unknown): ConnectionFailure {
  const message =
    error && typeof error === 'object' && 'message' in error
      ? String(error.message).toLowerCase()
      : '';
  const code = error && typeof error === 'object' && 'code' in error ? Number(error.code) : 0;
  if (/incompatible|protocol|client version/.test(message)) return 'version';
  if (/resume token|reconnect credential|already connected|already active/.test(message))
    return 'credential';
  if (
    code === 4212 ||
    /room.+(?:not found|does not exist|not exist|expired)|no room|invalid room/.test(message)
  )
    return 'camp-gone';
  return 'network';
}
