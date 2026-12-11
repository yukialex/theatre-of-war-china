// Words shared by every era: the screens and the rules engine. Each era adds its own in src/scenarios/<id>/locales.
import { addAll } from '../i18n/i18n';
import en from './en.json';
import zhHant from './zh-Hant.json';

/** the shared words; an era may replace some with its own, so they are restored when the era changes */
export const SHARED = { en, 'zh-Hant': zhHant };
addAll(SHARED);
