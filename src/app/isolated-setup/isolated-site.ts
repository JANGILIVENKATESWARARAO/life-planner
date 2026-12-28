export const ISOLATED_ORIGIN = 'https://jangili-life-planner-isolated-test.netlify.app';

export function isolatedEntry(location: Pick<Location, 'origin' | 'pathname'>): 'setup' | 'sample' | 'legacy' {
  if (location.origin !== ISOLATED_ORIGIN) return 'legacy';
  const path = location.pathname.replace(/\/+$/, '');
  if (!path || path === '/setup') return 'setup';
  // Even a direct request to an old page on the test site must not run legacy sign-in.
  return 'sample';
}
