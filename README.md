# Worship Slides Web Studio

A standalone browser version alongside the existing Flutter application. No advertising or third-party analytics is included.

## Preview locally

From the repository root run

```sh
python3 -m http.server 8765 --bind 127.0.0.1
```

Open http://localhost:8765. The local workspace works without cloud credentials. Add a song, enter its source URL if desired, use the link to suggest a title, paste an authorized chart, select the sounding key and capo, and add songs to the service setlist. Paste into an empty chart to format it automatically. Full copied Ultimate Guitar pages are trimmed to the recognised song sections, excluding navigation, ratings, related tabs and comments. The editor reads the displayed title, artist, key and capo when available. Review the result before saving. Review the estimated chord positions and slide breaks. Changing key or capo transposes the bracketed chords immediately.

Select Present to navigate slides. The Audience Window opens automatically. Share that window in Zoom. Allow pop-ups if your browser asks. The audience window requires a browser supporting BroadcastChannel and must remain on the same origin. Arrow keys navigate. Continuous scroll lets the leader select a slide directly.

## Enable private accounts

1. Create a Supabase project in your own account.
2. Run `schema.sql` in its SQL editor. This creates the library table and row-level policies limiting each user to their own rows.
3. In Project Settings, obtain the project URL and public publishable or legacy anon key. Set them in `config.js`. Never put a secret or service-role key in the browser.
4. In Authentication, enable email sign-in and configure the site URL and allowed redirect URLs for the local and production origins. Email delivery for production needs a properly configured SMTP provider.
5. Enable Google in Authentication providers. Configure the Google OAuth client and authorized callback using the exact callback URL displayed by Supabase. Add your website URL to the redirect allowlist.
6. Restart or reload the preview. Use Account to sign in. To copy existing browser-local songs, choose Copy local workspace after signing in.

See [Supabase email authentication](https://supabase.com/docs/guides/auth/auth-email-passwordless), [Google authentication](https://supabase.com/docs/guides/auth/social-sign-in/auth-google), and [row-level security](https://supabase.com/docs/guides/database/postgres/row-level-security).

## Cloud welcome

The sign-in button introduces optional cloud features to new visitors. After choosing Sign In to Cloud, that browser opens sign-in directly on subsequent visits. The preference grants no access. Pricing and payment processing are not configured. Cloud access remains available as before during the beta.

## Account options

The account dialog supports email/password sign-in, registration and password recovery. Existing email-link users can use **Forgot password?** to establish a password. Email confirmation and recovery still require working email delivery and an allowed redirect URL.

Google is enabled by default in the web client. Microsoft and Apple buttons remain disabled until their providers are configured in Supabase. Follow [Microsoft setup](https://supabase.com/docs/guides/auth/social-sign-in/auth-azure) and [Apple setup](https://supabase.com/docs/guides/auth/social-sign-in/auth-apple), using the Supabase callback URL shown in each provider. After configuring and testing them, add `authProviders: ['google','azure','apple']` to the public object in `config.js`. Keep provider secrets in Supabase and never in this file. Microsoft requests the email scope. Apple web sign-in requires a Services ID and a client secret that may need renewal.

## Storage and recovery

Each account has a separate browser cache and cloud document. Changes save locally and then sync when connected. A revision check pauses sync if another device changed the document. Loading the cloud copy replaces unsynced local changes. Retry sync checks the current revision again. Use Export file to download a JSON backup without signing in. Import file merges a backup into the current workspace and preserves existing songs.

Browser caches and session tokens are stored on the device. Use a trusted device and browser profile. Signing out ends the session but retains the account's local cache for recovery. Browser storage can be cleared or evicted. Export backups regularly. Large image collections can exceed browser storage limits.

## Hosting and Git

The files can be hosted on any HTTPS static host. Deploy the files in this repository only. A private GitHub repository dedicated to Worship Slides is recommended for version history and deployment. GitHub stores source code and can trigger hosting deployments. Supabase stores account data. GitHub Pages can host these static files from the main branch root.

Use HTTPS in production. Set the production URL in Supabase and Google OAuth settings. The service worker caches the studio for offline use after a successful initial visit. Increment the cache version in `sw.js` when changing the app for a release.

## Release limitations

This is an initial web beta. Live Supabase email delivery, Google OAuth, multi-account isolation and cross-device synchronization require verification against a configured project. Automatic website scraping is not implemented. Paste charts you have permission to use. Before public launch, review copyright permissions, privacy and retention policies, accessibility, security, browser compatibility, backups and operational costs. Presentation and background images remain ad-free.
