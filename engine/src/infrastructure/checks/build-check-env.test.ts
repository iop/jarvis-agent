import { describe, expect, it } from 'vitest';
import { buildCheckEnv } from './build-check-env.js';

describe('buildCheckEnv', () => {
  it("finds the user's own tools, after every system directory", () => {
    const env = buildCheckEnv({ PATH: '/usr/bin:/bin', HOME: '/home/jarvis', GH_TOKEN: 'x' });

    expect(env['PATH']).toBe('/usr/bin:/bin:/home/jarvis/.local/bin');
    expect(env).not.toHaveProperty('GH_TOKEN');
  });

  it('leaves PATH alone without a home', () => {
    expect(buildCheckEnv({ PATH: '/usr/bin' })['PATH']).toBe('/usr/bin');
  });
});
