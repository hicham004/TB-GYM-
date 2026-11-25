import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';

type AxeViolation = Awaited<ReturnType<AxeBuilder['analyze']>>['violations'][number];
type AxeNode = AxeViolation['nodes'][number];

/**
 * The violations a person meets. The client's tab bar sticks to the bottom, as the coach's phone dock does below
 * 1024 px (UI plan R9.3a), so at the first scroll it can cover the edge of whatever sits there, and axe calls that
 * target too small. Such a target is checked again where a person reaches it, scrolled into the middle of the window,
 * clear of the dock. A target still too small or too crowded there, or covered by anything else, still fails.
 */
export async function personFacing(
  page: Page,
  violations: readonly AxeViolation[],
): Promise<AxeViolation[]> {
  const kept: AxeViolation[] = [];
  for (const violation of violations) {
    if (violation.id !== 'target-size') {
      kept.push(violation);
      continue;
    }
    const nodes = await stillTooSmall(page, violation.nodes);
    if (nodes.length > 0) kept.push({ ...violation, nodes });
  }
  return kept;
}

async function stillTooSmall(page: Page, nodes: readonly AxeNode[]): Promise<AxeNode[]> {
  const kept: AxeNode[] = [];
  for (const node of nodes) {
    const selector = node.target.join(' ');
    // What covers it is the size check's to say; the offset check names whatever sits nearest, a next row too. A
    // target small in itself (a link in a line of text) is covered by nothing and fails on its nearest neighbour,
    // which below a page's foot is the pinned dock (more often since R9.3b, as a phone has no top bar): checked
    // again where a person reaches it all the same, and kept if any other neighbour is too close there.
    const related = (id: string) =>
      node.any
        .filter((check) => check.id === id)
        .flatMap((check) => check.relatedNodes ?? [])
        .map((each) => each.target.join(' '));
    const covering = related('target-size');
    const neighbours = covering.length > 0 ? covering : related('target-offset');
    const onlyTheTabBar =
      neighbours.length > 0 &&
      (await page.evaluate(
        (selectors) =>
          selectors.every(
            (each) => !!document.querySelector(each)?.closest('app-client-tabs, app-coach-dock'),
          ),
        neighbours,
      ));
    if (!onlyTheTabBar) {
      kept.push(node);
      continue;
    }
    // In the middle of the window, as a person reading the page holds it: the least scroll ('nearest') leaves it
    // flush with the dock's top, where a target small in itself still has the plate as its nearest neighbour.
    await page
      .locator(selector)
      .first()
      .evaluate((element) => element.scrollIntoView({ block: 'center' }));
    const again = await new AxeBuilder({ page })
      .include(selector)
      .withRules(['target-size'])
      .analyze();
    await page.evaluate(() => window.scrollTo(0, 0));
    if (again.violations.length > 0) kept.push(node);
  }
  return kept;
}
