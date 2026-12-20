import { readFileSync } from 'node:fs';
import { DEFAULT_CATALOG, TRIAL_DAYS } from '../../../packages/core/src/plans';
import { renderPage, type SitePage } from './layout';

const shell = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const config = { site: 'https://boomelk.ir', app: 'https://app.boomelk.ir', windows: '', mac: '', api: '' };
export const renderTestPage = (page: SitePage, apk = false) =>
  renderPage(shell, page, config, { ...DEFAULT_CATALOG, trialDays: TRIAL_DAYS }, false, apk);
