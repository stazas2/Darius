import SysTrayPkg from 'systray2';
const SysTray = (SysTrayPkg as unknown as { default: typeof SysTrayPkg }).default ?? SysTrayPkg;
import { createChildLogger } from '../../infrastructure/logging/index.js';
import type { AppContext } from '../../app/bootstrap.js';

// Minimal 16x16 ICO file encoded as base64 (blue square)
const ICON_BASE64 =
  'AAABAAEAEBAAAAEAIABoBAAAFgAAACgAAAAQAAAAIAAAAAEAIAAAAAAAAAQAABMLAAATCwAAAAAAAAAAAAD///8A////AP///wD///8A////AP///wD///8A////AP///wD///8A////AP///wD///8A////AP///wD///8A////AP///wD///8A////AIiIyP+IiMj/iIjI/4iIyP+IiMj/iIjI/4iIyP+IiMj/iIjI/4iIyP////8A////AP///wD///8A////AIiIyP+IiMj/iIjI/4iIyP+IiMj/iIjI/4iIyP+IiMj/iIjI/4iIyP////8A////AP///wD///8A////AIiIyP+IiMj/iIjI/4iIyP+IiMj/iIjI/4iIyP+IiMj/iIjI/4iIyP////8A////AP///wD///8A////AIiIyP+IiMj/iIjI/4iIyP+IiMj/iIjI/4iIyP+IiMj/iIjI/4iIyP////8A////AP///wD///8A////AIiIyP+IiMj/iIjI/4iIyP+IiMj/iIjI/4iIyP+IiMj/iIjI/4iIyP////8A////AP///wD///8A////AIiIyP+IiMj/iIjI/4iIyP+IiMj/iIjI/4iIyP+IiMj/iIjI/4iIyP////8A////AP///wD///8A////AIiIyP+IiMj/iIjI/4iIyP+IiMj/iIjI/4iIyP+IiMj/iIjI/4iIyP////8A////AP///wD///8A////AIiIyP+IiMj/iIjI/4iIyP+IiMj/iIjI/4iIyP+IiMj/iIjI/4iIyP////8A////AP///wD///8A////AIiIyP+IiMj/iIjI/4iIyP+IiMj/iIjI/4iIyP+IiMj/iIjI/4iIyP////8A////AP///wD///8A////AIiIyP+IiMj/iIjI/4iIyP+IiMj/iIjI/4iIyP+IiMj/iIjI/4iIyP////8A////AP///wD///8A////AP///wD///8A////AP///wD///8A////AP///wD///8A////AP///wD///8A////AP///wD///8A////AP///wD///8A////AP///wD///8A////AP///wD///8A////AP///wD///8A////AP///wD///8A////AP///wD///8A////AP///wD///8A////AP///wD///8A////AP///wD///8A////AP///wD///8A////AP///wD///8A////AP///wD///8A////AP///wD///8A////AP///wD///8A////AA==';

export async function createTray(ctx: AppContext, port: number): Promise<SysTray> {
  const log = createChildLogger('tray');

  const systray = new SysTray({
    menu: {
      icon: ICON_BASE64,
      title: 'Darius',
      tooltip: 'Darius Assistant',
      items: [
        { title: 'Открыть UI', tooltip: 'Open web dashboard', checked: false, enabled: true },
        { title: 'Обновить брифинг', tooltip: 'Refresh briefing', checked: false, enabled: true },
        { title: '---', tooltip: '', checked: false, enabled: true },
        { title: 'Выход', tooltip: 'Quit Darius', checked: false, enabled: true },
      ],
    },
    debug: false,
    copyDir: false,
  });

  systray.onClick((action) => {
    switch (action.seq_id) {
      case 0: {
        const url = `http://127.0.0.1:${port}`;
        log.info({ url }, 'Opening UI');
        import('child_process').then(({ exec }) => exec(`start ${url}`));
        break;
      }
      case 1:
        log.info('Refresh briefing requested from tray');
        break;
      case 3:
        log.info('Quit requested from tray');
        void ctx.lifecycle.shutdown().then(() => process.exit(0));
        break;
    }
  });

  ctx.lifecycle.onShutdown(() => {
    systray.kill(false);
    log.info('Tray killed');
  });

  log.info('System tray created');
  return systray;
}
