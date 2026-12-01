export function withPlaybackParams(url: string, positionMs?: number, speed?: number): string {
  const target = new URL(url);

  if (positionMs !== undefined && positionMs > 0) {
    target.searchParams.set('seek', String(Math.floor(positionMs / 1000)));
  }

  if (speed !== undefined && speed !== 1) {
    target.searchParams.set('speed', String(speed));
  }

  return target.toString();
}
