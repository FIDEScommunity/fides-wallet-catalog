=== FIDES Wallet Catalog ===
Contributors: fideslabs
Tags: wallet, identity, eudi, digital identity, credentials, verifiable credentials
Requires at least: 5.0
Tested up to: 6.7
Stable tag: 2.17.9
License: Apache-2.0
License URI: https://www.apache.org/licenses/LICENSE-2.0

Displays the FIDES Wallet Catalog with search and filter functionality on your WordPress website.

== Description ==

The FIDES Wallet Catalog plugin displays an interactive catalog of 70+ digital identity wallets from around the world, including national EUDI Wallets and commercial solutions.

**Developed and maintained by FIDES Labs BV**

Wallet providers add and update listings on fides.community via WordPress submission forms (recommended), or contribute JSON via GitHub Pull Requests. Published data is aggregated into a community-maintained catalog updated daily.

**Features:**

* 70+ wallets from national governments and commercial providers
* Advanced search by name, description and provider
* Extensive filters: type, platform, credential format, issuance/presentation protocols, interoperability profiles, and more
* Filter option counters: each option shows how many wallets match (e.g. Personal (52), SD-JWT-VC (48))
* Sort options including "Last updated" and A-Z
* Quick filters including "Added last 30 days" and "Includes video"
* Key figure tiles for total wallets, recently added, recently updated, and countries
* Responsive design with dark and light themes
* Simple shortcode integration: `[fides_wallet_catalog]`
* Automatic daily updates from GitHub repository
* Detailed wallet information including app store links, certifications, and technical specs
* Semantic date display on cards ("Added" for new wallets, "Updated" otherwise)
* WordPress submission forms for adding wallets and suggesting updates (requires fides-community-tools-tiles with catalog submissions enabled)

== Installation ==

1. Upload the `fides-wallet-catalog` folder to `/wp-content/plugins/`
2. Activate the plugin via 'Plugins' in WordPress
3. (Optional) Go to Settings > FIDES Wallet Catalog to configure a custom data source
4. Use the shortcode `[fides_wallet_catalog]` on any page or post

The plugin automatically fetches wallet data from the FIDES Community GitHub repository.

== Shortcode Usage ==

Basic usage:
`[fides_wallet_catalog]`

With options:
`[fides_wallet_catalog type="personal" columns="2" theme="light"]`

**Available options:**

* `type` - Filter by wallet type: personal, organizational, both
* `show_filters` - Show filters: true (default) or false
* `show_search` - Show search bar: true (default) or false
* `columns` - Number of columns: 1, 2, 3 (default), 4
* `theme` - Color theme: dark (default) or light

**Submission forms (logged-in users only, requires fides-community-tools-tiles):**

* `[fides_wallet_submit_form]` — add a new wallet to the catalog (moderated before publish)
* `[fides_wallet_update_form]` — suggest changes to an existing wallet (`?wallet=` pre-selects the wallet)

Configure the update form page URL under Settings → FIDES Wallet Catalog so the pencil icon in the wallet modal links to your update page.

== Frequently Asked Questions ==

= How is the wallet data updated? =

The plugin loads `data/aggregated.json` from the FIDES Wallet Catalog GitHub repository (https://github.com/FIDEScommunity/fides-wallet-catalog). That file is rebuilt daily by GitHub Actions from community-catalog JSON, including entries published from WordPress submission forms on fides.community.

= How can I add my wallet to the catalog? =

**Recommended:** Sign in on fides.community and use the page with `[fides_wallet_submit_form]` (your organization must already be listed in the organization catalog). Your submission is reviewed in **Tools → Catalog Submissions** before it is published and synced to GitHub.

**Alternative:** Submit a Pull Request to the FIDES Wallet Catalog repository with your `wallet-catalog.json` (schema v2). See the repository README and docs/GITHUB_REPO_STRUCTURE.md.

Need help? Contact catalog@fides.community.

= Can I customize the styling? =

Yes, the plugin uses CSS classes (prefixed with `fides-`) that you can override in your theme's stylesheet.

= Does this work with page builders? =

Yes, the shortcode works with all common page builders like Elementor, Divi, Gutenberg, and others.

= What types of wallets are included? =

The catalog includes both personal wallets (for citizens/consumers) and organizational wallets (for enterprises). This includes national EUDI Wallets from EU member states and commercial wallets from vendors worldwide.

= Is this plugin free? =

Yes, this plugin is open source under the Apache-2.0 license and completely free to use.

== Screenshots ==

1. Wallet catalog with search and filters
2. Wallet card with details
3. Admin settings page

= 2.16.4 =
* Redeploy marker for TS11 credential alias resolution already shipped in 2.16.3 (tiles ≥ 1.13.32).

= 2.16.3 =
* Sync shared catalog UI for credential attestation-type alias resolution (tiles ≥ 1.13.32).

== Changelog ==

= 2.17.9 =
* Overview pagination: an unfiltered follow-on page (?catalog_page=2) is indexable and has its own canonical and og:url. Search, filter and sort addresses stay noindex. Needs FIDES Community Tools Tiles 1.13.90.

= 2.17.8 =
* Personal wallet page: landscape images now follow the screenshots in the same carousel, instead of appearing in a separate gallery below it. They keep their own ratio and are not cropped.

= 2.17.7 =
* The "National EUDI wallets" filter and KPI use their own classification (`nationalEudiWallet` in the published catalog), so a national wallet stays counted when tracker or register data is unavailable or withheld. The EUDI landscape block still appears only when there is tracker data.

= 2.17.6 =
* EUDI landscape: a record without landscape notes now shows "Landscape notes: Not provided" instead of "Not provided" on its own.

= 2.17.5 =
* EUDI Registry: an information button per wallet functionality with the official description and the Article 5a reference. It replaces the list "Official descriptions and legal references".
* EUDI Registry: registration details are split into Wallet registration, Providers and Sources & verification, with the verification of each source list in a popup.
* A source list that is delayed or not verified is no longer shown as verified. A provider list that was never checked reads "Not provided".
* With Tiles 1.13.88 or later, a data publication is confirmed (SHA-256) before the wallet pages are purged from the SiteGround cache.

= 2.17.4 =
* EUDI Registry data older than its NextUpdate, or not successfully checked for 48 hours, is shown as Update delayed even when the cached catalog still says current. Suspension and withdrawal stay visible.

= 2.17.3 =
* EUDI Registry panel keeps 16px inner spacing. Functionality marks use the round Interop Profiles icons. Registry and landscape source lines share the same type, colour and short date.

= 2.17.2 =
* EUDI Registry and EUDI landscape on the wallet page follow the compact catalog layout. Functionalities and registration details start closed. KPI labels use the singular form for one result.
* Sign-in keeps every query parameter of the wallet return URL.

= 2.17.1 =
* EUDI register section: explanations for certified, suspended and withdrawn entries; a suspended certification is no longer shown with the status of the candidate version.

= 2.17.0 =
* European Commission EUDI Wallet registers: "European Digital Identity Wallet" section on the wallet page, EUDI Candidate and EUDI Certified badges and quick filters. Shown only for wallets with `eudiRegistry` data in the catalog. English and Dutch strings.
* Fix: selecting a quick filter no longer stops the filter chips from updating.

= 2.16.18 =
* Logged-out Add and Update forms show a compact sign-in card. The Organizations catalog button opens /organizations/ on this site.

= 2.16.17 =
* Below 1024px the overview hides Add a wallet and Update a wallet and shows a short note to use a desktop or laptop. Organizations catalog stays available. Contribute buttons stay on one row when they fit and otherwise stack at the same width.

= 2.16.16 =
* The overview hides its generated Add or update card and About this catalog when the page has [fides_catalog_contribute] or [fides_catalog_about]. Without those shortcodes the previous closing stays.

= 2.16.15 =
* The overview Learn more link can be set with the shortcode attribute learn, on desktop and mobile. Without that attribute the existing Learn destination stays in use.
* When the overview has editorial text between the shortcode tags, the catalog disclaimer stays available under About this catalog.
* cross_url stays optional and empty by default, so the other wallet catalog is linked only when that attribute is set.

= 2.16.14 =
* Wallet records link the provider and list linked use cases from the installed organization and use case catalogs, also when those catalogs still run their previous version.
* Country codes are shown as country names without the new organization catalog. An unreadable use case source no longer says that no use cases are linked.

= 2.16.13 =
* Wallet overviews, records and forms use the 1440px frame of the design instead of the theme content width.

= 2.16.12 =
* White content area between header and footer on wallet pages; the header area keeps the theme colour.
* Add and update forms: one introduction and one H1 in every state; form sections use H2.
* A corrected form field is no longer marked invalid for screen readers.

= 2.16.11 =
* New overview: existing ?profile= and ?eudi=1 deeplinks filter again.

= 2.16.10 =
* Wallet detail page: eIDAS trust services wrap inside their specification block.
* Wallet detail page: screenshot screen reader texts no longer widen the page.

= 2.16.9 =
* Interop profile names on the wallet detail page link to Interop Profiles when that plugin is active.

= 2.16.8 =
* Sync shared catalog UI (tiles 1.13.76): outbound links in the modal now carry utm_source=fides.community, utm_medium=referral and utm_campaign=<type>_catalog so receiving sites can see FIDES as the source. Links that already have a utm_source, links to fides.community and mailto links are left alone. Set window.fidesCatalogOutboundUtm = false to switch it off.

= 2.16.7 =
* Remove the Official listings only quick filter. Official and Community badges stay.

= 2.16.6 =
* Apply `?eudi=1` on the personal wallet catalog so only national EUDI wallets are shown.
* Keep the Commission reference wallet out of that national list.

= 2.16.5 =
* Sync shared catalog UI so full listing fields stay visible when open listing fields is on. Community and Official badges are unchanged (tiles ≥ 1.13.33).

= 2.16.2 =
* Make the shared mobile filter drawer modal and keyboard-accessible (tiles ≥ 1.13.31).

= 2.16.1 =
* Hide Latest news when the parent Official organization opted out (`listingNewsEnabled: false`).

= 2.16.0 =
* Official wallet listings can show a Latest news accordion for headlines tagged to that wallet (`walletIds` in `pro-news.json`). Company news stays on the organization modal.

= 2.15.0 =
* Add Explore as the default sort: a deterministic daily mix of award winners, finalists, publicly available wallets, and other wallets.
* Keep wallets without a logo off the first unfiltered Explore page while preserving normal pagination for filtered results.

= 2.14.0 =
* Add 24-item catalog pagination with stable `?catalog_page=` URLs, Previous/Next navigation, result ranges, browser history support, and automatic page reset after filtering, searching, or sorting.
* Keep the server-rendered wallet detail fallback hidden while JavaScript opens deeplinks in the interactive modal, preventing an initial layout flash.

= 2.13.2 =
* Open the wallet detail modal for direct `/wallet/{id}/` links while preserving the server-rendered detail page for crawlers and visitors without JavaScript.

= 2.13.1 =
* Show FIDES award winner and finalist badges on wallet cards and in the shared detail modal.
* Keep card titles and provider names free of inherited link underlines.

= 2.13.0 =
* Catalog cards are real `<a href="/wallet/{id}/">` links (open in a new tab works; left-click still opens the modal).
* Direct detail URLs provide a server-rendered wallet H1, detail content, and related-wallet links for crawlers and visitors without JavaScript.

= 2.12.0 =
* Shareable wallet URLs: listing `?wallet=` redirects to `/wallet/{id}/` so LinkedIn can scrape a unique page. Submit/update form URLs that also use `?wallet=` are not redirected.
* Wallet modal share button offers LinkedIn + copy (native share on mobile), copying the pretty URL with `utm_campaign=wallet_share`.
* Open Graph title `{name} - FIDES Trust Explorer` and branded landscape fallback image when no real logo is present.

= 2.11.18 =
* Mobile wallet modal: icon-only listing badge so names stay readable; close the overlay immediately when opening another wallet, ignore taps during the close animation, and unbind Escape so the X keeps working after several opens (tiles ≥ 1.13.22).

= 2.11.17 =
* Use the shared analytics contract for stable wallet detail identities and validated provider outbound links, with provider/entity metadata and Matomo outlink deduplication (tiles ≥ 1.13.21).

= 2.11.16 =
* Sync shared modal UI: Use cases accordion scroll arrows overlay cards on narrow screens (tiles ≥ 1.13.18).

= 2.11.15 =
* Sync shared modal UI: Use cases accordion scrolls horizontally when more than two cases are linked (tiles ≥ 1.13.17).

= 2.11.14 =
* Sync shared modal UI: Use cases accordion uses a two-column layout on narrow screens; a single linked case spans the full row (tiles ≥ 1.13.15).

= 2.11.13 =
* Full Community wallets now inherit listing depth from their organization and expose all modal fields and clickable product links while retaining the Community badge.
* Remove the obsolete uppercase UIDAI wallet source in favor of the WordPress-managed lowercase listing.

= 2.11.12 =
* Full Community listings unlock all wallet form fields without showing an Official badge (requires tiles ≥ 1.13.7).

= 2.11.11 =
* Use cases accordion opens by default; card clicks track Matomo Use Case Click.

= 2.11.10 =
* Sync shared modal UI: Use cases accordion shows cards (closed by default).

= 2.11.9 =
* Official listing badge requires explicit catalogTier Pro; curated Community
  can keep full fields via catalogListingDepth (tiles ≥ 1.10.0).

= 2.11.8 =
* After sign-in, Back from the logged-in page reloads a stale guest catalog
  snapshot so the like star sees the session (needs tiles ≥ 1.9.23).

= 2.11.7 =
* After magic-link sign-in, Back reloads a cached logged-out catalog page so
  the like star sees the new session.

= 2.11.6 =
* List-view App Store and Google Play icons now send the same wallet sales
  Matomo events as the modal store buttons (`app_store` / `google_play` /
  `web_app` in Event Name).

= 2.11.5 =
* Wallet modal Matomo events now encode provider and wallet slugs in Event Name
  (`provider|wallet` and `provider|wallet|link_type|domain`) so sales can report
  opens and commercial clicks without custom dimensions.

= 2.11.4 =
* Store wallet submission descriptions as plain text so ampersands are not
  double-escaped as &amp; in the catalog modal.

= 2.11.3 =
* After GitHub fails, use a 12-hour browser cache and the WP last-known-good aggregated feed before the bundled plugin snapshot.

= 2.11.2 =
* Show a dismissible notice when GitHub catalog data is unreachable and the plugin snapshot is used.

= 2.11.1 =
* Restore readable light/FIDES wallet modal colors and fixed header/body
  scrolling by resynchronizing the canonical shared modal stylesheet.

= 2.11.0 =
* Add an “or Ask FIDES” button beside wallet search when FIDES Assistant 0.6.1
  or newer is active.
* Reuse the headless assistant modal, prefill the current search without
  submitting it, and show a wallet-specific chat placeholder.
* Remove the “Show on map” listing action and its obsolete URL setting.

= 2.10.4 =
* Wallet modal: Use cases accordion when use cases link this wallet (above Specifications); same-window deep links and like counts.
* Settings: use case catalog page URL and aggregated.json URL for reverse-linking.

= 2.10.3 =
* Mobile filters: keep the drawer open when expanding groups or selecting options; keep body scroll lock in sync (shared FidesCatalogUI.createMobileFiltersController).
* Wallet form: show static Pro plan badge when tier is Pro (not only when isPro flag is set).

= 2.10.2 =
* Fix light/fides modal contrast (accordions, ecosystem, close, Open in catalog), header-fixed scrolling, and issuer/credential table column layout.

= 2.10.0 =
* EUDI landscape: crawl-time iGrant tracker enrichment (`eudiTracker`) for national wallets; modal accordion and SSR section (status, assurance level, QTSP partner, notes).
* Personal catalog: replace Includes video quick filter with National EUDI wallets.
* Wallet cards and modal: country flag before/after provider name (bundled fides-catalog-ui from tiles ≥ 1.8.21).
* Community catalogs: Austria (eAusweise), Liechtenstein, and eight additional countries; remove duplicate youniqx entries.
* Requires fides-community-tools-tiles ≥ 1.8.21 for shared EUDI modal UI.

= 2.9.10 =
* Wallet detail modal: restore subtle Last updated footer above the contact footer; dates use the browser locale (bundled fides-catalog-ui from tiles ≥ 1.8.20).

= 2.9.9 =
* Wallet modal and grid cards: country flag replaced with globe icon and full country name (bundled fides-catalog-ui from tiles ≥ 1.8.19).

= 2.9.8 =
* Pro listing edit: update form only for linked owner or WP admin when wallet/org listing is Pro. Synced modal library edit-access checks.

= 2.9.7 =
* Fix Pro plan field badges on Community wallet listings (linked badge again). Requires tiles ≥ 1.8.7.

= 2.9.6 =
* Submission form: static Pro plan field badges when the signed-in user owns a linked Pro org (requires tiles ≥ 1.8.6).

= 2.9.5 =
* Submission form: show Pro plan badge on Pro-only field labels for Pro accounts too (static badge, no plans link).

= 2.9.4 =
* Pro listing cards: personal wallets use a blue accent border (grid and list view); business wallets keep purple. Pro badges stay purple on all types.

= 2.9.3 =
* Fix grid card listing badge: pass editAccess to shared badge helper so Pro wallets show Official Listing (was Community on cards while modal was correct).

= 2.9.2 =
* Synced `fides-catalog-ui` from tiles 1.8.5 (Community org contact footer gate in shared modal).

= 2.9.1 =
* Synced `fides-catalog-ui`: wallet modal Contact footer uses mailto from provider `contact.email`.
* Requires fides-community-tools-tiles ≥ 1.8.4.

= 2.9.0 =
* Wallet catalog schema v2: community catalogs migrated to v2 (`media`, structured `recognitions`, `license` enum); CI validates v2 only.
* Submission forms: media (videos/images), recognitions, deployment model, SLA, pricing, and license dropdown with "Other" text.
* Server-side v2 normalizer validates Pro field limits and tier export rules (requires fides-community-tools-tiles ≥ 1.8.0 for wallet v2 Pro export keys: `media`, `recognitions`, `pricing`).
* Grid cards aligned with organization catalog (listing pills, logo/likes layout); list view official badge fix; requires synced `fides-catalog-ui` from tiles ≥ 1.8.3.

= 2.8.3 =
* Respects master switch `fides_catalog_tier_ui_enabled` from fides-community-tools-tiles (default off): Official filter/badges hidden until tier go-live.

= 2.8.2 =
* Mobile detail modal and filter layout aligned with shared `fides-catalog-ui` (requires fides-community-tools-tiles ≥ 1.7.8 when using the bundled UI library).
* Official filter renamed to “Official listings only”; badge hover text uses “managed by the provider”.
* Requires updated `assets/lib/fides-catalog-ui.css` and `.js` in sync with fides-community-tools-tiles 1.7.8.

= 2.8.1 =
* Vocabulary (i) help popups on wallet submit/update forms for technical fields (formats, protocols, identifiers, etc.).
* Human-readable VC format labels in submission forms, aligned with catalog filters.
* Vocabulary popups show option descriptions only when available (no empty list entries).

= 2.8.0 =
* Added WordPress submission flow: `[fides_wallet_submit_form]` and `[fides_wallet_update_form]` shortcodes (shared moderation in fides-community-tools-tiles).
* Modal “Suggest an update” pencil links to the configured update form page with `?wallet=` pre-filled.
* Published submissions export to the community catalog via the GitHub import pipeline (`npm run import-wp-submissions`). See `fides-community-tools-tiles/docs/CATALOG-SUBMISSION-GOVERNANCE.md` (§14–16) for CI workflow, production deploy, and wallet-specific crawl env `FIDES_WALLET_SKIP_GITHUB_CRAWL`.

= 2.7.6 =
* Refined wallet list-view table density: removed "Updated/Added" prefixes from the Updated column and rebalanced column widths to give more space to Provider.

= 2.7.5 =
* Fixed list-view Web platform icon rendering so globe stroke icons keep their shape while linked platform icons remain high-contrast across themes.

= 2.7.4 =
* Fixed production theme CSS override issue where list-view platform icons in clickable buttons could render with dark fill; icons are now force-rendered white for consistent contrast.

= 2.7.3 =
* Added desktop list view toggle (grid/list) for the wallet overview, aligned with issuer/credential catalogs.
* Added wallet list rows with columns for Name, Provider, Platforms and Updated date.
* Platforms in list view now show icon buttons with clear visual distinction between clickable store links and non-clickable icons.
* Improved list layout/alignment (name left align, provider width, compact platforms column) and fixed updated-date overflow at row boundaries.

= 2.7.0 =
* Refactor: `Fides_Wallet_Catalog_SSR` now extends the shared `Fides_Catalog_SSR_Renderer` base class shipped by fides-community-tools-tiles ≥ 1.6.2. The wallet-specific class shrunk by ~270 lines (no behaviour change) — all noscript wrapper, listing grid, detail-block shell and CollectionPage JSON-LD output now live in the base class. The wallet plugin still owns: catalog registration, `type` based URL routing, render-gate per page, JSON-LD enrichment with wallet fields, dl meta rows, app-store + chip sections.
* When the shared core is missing (tiles plugin disabled), the wallet SSR class falls back to a no-op shim with the same public surface so the main plugin file keeps working.
* No deprecations: the static `bootstrap()`, `build_initial_html()` and four `OPTION_* / DEFAULT_*_PATH` constants stay in place.

= 2.6.1 =
* Expanded the SSR detail block so search engines see the full wallet record, not just the basics:
  * New visible sections for Features, Credential formats, Issuance protocols, Presentation protocols, Signing algorithms, Credential status methods, App store links, Repository, Open source, Provider country and Last updated.
  * `SoftwareApplication` JSON-LD enriched with `featureList`, `keywords`, `softwareRequirements`, `installUrl`, `dateModified`, `sameAs` (repository) and a free `offers` block. The JSON-LD now uses the full description (no longer truncated to 160 characters).

= 2.6.0 =
* SEO / SSR integration with the shared FIDES catalog SEO core (requires fides-community-tools-tiles ≥ 1.6.0; gated behind the master `fides_catalog_ssr_enabled` switch).
  * Server-rendered listing fallback: up to 30 wallets are rendered as static HTML inside the shortcode container so search engines (and visitors with JavaScript disabled) see real content immediately. JS replaces the fallback on mount.
  * Server-rendered detail block: when a deeplink such as `?wallet=helix-id-wallet` is present, the matching wallet is rendered as a static `<article>` above the listing.
  * Per-deeplink SEO meta tags: `<title>`, meta description, canonical, Open Graph, Twitter and a `SoftwareApplication` JSON-LD payload with `operatingSystem`, `applicationCategory`, `downloadUrl` and `publisher`.
  * Listing pages emit a `CollectionPage` JSON-LD with the first 50 wallets as `ItemList` entries.
  * Detail SEO is correctly gated per page: an organizational wallet won't render its SEO on `/personal-wallets/` and vice versa.
  * Two new admin settings (Settings → FIDES Wallet Catalog) to override the personal/business page paths if your URL structure differs from the defaults.
* JavaScript safety net: when no wallets can be loaded (e.g. GitHub temporarily unreachable), the server-rendered fallback is preserved instead of being overwritten with an empty interactive UI.

= 1.8.0 =
* Added deep link support: wallets can now be opened directly via URL parameter (e.g., `?wallet=sphereon-wallet`)
* Enables linking from RP Catalog to specific wallets
* Minor code optimizations

= 2.1.9 =
* Added filter option counters: each sidebar filter shows how many wallets match (e.g. Personal (52), SD-JWT-VC (48))
* Counts are computed over the visible dataset (respects shortcode type when set)

= 2.1.8 =
* Added sort dropdown in results controls with "Last updated" default
* Added quick filters for "Added last 30 days" and "Includes video"
* Added key figure row above results
* Improved date semantics in UI by using `updatedAt` / `firstSeenAt` from aggregated data
* Updated card activity label to show "Added <date>" for new wallets and "Updated <date>" for others

= 1.7.8 =
* Updated credential format filters (Apple Wallet Pass, Google Wallet Pass)
* Improved mobile search functionality
* Enhanced platform tag styling for app store links
* UI/UX improvements for wallet cards and modal popups
* Bug fixes and performance improvements

= 1.7.0 =
* Added signing algorithms filter
* Added interoperability profiles filter
* Improved filter UI consistency
* Enhanced organizational wallet display

= 1.0.0 =
* Initial release
* Search and filters
* Dark and light theme
* Responsive grid layout

== Upgrade Notice ==

= 2.1.9 =
Adds filter option counters so you can see how many wallets match each filter at a glance.

= 2.1.8 =
Adds sorting, quick filters, key figures and improved update visibility in wallet cards.

= 1.7.8 =
Enhanced UI/UX and support for new credential formats. Recommended update.

== Developer ==

Developed and maintained by **FIDES Labs BV**
Website: https://fides.community
GitHub: https://github.com/FIDEScommunity/fides-wallet-catalog

© 2026 FIDES Labs BV - Licensed under Apache-2.0
