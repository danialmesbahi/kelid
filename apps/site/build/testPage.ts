import { readFileSync } from 'node:fs';
import { renderPage, type SitePage } from './layout';

const shell = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const config = { site: 'https://boomelk.ir', app: 'https://app.boomelk.ir', windows: '', mac: '' };
export const renderTestPage = (page: SitePage, apk = false) =>
  renderPage(shell, page, config, false, apk);
