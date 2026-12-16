import { expect, it } from 'vitest';
import { navFor } from './nav';

it('shows each role only the pages it may use', () => {
  const pages = (role: Parameters<typeof navFor>[0]) => navFor(role).map((n) => n.to);
  expect(pages('client_viewer')).toEqual(expect.arrayContaining(['/', '/projects', '/logs', '/safety', '/issues']));
  expect(pages('client_viewer')).not.toContain('/reports');
  expect(pages('client_viewer').some((p) => ['/labour', '/materials', '/costs'].includes(p))).toBe(false);
  expect(pages('storekeeper')).toEqual(expect.arrayContaining(['/materials', '/labour']));
  expect(pages('storekeeper')).not.toContain('/costs');
  expect(pages('qs_accountant')).toContain('/costs');
  expect(pages(null)).toHaveLength(14);
  expect(pages(undefined)).toEqual(['/', '/projects', '/planning', '/weather', '/settings']);
});
