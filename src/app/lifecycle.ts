import type pino from 'pino';

export type AppState = 'booting' | 'initializing' | 'ready' | 'shutting_down' | 'stopped';

type ShutdownHook = () => void | Promise<void>;

export class LifecycleManager {
  private state: AppState = 'booting';
  private shutdownHooks: ShutdownHook[] = [];
  private log: pino.Logger;

  constructor(logger: pino.Logger) {
    this.log = logger.child({ module: 'lifecycle' });
  }

  getState(): AppState {
    return this.state;
  }

  transition(to: AppState): void {
    this.log.info({ from: this.state, to }, 'State transition');
    this.state = to;
  }

  onShutdown(hook: ShutdownHook): void {
    this.shutdownHooks.push(hook);
  }

  async shutdown(): Promise<void> {
    if (this.state === 'shutting_down' || this.state === 'stopped') return;
    this.transition('shutting_down');
    this.log.info('Running shutdown hooks...');

    for (const hook of this.shutdownHooks) {
      try {
        await hook();
      } catch (err) {
        this.log.error({ err }, 'Shutdown hook failed');
      }
    }

    this.transition('stopped');
    this.log.info('Shutdown complete');
  }

  registerProcessHandlers(): void {
    const handle = () => {
      void this.shutdown().then(() => process.exit(0));
    };
    process.on('SIGINT', handle);
    process.on('SIGTERM', handle);
  }
}
