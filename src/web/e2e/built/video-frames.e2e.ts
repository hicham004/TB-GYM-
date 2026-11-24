import { expect, mockSignedOut, test } from '../support';

/**
 * The frames a page may hold under the real headers (UI plan R8.1, MED-016): the built app, served
 * with `nginx.conf`'s headers by `scripts/serve-built.mjs`. A demo plays in YouTube's or Vimeo's player
 * after a press; the policy lets in those two players and no other frame, and the page itself keeps
 * `Referrer-Policy: no-referrer`, so only the player's frame, by its own rule, sends the page's origin
 * (and never its address). The dev server sends no policy, so this project is where it is read.
 * Each host is answered by a page of our own: nothing reaches YouTube or Vimeo.
 */

const PLAYERS = [
  'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=1&playsinline=1&rel=0',
  'https://player.vimeo.com/video/76979871?autoplay=1&dnt=1',
];

/** YouTube's own player (which sets cookies) and any other site: refused before they are asked. */
const REFUSED = ['https://www.youtube.com/embed/dQw4w9WgXcQ', 'https://elsewhere.example/frame'];

test.describe('frames under the real headers', () => {
  test.use({ allowedConsoleErrors: { patterns: [/Refused to frame/, /frame-src/] } });

  test('lets in the two players alone, each sending the origin only, and keeps no-referrer for the page', async ({
    page,
  }) => {
    const asked: { url: string; referer: string | null }[] = [];
    await page.route(
      /^https:\/\/(www\.youtube-nocookie\.com|player\.vimeo\.com|www\.youtube\.com|elsewhere\.example)\//,
      async (route) => {
        const headers = await route.request().allHeaders();
        asked.push({ url: route.request().url(), referer: headers['referer'] ?? null });
        await route.fulfill({
          status: 200,
          contentType: 'text/html',
          body: '<!doctype html><html lang="en"><title>Player</title><p>A stand-in player</p></html>',
        });
      },
    );
    await mockSignedOut(page);

    // A secret in the page's own address, as a reset or invitation link carries one.
    const response = await page.goto('/auth/sign-in?r81=secret-in-the-address');
    const headers = response!.headers();
    expect(headers['referrer-policy']).toBe('no-referrer');
    const directives = (headers['content-security-policy'] ?? '')
      .split(';')
      .map((part) => part.trim());
    expect(directives).toContain(
      'frame-src https://www.youtube-nocookie.com https://player.vimeo.com',
    );
    expect(directives).toContain("default-src 'self'");
    expect(directives).toContain("frame-ancestors 'none'");
    await expect(page.locator('meta[name="referrer"]')).toHaveAttribute('content', 'no-referrer');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const origin = new URL(page.url()).origin;

    // Frames as the player draws them (video-player.ts): the page's policy decides which load.
    await page.evaluate(
      (addresses) => {
        const seen: string[] = [];
        (window as unknown as { r81Refused: string[] }).r81Refused = seen;
        document.addEventListener('securitypolicyviolation', (event) => {
          if (event.effectiveDirective === 'frame-src') seen.push(event.blockedURI);
        });
        for (const address of addresses) {
          const frame = document.createElement('iframe');
          frame.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
          frame.setAttribute('allow', 'autoplay; encrypted-media; fullscreen; picture-in-picture');
          frame.title = address;
          frame.src = address;
          document.body.append(frame);
        }
      },
      [...PLAYERS, ...REFUSED],
    );

    // The two players load, each told the page's origin and nothing of its address.
    for (const address of PLAYERS) {
      await expect(
        page.frameLocator(`iframe[title="${address}"]`).getByText('A stand-in player'),
      ).toBeVisible();
    }
    expect([...asked].sort((a, b) => a.url.localeCompare(b.url))).toEqual(
      [...PLAYERS].sort().map((url) => ({ url, referer: `${origin}/` })),
    );

    // The other two are refused by the policy before any request is made.
    const refused = () =>
      page.evaluate(() => [...(window as unknown as { r81Refused: string[] }).r81Refused]);
    await expect.poll(async () => (await refused()).length).toBe(REFUSED.length);
    for (const address of REFUSED) {
      const site = new URL(address).origin;
      expect(await refused(), address).toContainEqual(expect.stringMatching(`^${site}`));
    }
    expect(asked.map((request) => request.url)).not.toContain(REFUSED[0]);
    expect(asked.map((request) => request.url)).not.toContain(REFUSED[1]);
  });
});
