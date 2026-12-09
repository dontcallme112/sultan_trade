import { AdapterError } from './common.js';

// Самрук-Казына: подтверждённого публичного API нет, источник отключён.
export { createGoszakupApiAdapter } from './goszakup.js';

export function createZakupSkAdapter() {
  return {
    id: 'zakup-sk', kind: 'api',
    label: { ru: 'Самрук-Казына (zakup.sk.kz)', kk: 'Самұрық-Қазына (zakup.sk.kz)' },
    status: () => ({ state: 'needs_connection', message: 'Подтверждённого публичного API с описанием доступа нет. Требуется запрос оператору. Источник отключён.' }),
    async fetch() { throw new AdapterError('Источник не подключён: ' + this.status().message, 'NOT_CONNECTED'); },
  };
}
