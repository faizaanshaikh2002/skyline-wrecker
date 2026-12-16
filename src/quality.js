// Picks "high" (laptop/desktop) or "low" (phones) settings.
// Override with ?q=low or ?q=high in the URL.

export function getQuality() {
  const params = new URLSearchParams(location.search);
  const forced = params.get('q');
  const touch = matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0 && !matchMedia('(pointer: fine)').matches;
  const small = Math.min(innerWidth, innerHeight) < 600;
  const level = forced === 'low' || forced === 'high' ? forced : touch || small ? 'low' : 'high';
  const high = level === 'high';

  return {
    level,
    touch,
    pixelRatio: Math.min(devicePixelRatio || 1, high ? 2 : 1.5),
    msaa: high ? 4 : 0,
    shadows: true,
    shadowMap: high ? 2048 : 1024,
    bloomScale: high ? 1 : 0.5,
    heightScale: high ? 1 : 0.7,
    particles: high ? 1 : 0.5,
    maxDebris: high ? 420 : 160,
    skyline: high ? 70 : 34,
    substeps: high ? 2 : 1,
    demo: params.get('demo') === '1',
    fps: params.get('fps') === '1',
  };
}
