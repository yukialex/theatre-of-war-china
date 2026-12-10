// Words shared by every era: the screens and the rules engine. Each era adds its own in src/scenarios/<id>/locales.
import { addAll } from '../i18n/i18n';
import en from './en.json';
import zhHant from './zh-Hant.json';

addAll({ en, 'zh-Hant': zhHant });
