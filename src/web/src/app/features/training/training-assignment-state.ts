import { newIdempotencyKey } from '../../core/security/idempotency-key';

export class IntentIdempotencyKey {
  private fingerprint: string | null = null;
  private key: string | null = null;

  constructor(private readonly keyFactory: () => string = newIdempotencyKey) {}

  forPayload(payload: unknown): string {
    const fingerprint = JSON.stringify(payload);
    if (this.fingerprint !== fingerprint || !this.key) {
      this.fingerprint = fingerprint;
      this.key = this.keyFactory();
    }
    return this.key;
  }

  complete(): void {
    this.fingerprint = null;
    this.key = null;
  }
}
