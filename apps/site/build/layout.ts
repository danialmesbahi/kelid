import { sectionPath } from '../src/siteRoutes';

// Read the rendered landing page so download targets, branding and trial length stay in sync.
export function landingLayout(landing: string) {
  const header = landing.match(/<header\b[\s\S]*?(?=<main\b)/)?.[0];
  const footer = landing.match(/<footer\b[\s\S]*?<\/footer>/)?.[0];
  const styles = landing.split('</head>')[0]?.match(/<style>[\s\S]*?<\/style>|<link rel="stylesheet"[^>]*>|<link rel="preload"[^>]*as="font"[^>]*>/g);
  if (!header || !footer || !styles) throw new Error('Missing landing layout');
  return { header, footer, styles: styles.join('\n') };
}

export function landingLinks(html: string) {
  return html.replace(/href="#([\w-]+)"/g, (_, id: string) => `href="${sectionPath(id) ?? '/'}"`);
}

export function guideLayout(landing: string) {
  const { header, footer, styles } = landingLayout(landing);
  const skip = landing.match(/<a class="skip"[^>]*>.*?<\/a>/)?.[0];
  const install = landing.match(/<aside class="iosg"[\s\S]*?<\/aside>/)?.[0];
  const navigation = landing.match(/<script data-navigation>[\s\S]*?<\/script>/)?.[0];
  if (!skip || !install || !navigation) throw new Error('Missing guide navigation');
  return {
    styles,
    header: skip + '\n' + landingLinks(header),
    // Only the scroll ring targets this article. Both brand marks still open the home page.
    footer: landingLinks(footer).replace('class="ftr-up" href="/"', 'class="ftr-up" href="#top"') + '\n' + install + '\n' + navigation,
  };
}
