import "./SiteLinks.css";

// Where the web apps live (Capt. Weera, 25 Dec 2026): the new address on the
// company domain first, the Firebase one kept as the second / backup address.
// Shown on the sign-in screens and in Settings -> About of both apps, so
// people know both work and can switch if one is down.
export const SITE_LINKS = {
  admin: [
    { label: "avicore.pro/admin", href: "https://avicore.pro/admin/" },
    { label: "avicore-admin.web.app", href: "https://avicore-admin.web.app/" }
  ],
  crew: [
    { label: "avicore.pro/crew", href: "https://avicore.pro/crew/" },
    { label: "avicore-crew.web.app", href: "https://avicore-crew.web.app/" }
  ]
};

function isHere(href) {
  try {
    const u = new URL(href);
    const here = window.location;
    return u.host === here.host && here.pathname.replace(/\/?$/, "/").startsWith(u.pathname);
  } catch { return false; }
}

// One line of links: "avicore.pro/admin · avicore-admin.web.app", the one
// being used marked "(this site)".
export function SiteLinkList({ app }) {
  return (
    <span className="site-links-list">
      {SITE_LINKS[app].map((l, i) => (
        <span key={l.href}>
          {i > 0 && <span className="site-links-sep"> · </span>}
          <a href={l.href} target="_top" rel="noopener">{l.label}</a>
          {isHere(l.href) && <small className="site-links-here"> (this site)</small>}
        </span>
      ))}
    </span>
  );
}

// Line for the sign-in screens - on the background photo, under the
// headline, not on the sign-in card (Capt. Weera: the card looked too wide).
export const COPYRIGHT_EMAIL = "wjuntaklud@gmail.com";

export default function SiteLinks({ app, onBackground = false }) {
  return (
    <>
      <p className={`site-links${onBackground ? " site-links--bg" : ""}`}>
        <span className="site-links-title">{app === "admin" ? "Admin web" : "Crew web"}:</span>{" "}
        <SiteLinkList app={app} />
      </p>
      {/* Wording as Capt. Weera gave it, 25 Dec 2026 */}
      <p className={`site-links site-links-copy${onBackground ? " site-links--bg" : ""}`}>
        Copyright 2026 @ Capt.Weera Juntaklud · Email: <a href={`mailto:${COPYRIGHT_EMAIL}`}>{COPYRIGHT_EMAIL}</a>
      </p>
    </>
  );
}
