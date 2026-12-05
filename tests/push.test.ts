import { describe, expect, it, vi } from 'vitest';
import { activeServiceWorker } from '../src/lib/push';

const registration = (active: boolean) => ({ active: active ? {} : null }) as unknown as ServiceWorkerRegistration;

describe('push notification setup', () => {
  it('waits for an installing service worker to become active before using push', async () => {
    const installing = registration(false);
    const active = registration(true);
    const register = vi.fn();
    const serviceWorker = {
      getRegistration: vi.fn().mockResolvedValue(installing),
      register,
      ready: Promise.resolve(active),
    } as unknown as Pick<ServiceWorkerContainer, 'getRegistration' | 'register' | 'ready'>;

    await expect(activeServiceWorker(serviceWorker, 100)).resolves.toBe(active);
    expect(register).not.toHaveBeenCalled();
  });

  it('registers the worker when missing, then waits for the active registration', async () => {
    const installing = registration(false);
    const active = registration(true);
    const register = vi.fn().mockResolvedValue(installing);
    const serviceWorker = {
      getRegistration: vi.fn().mockResolvedValue(undefined),
      register,
      ready: Promise.resolve(active),
    } as unknown as Pick<ServiceWorkerContainer, 'getRegistration' | 'register' | 'ready'>;

    await expect(activeServiceWorker(serviceWorker, 100)).resolves.toBe(active);
    expect(register).toHaveBeenCalledWith('/sw.js');
  });

  it('fails instead of leaving the button busy forever when activation stalls', async () => {
    const serviceWorker = {
      getRegistration: vi.fn().mockResolvedValue(registration(false)),
      register: vi.fn(),
      ready: new Promise<ServiceWorkerRegistration>(() => {}),
    } as unknown as Pick<ServiceWorkerContainer, 'getRegistration' | 'register' | 'ready'>;

    await expect(activeServiceWorker(serviceWorker, 10)).rejects.toThrow('push_timeout');
  });
});
