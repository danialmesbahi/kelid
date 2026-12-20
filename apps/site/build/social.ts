// Only published profiles belong in the footer and Organization.sameAs.
const instagramHandle = 'boomelk.ir';
export const socialProfiles = [
  {
    label: `اینستاگرام @${instagramHandle}`,
    url: `https://www.instagram.com/${instagramHandle}/`,
    icon: `<rect x="2.5" y="2.5" width="19" height="19" rx="5.5"/>
      <circle class="ig-lens" cx="12" cy="12" r="4.5"/>
      <circle cx="17.7" cy="6.3" r="1.2" fill="currentColor" stroke="none"/>`,
  },
] as const;

export function socialLinks() {
  return `<nav class="ftr-socials" aria-label="شبکه‌های اجتماعی بوملک">
    ${socialProfiles.map(({ url, label, icon }) => `<a href="${url}" target="_blank" rel="noopener noreferrer" aria-label="بوملک در ${label} (در برگه جدید)">
      <svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${icon}</svg>
    </a>`).join('\n')}
  </nav>`;
}
