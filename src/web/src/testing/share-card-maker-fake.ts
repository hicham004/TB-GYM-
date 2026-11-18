import { computed, signal } from '@angular/core';
import { vi } from 'vitest';
import type { ClientVoice } from '../app/core/client-self/client-self.store';
import type { ShareCard, ShareIdentity } from '../app/features/share-cards/share-card.models';
import type { ShareCardMaker } from '../app/features/share-cards/share-card-maker';

/**
 * A `ShareCardMaker` that makes no canvas (jsdom has none): every picture is a one-byte PNG named as
 * the card's file, and `make` records which cards were asked for. The cards are a coach's client's
 * unless `voice` says who else reads them.
 */
export function fakeShareCardMaker(options: { fail?: boolean; voice?: ClientVoice } = {}) {
  const logoUrl = signal<string | null>(null);
  return {
    identity: signal<ShareIdentity>({
      firstName: 'Maya',
      spaceName: 'Atlas Performance',
      voice: options.voice ?? 'client',
    }),
    readVoice: vi.fn(),
    logoUrl,
    initials: computed(() => 'AP'),
    make: vi.fn(async (card: ShareCard) => {
      if (options.fail) throw new Error('No canvas here.');
      return {
        file: new File(['x'], card.fileName, { type: 'image/png' }),
        dataUrl: `data:image/png;base64,eA==#${card.id}`,
      };
    }),
  } satisfies Partial<Record<keyof ShareCardMaker, unknown>>;
}
