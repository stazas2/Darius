import { describe, it, expect, vi } from 'vitest';
import pino from 'pino';
import { LifecycleManager } from '../app/lifecycle.js';

function createTestLogger() {
  return pino({ level: 'silent' });
}

describe('LifecycleManager', () => {
  it('starts in booting state', () => {
    const lm = new LifecycleManager(createTestLogger());
    expect(lm.getState()).toBe('booting');
  });

  it('transitions between states', () => {
    const lm = new LifecycleManager(createTestLogger());
    lm.transition('initializing');
    expect(lm.getState()).toBe('initializing');
    lm.transition('ready');
    expect(lm.getState()).toBe('ready');
  });

  it('runs shutdown hooks', async () => {
    const lm = new LifecycleManager(createTestLogger());
    lm.transition('ready');

    const hook = vi.fn();
    lm.onShutdown(hook);

    await lm.shutdown();
    expect(hook).toHaveBeenCalledOnce();
    expect(lm.getState()).toBe('stopped');
  });

  it('does not run shutdown twice', async () => {
    const lm = new LifecycleManager(createTestLogger());
    lm.transition('ready');

    const hook = vi.fn();
    lm.onShutdown(hook);

    await lm.shutdown();
    await lm.shutdown();
    expect(hook).toHaveBeenCalledOnce();
  });

  it('continues shutdown even if a hook fails', async () => {
    const lm = new LifecycleManager(createTestLogger());
    lm.transition('ready');

    const failingHook = vi.fn(() => { throw new Error('boom'); });
    const secondHook = vi.fn();
    lm.onShutdown(failingHook);
    lm.onShutdown(secondHook);

    await lm.shutdown();
    expect(failingHook).toHaveBeenCalledOnce();
    expect(secondHook).toHaveBeenCalledOnce();
    expect(lm.getState()).toBe('stopped');
  });
});
