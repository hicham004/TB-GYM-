import type {
  BodyDataConsent,
  BodyDataDocument,
} from '../app/features/progress/body-data-consent-api';

/**
 * The body-data yes in tests (the trainee fix plan's CX43b). Its sentence is marked as a test's: TB Gym writes none of
 * the document's words, which are the owner's, published with the lawyer.
 */
export const TEST_BODY_DATA_STATEMENT =
  'TEST WORDING, not a published text: I agree that TB Gym keeps my weigh-ins, measurements and photos.';

export function bodyDataDocument(overrides: Partial<BodyDataDocument> = {}): BodyDataDocument {
  return {
    id: 'body-data-v1',
    version: '1',
    statement: TEST_BODY_DATA_STATEMENT,
    link: '/legal/body-data-v1',
    inTheHouse: false,
    ...overrides,
  };
}

/** The read while the yes is due, with this version. */
export const bodyDataDue = (document = bodyDataDocument()): BodyDataConsent => ({
  due: true,
  document,
});

/** The read once nothing is asked: outside TB Gym's space, nothing published, or the yes given. */
export const BODY_DATA_NOT_DUE: BodyDataConsent = { due: false, document: null };

/** The server's view of a due read, as `GET /api/progress/me/body-data-consent` answers it. */
export function bodyDataView(document: BodyDataDocument | null = bodyDataDocument()) {
  return document === null
    ? { due: false, document: null }
    : {
        due: true,
        document: {
          documentVersionId: document.id,
          version: document.version,
          acceptanceStatement: document.statement,
          contentUri: document.link,
          inTheHouse: document.inTheHouse,
        },
      };
}

/** The yes's dialog, once it is open (the kit's dialog pane, over the sheet). */
export const bodyDataDialog = () =>
  document.querySelector<HTMLElement>('.tb-modal-pane--dialog [role="dialog"]');

/** Removes what the kit's modals left in the page, between tests. */
export function removeOverlays(): void {
  document.body.querySelectorAll('.cdk-overlay-container').forEach((node) => node.remove());
}
