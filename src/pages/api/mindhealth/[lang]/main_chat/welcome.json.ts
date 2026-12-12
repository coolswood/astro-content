import { getLangStaticPaths } from '@/lib/getLangStaticPaths';
import { createTranslationEndpoint } from '@/lib/createTranslationEndpoint';

export const prerender = true;

export const getStaticPaths = getLangStaticPaths;

const welcomeModules = import.meta.glob<{
  default: any;
}>('@/i18n/*/main_chat/welcome.json', { eager: true });

export const GET = createTranslationEndpoint(
  'welcome.json',
  welcomeModules,
  'main_chat/welcome.json',
);
