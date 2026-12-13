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

- Disabled: the page explains that web signup is inactive and preserves mail/phone contact. News still links to the instructions.
- Enabled: build-time verification makes a single credential-free **GET** with an eight-second timeout and `redirect: error`. It checks for a usable hosted MailPoet form; it never submits it. No form HTML, hidden fields, tokens or credentials are copied into Astro output.
- Available and embeddable: the external iframe is created only after the visitor activates “Mostra el formulari de subscripció”. The iframe has a Catalan title, no referrer, and a sandbox allowing the external form's own scripts, origin and form submission. It cannot navigate the top page. No external form request is made by the visitor's page before that choice.
- Frame restrictions: if response headers contain `X-Frame-Options` or a CSP `frame-ancestors` directive, use a direct handoff rather than an iframe.
- Unavailable, timeout, redirect or unexpected content: show the approved direct link and contact help, with an explicit availability warning; do not claim signup succeeded.
- A direct link in the same tab is always visible when configured, including without JavaScript. A link before the frame skips to Astro's contact alternatives. No keyboard event is trapped. The instructions explain email confirmation and checking spam; MailPoet owns the confirmation and subscriber management flows.

Loading the external form connects the visitor to WordPress/MailPoet and the resources that service includes. Astro does not read the cross-origin fields or relay submissions. The user decides whether to load the embed or open the full page. The privacy policy and the real service's consent/retention configuration remain TRANA's responsibility; this change does not alter them.

## Safe local verification

The dedicated harness uses synthetic published-content responses and a small local form double. Every browser request to a non-local origin is intercepted or aborted, and all browser write methods are blocked and counted. It never creates, confirms or removes a real subscription and never sends email. Do not replace these doubles with real end-to-end subscriptions.

On Jordi's Mac, from the repository, use the confirmed shared queue with Utility QoS and one worker/thread:

```sh
OMP_NUM_THREADS=1 UV_THREADPOOL_SIZE=1 /usr/bin/python3 /Users/superjordi/repos/robodk/github/.orca/agent-tools/local-run.py -- /usr/local/opt/node@24/bin/node scripts/qa/newsletter.mjs
```

Use the installed Node 24.16.0 binary if its path differs. The harness samples global CPU before substantial phases and defers if less than 25% is free; the 75% shared operational budget still requires coordination across projects, including existing work and child processes. It runs all unit tests serially, Astro check, offline enabled/disabled/unavailable builds (including activation from a temporary, exclusively created dotenv mode file), one Chrome session, keyboard entry/exit, 320 px reflow, a JavaScript-disabled context, and an expected failing invalid-URL build. The temporary mode file is removed without touching an existing `.env` file. Screenshots and results are private local artifacts in `.cache/newsletter-qa/`. They are not committed. `npm run test:newsletter` runs the same harness when launched under the queue with the pinned Node version.

For development previews with live content, activation performs only the documented GET. Do not use the real submit or confirmation controls during QA. No deployments or CMS/mail/DNS changes are part of local verification.

## Verification limits

The real public URL was read with GET only to inspect its HTML and response headers. Jordi has already validated the real complete signup; this change does not repeat it. Local doubles establish Astro integration behaviour, not MailPoet delivery or assistive-technology usability inside the current remote form. No axe/AX or screen-reader audit is claimed.

Cross-origin frames do not expose their HTTP errors or internal validation state to Astro, and browser `load`/`error` events cannot reliably prove a usable form. The visible full-page link is the recovery path even if a blank/error document fires `load`, resources are blocked, or the remote form later changes. Fixed frame height allows internal scrolling; the full page is available for zoom, mobile or technology-of-support difficulties. A static build's availability check is only a snapshot and cannot guarantee later uptime or prevent a later server redirect. Disable the integration before a production-domain migration.
