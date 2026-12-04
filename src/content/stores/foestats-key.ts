import { FOESTATS_API_KEY } from '../../shared/foestats';
import type { WorldId } from '../../shared/ids';
import type { FoestatsKeyCheck } from '../../shared/model';
import type { KeyValue } from '../core/kv';
import { logError } from '../core/log';

/** the state of the check shown next to the field: running, or what it came to */
export type FoestatsKeyStatus = 'checking' | FoestatsKeyCheck;

/**
 * The foestats API key the user entered (Nutzer, 2026-12-03): one key for all worlds and players in chrome.storage.local
 * (`global`, without a profile), so no backup of a profile carries it. A new key is checked once by the service worker,
 * which also reads it for its requests; the content script never sends it. An empty field is no key.
 */
export class FoestatsKey {
  private key: string | undefined;
  private state: FoestatsKeyStatus | undefined;
  /** counts the saves, so the check of an older key does not overwrite the one of a newer key */
  private saves = 0;
  private listeners = new Set<() => void>();

  constructor(
    private world: WorldId,
    private global: KeyValue,
    private check: (world: WorldId) => Promise<FoestatsKeyCheck>,
  ) {}

  async load(): Promise<void> {
    const stored = await this.global.get<unknown>(FOESTATS_API_KEY);
    this.key = typeof stored === 'string' ? stored : '';
  }

  /** the stored key, empty for none; undefined until loaded */
  get value(): string | undefined {
    return this.key;
  }

  /** the check of the key entered last in this tab; undefined before any or for an empty field */
  get status(): FoestatsKeyStatus | undefined {
    return this.state;
  }

  /** stores the entered key; a new non-empty key is checked once, the result comes later through `onChange` */
  async save(text: string): Promise<void> {
    const key = text.trim();
    if (key === this.key) return;
    const save = ++this.saves;
    this.key = key;
    await this.global.set(FOESTATS_API_KEY, key);
    if (!key) {
      this.set(undefined);
      return;
    }
    this.set('checking');
    this.check(this.world)
      .catch((error): FoestatsKeyCheck => {
        logError('checking the foestats key failed', error);
        return 'unreachable';
      })
      .then((result) => {
        if (save === this.saves) this.set(result);
      });
  }

  onChange(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private set(state: FoestatsKeyStatus | undefined) {
    this.state = state;
    for (const listener of this.listeners) listener();
  }
}
