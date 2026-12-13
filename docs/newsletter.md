# MailPoet newsletter signup

The Astro route `/alta-al-butlleti-de-noticies/` can embed TRANA's existing public MailPoet newsletter form. News lists link to this route. Membership signup and subscriber management remain separate; this integration does not change either service.

## Activation

Use Node **24.16.0** and the existing locked dependencies. Leave `TRANA_NEWSLETTER_FORM_URL` empty to disable signup. To enable it at build time, set exactly:

```dotenv
TRANA_NEWSLETTER_FORM_URL=https://www.tranandorra.org/?mailpoet_form_iframe=2
```

This is the only accepted destination. Other hosts, schemes, ports, form IDs, paths, query parameters, fragments, membership forms and subscriber management URLs are rejected. Invalid configuration fails the build instead of rendering an arbitrary destination. It is a server/build variable, not a client-provided redirect or `PUBLIC_` setting.

Set it in the build environment or an uncommitted Astro `.env` file. The server reads both process environment and Astro's private `import.meta.env` values; only these two relevant settings (the form URL and `SITE_URL`) are accessed. See [Astro environment variables](https://docs.astro.build/en/guides/environment-variables/).

Before moving Astro to either `tranandorra.org` or `www.tranandorra.org`, disable this setting. With either production alias in `SITE_URL`, activation fails closed to prevent an iframe loading the future Astro home, including an alias redirect loop. A future migration needs a separately reviewed WordPress form origin; do not broaden the allowlist to make a build pass.

## Behaviour and data ownership

- Disabled: the page explains that web signup is inactive and links to the existing footer contact details. News still links to the instructions.
- Enabled: build-time verification makes a single credential-free **GET** with an eight-second timeout and `redirect: error`. It requires form identifier 2, a named MailPoet signup email control and a submit control in that same form. Antispam, hidden, disabled and read-only email controls are excluded. It never submits the form. No form HTML, hidden fields, tokens or credentials are copied into Astro output.
- Available and embeddable: the external iframe is created only after the visitor activates “Mostra el formulari de subscripció”. The iframe has a Catalan title, no referrer, and a sandbox allowing the external form's own scripts, origin and form submission. It cannot navigate the top page. No external form request is made by the visitor's page before that choice.
- Layout: one card in the news cream tone leads with the benefit, the primary action and three short steps; the privacy note and the footer help sit below it. With JavaScript the "Mostra el formulari de subscripció" button is the primary action and the direct link is secondary; without JavaScript, in handoff or when the frame fails, the direct link becomes the primary action. The frame is limited to 640 px, with a fixed height that fits the public form at desktop and 320 px widths. MailPoet's own styling is not imitated or overridden.
- Frame restrictions: if response headers contain `X-Frame-Options` or a CSP `frame-ancestors` directive, use a direct handoff rather than an iframe.
- Unavailable, timeout, redirect or unexpected content: show the approved direct link and contact help, with an explicit availability warning; do not claim signup succeeded.
- A direct link in the same tab is always visible when configured, including without JavaScript. A link before the frame skips to the existing footer; with JavaScript it focuses the footer phone link. Contact details are not repeated below the signup. No keyboard event is trapped. A late frame failure does not move focus back after the visitor has left the section. The instructions explain email confirmation and checking spam; MailPoet owns the confirmation and subscriber management flows.

Loading the external form connects the visitor to WordPress/MailPoet and the resources that service includes. Astro does not read the cross-origin fields or relay submissions. The user decides whether to load the embed or open the full page. The privacy policy and the real service's consent/retention configuration remain TRANA's responsibility; this change does not alter them.

## Safe local verification

The dedicated harness uses synthetic published-content responses and a small local form double. Every browser request to a non-local origin is intercepted or aborted, and all browser write methods are blocked and counted. It never creates, confirms or removes a real subscription and never sends email. Do not replace these doubles with real end-to-end subscriptions.

With the pinned Node version, locked dependencies and a locally installed browser, run from the repository:

```sh
npm run test:newsletter
```

Follow the workspace's local scheduling instructions: where a shared queue or priority policy is required, launch this command through that queue. Machine-specific launcher paths belong in local instructions, not this guide. The harness uses Node's portable CPU counters and defers if less than 25% of total CPU is free at a checkpoint; the shared 75% operational ceiling still requires coordination across jobs and their child processes.

The browser defaults to an existing Chrome installation. Set `QA_BROWSER_CHANNEL=chromium` to use an already installed Playwright Chromium instead. The harness does not install a browser or dependencies. It runs all unit tests serially, Astro check, three offline builds, the actual `tests/browser/content-routes.spec.ts` navigation regressions and focused newsletter tests, with one worker and one browser session. The route double supplies all implemented page paths and 25 articles for real pagination coverage. Published-path checks explicitly cover enabled, disabled and unavailable newsletter states; other page checks are retained.

The enabled build also verifies activation from an exclusively created dotenv mode file, which is removed without touching an existing `.env`. The harness verifies rejection of an invalid URL, keyboard entry/exit, the footer help jump, 320 px page/frame reflow, JavaScript disabled and focus retention on late errors. It captures `desktop.png` and `mobile.png` with the child frame's field and button inside the visible viewport, plus `help-jump.png`. Results, the browser report and images stay in `.cache/newsletter-qa/` and are not committed. The navigation spec defaults to a disabled newsletter outside this harness; set `QA_NEWSLETTER_STATE` explicitly to the expected build state when testing a separately configured site.

For development previews with live content, activation performs only the documented GET. Do not use the real submit or confirmation controls during QA. No deployments or CMS/mail/DNS changes are part of local verification.

## Verification limits

The real public URL was previously read with GET only to inspect its HTML and response headers. The service owner has already validated the complete signup; local QA does not repeat it. Local doubles establish Astro integration behaviour, not MailPoet delivery or assistive-technology usability inside the current remote form. The static form check cannot compute visibility from arbitrary external stylesheets. No axe/AX or screen-reader audit is claimed.

Cross-origin frames do not expose their HTTP errors or internal validation state to Astro, and browser `load`/`error` events cannot reliably prove a usable form. The visible full-page link is the recovery path even if a blank/error document fires `load`, resources are blocked, or the remote form later changes. Fixed frame height allows internal scrolling; the full page is available for zoom, mobile or technology-of-support difficulties. A static build's availability check is only a snapshot and cannot guarantee later uptime or prevent a later server redirect. Disable the integration before a production-domain migration.
