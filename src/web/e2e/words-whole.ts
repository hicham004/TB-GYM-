import { expect, type Locator } from '@playwright/test';

/**
 * The words of the elements' text that are drawn on more than one line: a word broken inside itself, as
 * `overflow-wrap: anywhere` breaks one wider than what is left of its line at 200% text (CX47c1). Each word
 * gets a `Range`; a word whose boxes sit on more than one line is broken. Words that wrap whole to the next
 * line are not. The mocked specs import it from `./words-whole`, the live ones from `../words-whole`.
 */
export function brokenWords(locator: Locator): Promise<string[]> {
  return locator.evaluateAll((roots) => {
    const broken: string[] = [];
    for (const root of roots) {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        for (const word of (node.nodeValue ?? '').matchAll(/\S+/g)) {
          const range = document.createRange();
          range.setStart(node, word.index);
          range.setEnd(node, word.index + word[0].length);
          const boxes = [...range.getClientRects()].filter(
            (box) => box.width > 0 && box.height > 0,
          );
          const first = boxes[0];
          if (first && boxes.some((box) => Math.abs(box.top - first.top) > first.height / 2)) {
            broken.push(word[0]);
          }
        }
      }
    }
    return broken;
  });
}

/** Expects every word of what `locator` finds (at least one visible element) drawn whole on one line. */
export async function expectWordsWhole(locator: Locator): Promise<void> {
  await expect(locator.first()).toBeVisible();
  expect(await brokenWords(locator), 'words broken inside themselves').toEqual([]);
}
