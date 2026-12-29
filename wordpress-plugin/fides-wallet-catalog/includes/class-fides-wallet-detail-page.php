<?php
/**
 * [fides_wallet_detail] — server-rendered wallet record, personal and business (design pilot, "cx" shell).
 *
 * Served at /wallet/{id}/ (the core detail SEO adds title, description, canonical, Open Graph and JSON-LD for that
 * path). Order: top row (Back, breadcrumb from 1024px), identity, actions (share sits to the right of likes), section
 * bar, Overview (description, media, capabilities, additional information), EUDI landscape status (national wallets),
 * Use cases, Specifications, Recognitions.
 *
 * Anything the record does not state reads "Not provided"; the eIDAS block and the capabilities block appear only
 * when the record declares them. A store or web button exists only for a real link. The description is the curated
 * catalog text; nothing is fetched from app stores on this page.
 *
 * Attributes:
 *  - id           Default wallet id (used when the page is opened without a record id).
 *
 * @package fides-wallet-catalog
 */

if (! defined('ABSPATH')) {
    exit;
}

final class Fides_Wallet_Detail_Page {

    private const NOT_PROVIDED = 'Not provided';
    private const MEDIA_TILES  = 3;
    private const ICON_GLOBE   = '<svg class="fides-cx-btn__icon" aria-hidden="true" focusable="false" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/></svg>';
    private const ICON_BOOK    = '<svg class="fides-cx-btn__icon" aria-hidden="true" focusable="false" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/><path d="M4 21V5M8 7h7"/></svg>';
    /** Store-badge marks (same paths as the classic catalog modal). */
    private const ICON_APPLE   = '<svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false"><path d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.81-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83M13 3.5c.73-.83 1.94-1.46 2.94-1.5.13 1.17-.34 2.35-1.04 3.19-.69.85-1.83 1.51-2.95 1.42-.15-1.15.41-2.35 1.05-3.11z"/></svg>';
    private const ICON_PLAY    = '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false"><path d="M3.609 1.814L13.792 12 3.61 22.186a.996.996 0 0 1-.61-.92V2.734a1 1 0 0 1 .609-.92zm10.89 10.893l2.302 2.302-10.937 6.333 8.635-8.635zm3.199-3.198l2.807 1.626a1 1 0 0 1 0 1.73l-2.808 1.626L15.206 12l2.492-2.491zM5.864 2.658L16.8 9.99l-2.302 2.302-8.634-8.634z"/></svg>';
    private const ICON_IMAGE   = '<svg class="fides-cx-media__icon" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true" focusable="false"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="m21 16-5-5-9 9"/></svg>';
    private const ICON_EDIT    = '<svg aria-hidden="true" focusable="false" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>';
    private const ICON_SHARE   = '<svg aria-hidden="true" focusable="false" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" x2="15.42" y1="13.51" y2="17.49"/><line x1="15.41" x2="8.59" y1="6.51" y2="10.49"/></svg>';
    private const ICON_LINKEDIN = '<svg aria-hidden="true" focusable="false" width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M20.45 20.45h-3.55v-5.57c0-1.33-.03-3.04-1.85-3.04-1.85 0-2.13 1.45-2.13 2.94v5.67H9.36V9h3.41v1.56h.05c.47-.9 1.63-1.85 3.36-1.85 3.59 0 4.26 2.36 4.26 5.43v6.31zM5.34 7.43a2.06 2.06 0 1 1 0-4.12 2.06 2.06 0 1 1 0 4.12zM7.11 20.45H3.56V9h3.55v11.45zM22.23 0H1.77C.79 0 0 .77 0 1.73v20.54C0 23.23.79 24 1.77 24h20.46c.98 0 1.77-.77 1.77-1.73V1.73C24 .77 23.21 0 22.23 0z"/></svg>';
    private const ICON_LINK    = '<svg aria-hidden="true" focusable="false" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>';

    public static function bootstrap(): void {
        add_shortcode('fides_wallet_detail', array(__CLASS__, 'shortcode'));
    }

    /** @param array<string, string>|string $atts */
    public static function shortcode($atts = array()): string {
        $atts = shortcode_atts(array('id' => ''), is_array($atts) ? $atts : array(), 'fides_wallet_detail');
        if (! Fides_Wallet_Design::available()) {
            return '';
        }
        Fides_Wallet_Design::enqueue();
        if (has_action('fides_assistant_enqueue_headless') !== false) {
            do_action('fides_assistant_enqueue_headless');
        }
        $id   = Fides_Wallet_Design::requested_id();
        $id   = $id !== '' ? $id : (Fides_Wallet_Design::is_detail_route() ? '' : trim((string) $atts['id']));
        $item = $id !== '' ? Fides_Wallet_Design::find($id) : null;
        if ($item === null) {
            $listing = Fides_Wallet_Design::overview_url('personal');
            return '<div class="fides-ds fides-cx fides-cx-detail"><div class="fides-ds-page fides-cx-state fides-cx-state--missing">'
                . '<p class="fides-ds-kicker">Wallet</p>'
                . '<h1 class="fides-ds-heading-2 fides-ssr-detail__name">This wallet is not in the current FIDES catalog.</h1>'
                . '<p>It may have been renamed or removed by its provider.</p>'
                . '<p><a class="fides-ds-action-link" href="' . esc_url($listing) . '"><span aria-hidden="true">←</span> <span>All wallets</span></a></p>'
                . '</div></div>';
        }
        return self::render($item);
    }

    /** @param array<string, mixed> $item */
    public static function render(array $item): string {
        $item       = (array) apply_filters('fides_wallet_detail_item', $item);
        $id         = (string) $item['id'];
        $name       = (string) $item['name'];
        $personal   = Fides_Wallet_Design::is_personal($item);
        $listing    = Fides_Wallet_Design::overview_url($personal ? 'personal' : 'organizational');
        $list_label = $personal ? 'Personal Wallets' : 'Business Wallets';
        $provider   = Fides_Wallet_Design::provider_name($item);
        $country    = Fides_Wallet_Design::country_label(Fides_Wallet_Design::country_code($item));
        $kicker     = implode(' · ', array_filter(array($provider, $country)));
        $paragraphs = self::paragraphs((string) ($item['description'] ?? ''));
        $images     = self::images($item);
        $videos     = self::videos($item);
        $use_cases  = Fides_Wallet_Design::use_cases_for($id);
        $page_url   = Fides_Wallet_Design::detail_url($id);
        $update_url = Fides_Wallet_Design::update_url($item);
        $explorer   = class_exists('Fides_DS_Site_Shell') ? Fides_DS_Site_Shell::url('/ecosystem-explorer/') : home_url('/ecosystem-explorer/');
        $likes      = Fides_Wallet_Design::likes($id);
        $caps       = $personal ? array() : Fides_Wallet_Design::capability_values($item);
        $tracker    = isset($item['eudiTracker']) && is_array($item['eudiTracker']) && Fides_Wallet_Design::has_eudi_landscape($item) ? $item['eudiTracker'] : null;
        $links      = Fides_Wallet_Design::product_links($item);
        $recog      = array(
            'Customer stories'          => Fides_Wallet_Design::recognition_items($item, 'customerStories'),
            'Certifications'            => Fides_Wallet_Design::recognition_items($item, 'certifications'),
            'Awards and recognitions'   => Fides_Wallet_Design::recognition_items($item, 'awardsAndRecognitions'),
        );
        $recog = array_filter($recog);

        $sections = array(
            'overview' => array('Overview'),
        );
        if (Fides_Wallet_EUDI_Registry::data($item) !== null) {
            $sections['eudi-wallet'] = array(Fides_Wallet_EUDI_Registry::section_title());
        }
        if ($tracker !== null) {
            $sections['eudi-landscape'] = array('EUDI landscape');
        }
        $sections['use-cases']      = array('Use cases');
        $sections['specifications'] = array('Specifications');
        if ($recog) {
            $sections['recognitions'] = array('Recognitions');
        }

        ob_start();
        ?>
<div class="fides-ds fides-cx fides-cx-detail fides-cx-wallet-detail" data-wallet-id="<?php echo esc_attr($id); ?>" data-wallet-type="<?php echo $personal ? 'personal' : 'organizational'; ?>"<?php echo Fides_Wallet_Design::analytics_attrs($item); // phpcs:ignore WordPress.Security.EscapeOutput ?>>
  <div class="fides-ds-page fides-cx__page">
    <?php
    echo Fides_DS_Detail_Top::render(array( // phpcs:ignore WordPress.Security.EscapeOutput
        'back_url'     => $listing,
        'back_label'   => 'Back',
        'back_attrs'   => array('data-fides-ds-back' => 'wallet', 'data-fides-ds-back-id' => $id),
        'crumbs'       => array(array('Ecosystem Explorer', $explorer), array($list_label, $listing), array($name, '')),
        'page_header'  => true,
        'return_label' => 'Back to results',
    ));
    ?>

    <header class="fides-cx-hero">
      <div class="fides-cx-hero__identity">
        <h1 class="fides-cx-hero__title fides-ssr-detail__name"><?php echo esc_html($name); ?></h1>
        <?php if ($kicker !== '') : ?>
          <p class="fides-cx-hero__provider"><?php
            $org_url = $provider !== '' ? Fides_Wallet_Design::organization_url($item) : '';
            echo Fides_Wallet_Design::provider_line_html($provider, $country, $org_url, 'fides-cx-hero__org'); // phpcs:ignore WordPress.Security.EscapeOutput
          ?></p>
        <?php endif; ?>
        <?php echo self::tier_html($item, 'fides-cx-hero__tier'); // phpcs:ignore WordPress.Security.EscapeOutput ?>
        <?php if (Fides_Wallet_EUDI_Registry::badge_html($item) !== '') : ?>
          <p class="fides-cx-hero__eudireg"><a href="#eudi-wallet"><?php echo Fides_Wallet_EUDI_Registry::badge_html($item); // phpcs:ignore WordPress.Security.EscapeOutput ?></a></p>
        <?php endif; ?>
      </div>
      <div class="fides-cx-hero__side">
        <div class="fides-cx-hero__logo"><?php echo Fides_Wallet_Overview::logo_html($item, true); // phpcs:ignore WordPress.Security.EscapeOutput ?></div>
      </div>
    </header>
    <div class="fides-cx-actionsrow">
      <?php echo self::actions_html($item, $personal); // phpcs:ignore WordPress.Security.EscapeOutput ?>
      <?php if ($update_url !== '') : ?>
        <a class="fides-cx-btn fides-cx-btn--outline fides-cx-edit" href="<?php echo esc_url($update_url); ?>" data-cx-edit><?php echo self::ICON_EDIT; // phpcs:ignore WordPress.Security.EscapeOutput ?><span>Edit</span><span class="fides-ds-visually-hidden"> this listing</span></a>
      <?php endif; ?>
      <div class="fides-cx-actionsrow__end">
      <?php if (has_action('fides_assistant_enqueue_headless') !== false) : ?>
        <button type="button" class="fides-cx-btn fides-cx-btn--primary fides-cx-ask" data-cx-ask-fides="record" data-cx-ask-prefill="<?php echo esc_attr(sprintf(Fides_Wallet_Design::translated('What is %s and which credential formats and protocols does it support?'), $name)); ?>" data-cx-ask-placeholder="<?php echo esc_attr(Fides_Wallet_Design::translated('Ask anything about wallets…')); ?>"><span>Ask FIDES</span><span class="fides-ds-visually-hidden"> about this wallet</span></button>
      <?php endif; ?>
      <?php echo self::likes_html($id, $likes, $page_url); // phpcs:ignore WordPress.Security.EscapeOutput ?>
      <?php echo self::share_html($page_url); // phpcs:ignore WordPress.Security.EscapeOutput ?>
      </div>
    </div>

    <nav class="fides-cx-tabs" aria-label="On this page" data-cx-tabs>
      <ul>
        <?php $first = true; foreach ($sections as $anchor => $entry) : ?>
          <li><a href="#<?php echo esc_attr($anchor); ?>"<?php echo $first ? ' aria-current="true"' : ''; ?>><?php echo esc_html($entry[0]); ?></a></li>
        <?php $first = false; endforeach; ?>
      </ul>
    </nav>

    <div class="fides-cx-detail__body">
      <section class="fides-cx-section" id="overview" aria-labelledby="overview-title">
        <h2 class="fides-cx-h2" id="overview-title">About the wallet</h2>
        <div class="fides-cx-about">
        <div class="fides-cx-about__text">
        <?php if ($paragraphs) : ?>
          <div class="fides-cx-desc" data-cx-desc>
            <div class="fides-cx-desc__body fides-ds-prose" id="fides-cx-desc-body"><?php echo self::paragraphs_html($paragraphs); // phpcs:ignore WordPress.Security.EscapeOutput ?></div>
            <button type="button" class="fides-cx-desc__toggle" aria-controls="fides-cx-desc-body" aria-expanded="false" data-cx-desc-toggle hidden><span data-cx-desc-more>Show more</span><span data-cx-desc-less hidden>Show less</span><span class="fides-ds-visually-hidden"> of the description</span></button>
          </div>
        <?php else : ?>
          <p class="fides-cx-muted">No description provided yet.</p>
        <?php endif; ?>
        <?php if ($caps) : ?>
          <div class="fides-cx-integrations">
            <div class="fides-cx-integration"><h3 class="fides-cx-integration__title"><?php echo self::term('Capabilities', 'capabilities'); // phpcs:ignore WordPress.Security.EscapeOutput ?></h3><?php echo self::capability_checks($caps); // phpcs:ignore WordPress.Security.EscapeOutput ?></div>
          </div>
        <?php endif; ?>
        </div>
        <?php echo self::media_html($images, $videos, $personal, $name); // phpcs:ignore WordPress.Security.EscapeOutput ?>
        </div>

        <?php if ($links) : ?>
          <aside class="fides-cx-learn fides-cx-learn--inline" aria-labelledby="fides-cx-links-title">
            <h3 class="fides-cx-learn__title" id="fides-cx-links-title">Additional information</h3>
            <ul class="fides-cx-learn__list">
              <?php foreach ($links as $link) : ?>
                <li><?php echo self::external_link($link['url'], $link['label'], 'fides-cx-learn__link', Fides_Wallet_Design::sales_track_attrs($item, $link['type'])); // phpcs:ignore WordPress.Security.EscapeOutput ?></li>
              <?php endforeach; ?>
            </ul>
          </aside>
        <?php endif; ?>
      </section>

      <?php echo Fides_Wallet_EUDI_Registry::section_html($item); // phpcs:ignore WordPress.Security.EscapeOutput ?>

      <?php echo self::eudi_html($tracker); // phpcs:ignore WordPress.Security.EscapeOutput ?>

      <?php if ($use_cases) : ?>
      <section class="fides-cx-section" id="use-cases" aria-labelledby="use-cases-title">
        <h2 class="fides-cx-h2 fides-cx-h2--sub" id="use-cases-title"><span>Use cases</span> <span aria-hidden="true">·</span> <span data-no-translation><?php echo esc_html((string) count($use_cases)); ?></span></h2>
        <p class="fides-cx-muted fides-cx-lede">Use cases in the FIDES catalog that name this wallet.</p>
        <ul class="fides-cx-wallets" data-cx-wallets>
          <?php foreach ($use_cases as $use_case) : ?>
            <li><?php echo self::use_case_row($use_case); // phpcs:ignore WordPress.Security.EscapeOutput ?></li>
          <?php endforeach; ?>
        </ul>
        <?php if (count($use_cases) > 2) : ?>
          <button type="button" class="fides-cx-wallets-more" data-cx-wallets-more hidden aria-expanded="false">
            <span data-cx-wallets-more-label>View all&nbsp;<span data-no-translation><?php echo esc_html((string) count($use_cases)); ?></span>&nbsp;use cases&nbsp;<span aria-hidden="true">→</span></span>
            <span data-cx-wallets-less-label hidden>View less</span>
          </button>
        <?php endif; ?>
      </section>
      <?php elseif (Fides_Wallet_Design::use_cases_available()) : ?>
      <section class="fides-cx-section" id="use-cases" aria-labelledby="use-cases-title">
        <h2 class="fides-cx-h2" id="use-cases-title">Use cases</h2>
        <p class="fides-cx-wallets-empty">No use cases have been linked to this wallet yet.</p>
      </section>
      <?php else : ?>
      <section class="fides-cx-section" id="use-cases" aria-labelledby="use-cases-title">
        <h2 class="fides-cx-h2" id="use-cases-title">Use cases</h2>
        <p class="fides-cx-wallets-empty">Use cases could not be loaded.</p>
      </section>
      <?php endif; ?>

      <section class="fides-cx-section" id="learn-more" aria-labelledby="fides-cx-learn-title">
        <?php echo Fides_Wallet_Design::learn_block(false); // phpcs:ignore WordPress.Security.EscapeOutput ?>
      </section>

      <section class="fides-cx-section" id="specifications" aria-labelledby="specifications-title">
        <h2 class="fides-cx-h2" id="specifications-title">Specifications</h2>
        <div class="fides-cx-specs">
          <?php echo self::specs_html($item, $personal); // phpcs:ignore WordPress.Security.EscapeOutput ?>
        </div>
      </section>

      <?php if ($recog) : ?>
      <section class="fides-cx-section" id="recognitions" aria-labelledby="recognitions-title">
        <h2 class="fides-cx-h2" id="recognitions-title">Recognitions</h2>
        <?php foreach ($recog as $label => $rows) : ?>
          <h3 class="fides-cx-integration__title"><?php echo esc_html($label); ?></h3>
          <ul class="fides-cx-learn__list fides-cx-recognitions">
            <?php foreach ($rows as $row) : ?>
              <li><?php echo $row['url'] !== '' ? self::external_link($row['url'], $row['title'], 'fides-cx-learn__link') : '<span>' . esc_html($row['title']) . '</span>'; // phpcs:ignore WordPress.Security.EscapeOutput ?></li>
            <?php endforeach; ?>
          </ul>
        <?php endforeach; ?>
      </section>
      <?php endif; ?>

      <?php $updated = Fides_Wallet_Design::updated_date($item); ?>
      <?php if ($updated !== '') : ?>
        <p class="fides-cx-updated"><span>Last updated</span> <time datetime="<?php echo esc_attr(gmdate('Y-m-d', Fides_Wallet_Design::updated_ts($item))); ?>" data-no-translation><?php echo esc_html($updated); ?></time></p>
      <?php endif; ?>
    </div>
    <?php echo Fides_DS_Glossary::templates(); // phpcs:ignore WordPress.Security.EscapeOutput ?>
  </div>
</div>
        <?php
        return (string) ob_get_clean();
    }

    /** Listing tier with its explanation; shown only while the tier UI is on. Records without an explicit Pro tier are Community. */
    private static function tier_html(array $item, string $class): string {
        if (! Fides_Wallet_Design::tier_ui_enabled()) {
            return '';
        }
        $official = Fides_Wallet_Design::is_official($item);
        $label    = $official ? 'Official Listing' : 'Community Listing';
        $text     = $official
            ? 'The provider manages this listing and keeps it up to date.'
            : 'The FIDES community contributed this listing from public sources. The provider has not claimed it yet, so some details may be missing or out of date.';
        $info = class_exists('Fides_DS_Glossary')
            ? self::info_html($label, 'listing-tier-' . ($official ? 'official' : 'community'), array('description' => $text), 'What does ' . $label . ' mean?')
            : '';
        return '<p class="fides-cx-tier fides-cx-tier--' . ($official ? 'official' : 'community') . ($class !== '' ? ' ' . $class : '') . '">'
            . '<span class="fides-cx-tier__badge">' . esc_html($label) . '</span>' . $info . '</p>';
    }

    private static function share_html(string $page_url): string {
        $shared   = add_query_arg(array('utm_source' => 'linkedin', 'utm_medium' => 'social', 'utm_campaign' => 'wallet_share'), $page_url);
        $linkedin = 'https://www.linkedin.com/sharing/share-offsite/?url=' . rawurlencode($shared);
        return '<div class="fides-cx-share" data-cx-share>'
            . '<button type="button" class="fides-cx-share__btn" aria-haspopup="menu" aria-expanded="false" aria-controls="fides-cx-share-menu" data-cx-share-url="' . esc_url($page_url) . '">'
            . self::ICON_SHARE
            . '<span class="fides-ds-visually-hidden">Share</span></button>'
            . '<div class="fides-cx-share__menu" id="fides-cx-share-menu" role="menu" hidden>'
            . '<p class="fides-cx-share__title">Share this wallet</p>'
            . '<a class="fides-cx-share__option" role="menuitem" href="' . esc_url($linkedin) . '" target="_blank" rel="noopener noreferrer">' . self::ICON_LINKEDIN . '<span>Share on LinkedIn</span></a>'
            . '<button type="button" class="fides-cx-share__option" role="menuitem" data-cx-share-copy data-cx-share-copy-label="Copy link">' . self::ICON_LINK . '<span data-cx-share-copy-text>Copy link</span></button>'
            . '</div></div>';
    }

    /** Like control on the shared ratings endpoint; the state and count are filled in by the shell script. */
    private static function likes_html(string $id, int $likes, string $page_url): string {
        $count = '<span class="fides-cx-likes__count"><span aria-hidden="true" data-cx-like-star>☆</span> <span data-no-translation data-cx-like-count>'
            . esc_html((string) $likes) . '</span> <span data-cx-like-word>' . ($likes === 1 ? 'like' : 'likes') . '</span></span>';
        $html  = '<div class="fides-cx-likes" data-cx-like="' . esc_attr($id) . '" data-cx-like-type="wallet">';
        if (is_user_logged_in()) {
            $html .= '<button type="button" class="fides-cx-like" aria-pressed="false" data-cx-like-toggle>' . $count
                . '<span class="fides-ds-visually-hidden"> Like this wallet</span></button>';
        } else {
            $html .= $count . '<a class="fides-cx-likes__note" href="' . esc_url(wp_login_url($page_url)) . '">Sign in to like</a>';
        }
        $html .= '<template data-cx-like-parts><span data-part="one">like</span><span data-part="many">likes</span>'
            . '<span data-part="error">Your like could not be saved. Please try again.</span></template>'
            . '<p class="fides-cx-likes__status fides-ds-visually-hidden" role="status" data-cx-like-status></p></div>';
        return $html;
    }

    /**
     * Personal: App Store / Google Play as store badges (modal style); web wallet as a FIDES button.
     * Business: product page, documentation and web wallet as FIDES buttons.
     * No control for a destination the record does not have.
     */
    private static function actions_html(array $item, bool $personal): string {
        $parts = array();
        if ($personal) {
            foreach (Fides_Wallet_Design::app_buttons($item) as $button) {
                if ($button['kind'] === 'ios' || $button['kind'] === 'android') {
                    $parts[] = self::store_badge_html($item, $button);
                    continue;
                }
                $parts[] = self::action_btn_html(
                    $item,
                    $button['strong'] === 'web wallet' ? 'Open web wallet' : $button['strong'],
                    $button['url'],
                    $button['type'],
                    self::ICON_GLOBE,
                    empty($parts)
                );
            }
        } else {
            $site = Fides_Wallet_Design::http_url($item['website'] ?? '');
            if ($site !== '') {
                $parts[] = self::action_btn_html($item, 'Visit product page', $site, 'product', self::ICON_GLOBE, empty($parts));
            }
            $docs = Fides_Wallet_Design::http_url($item['documentation'] ?? '');
            if ($docs !== '') {
                $parts[] = self::action_btn_html($item, 'View documentation', $docs, 'documentation', self::ICON_BOOK, empty($parts));
            }
            foreach (Fides_Wallet_Design::app_buttons($item) as $button) {
                if ($button['kind'] === 'web') {
                    $parts[] = self::action_btn_html($item, 'Open web wallet', $button['url'], $button['type'], self::ICON_GLOBE, empty($parts));
                }
            }
        }
        return $parts !== array() ? '<p class="fides-cx-hero__actions">' . implode('', $parts) . '</p>' : '';
    }

    /**
     * Recognisable store badge (black App Store / green Google Play), matching the classic catalog modal.
     *
     * @param array{kind:string,small:string,strong:string,url:string,type:string} $button
     */
    private static function store_badge_html(array $item, array $button): string {
        $kind  = $button['kind'] === 'android' ? 'android' : 'ios';
        $icon  = $kind === 'android' ? self::ICON_PLAY : self::ICON_APPLE;
        $aria  = trim($button['small'] . ' ' . $button['strong']);
        return '<a class="fides-cx-store-btn fides-cx-store-btn--' . esc_attr($kind) . '" href="' . esc_url(Fides_Wallet_Design::outbound_url($button['url'])) . '"'
            . Fides_Wallet_Design::sales_track_attrs($item, $button['type'])
            . ' rel="noopener" target="_blank" aria-label="' . esc_attr($aria) . '">'
            . $icon
            . '<span><small>' . esc_html($button['small']) . '</small><strong>' . esc_html($button['strong']) . '</strong></span>'
            . '<span class="fides-ds-visually-hidden"> (opens in a new tab)</span></a>';
    }

    private static function action_btn_html(array $item, string $label, string $url, string $type, string $icon, bool $primary): string {
        $class = 'fides-cx-btn ' . ($primary ? 'fides-cx-btn--primary' : 'fides-cx-btn--outline');
        return '<a class="' . esc_attr($class) . '" href="' . esc_url(Fides_Wallet_Design::outbound_url($url)) . '"'
            . Fides_Wallet_Design::sales_track_attrs($item, $type)
            . ' rel="noopener" target="_blank">'
            . $icon
            . '<span class="fides-cx-btn__label">' . esc_html($label) . ' <span aria-hidden="true">↗</span></span>'
            . '<span class="fides-ds-visually-hidden"> (opens in a new tab)</span></a>';
    }

    // ---------- Specifications ----------

    private static function yes(string $label): string {
        return '<span class="fides-cx-mark fides-cx-mark--yes"><span aria-hidden="true">✓</span> <span>' . esc_html($label) . '</span></span>';
    }

    private static function no(): string {
        return '<span class="fides-cx-mark fides-cx-mark--no">No</span>';
    }

    /** ✓ Yes for true, "No" for an explicit false, '' (shown as "Not provided") otherwise. */
    private static function boolean($value): string {
        if ($value === true) {
            return self::yes('Yes');
        }
        return $value === false ? self::no() : '';
    }

    /** @param list<string> $caps */
    private static function capability_checks(array $caps): string {
        $html = '<ul class="fides-cx-checks fides-cx-checks--full">';
        foreach (array('holder' => 'Holder', 'issuer' => 'Issuer', 'verifier' => 'Verifier') as $value => $label) {
            $on    = in_array($value, $caps, true);
            $html .= '<li class="' . ($on ? 'is-provided' : 'is-empty') . '"><span class="fides-cx-checks__box" aria-hidden="true">' . ($on ? '✓' : '') . '</span>'
                . '<span>' . esc_html($label) . '</span><span class="fides-ds-visually-hidden">' . ($on ? ' (provided)' : ' (not provided)') . '</span></li>';
        }
        return $html . '</ul>';
    }

    /** Values with a vocabulary definition become glossary buttons; others plain text. @param list<array{raw:string,label:string}> $values */
    private static function values_html(array $values, string $group): string {
        $out = array();
        foreach ($values as $value) {
            // Interop profile names link to the comparison when the Interop Profiles plugin knows them.
            $linked = '';
            if ($group === 'interopProfile' && function_exists('fides_interop_profile_value_html')) {
                $match  = Fides_Wallet_Design::vocabulary_entry($group, $value['raw']);
                $linked = fides_interop_profile_value_html($value['raw'], $value['label'], (string) ($match['key'] ?? ''), (array) ($match['entry'] ?? array()));
            }
            $out[] = $linked !== '' ? $linked : Fides_Wallet_Design::term_html($group, $value['raw'], $value['label']);
        }
        return implode(', ', $out);
    }

    /** @param list<string> $raw @return list<array{raw:string,label:string}> */
    private static function plain(array $raw): array {
        return array_map(static function (string $value): array {
            return array('raw' => $value, 'label' => $value);
        }, $raw);
    }

    /** Specification groups; every row is shown, "Not provided" for a value the record does not give. */
    private static function specs_html(array $item, bool $personal): string {
        $repo      = Fides_Wallet_Design::http_url($item['repository'] ?? '');
        $provider  = Fides_Wallet_Design::provider_name($item);
        $org_url   = $provider !== '' ? Fides_Wallet_Design::organization_url($item) : '';
        $license   = Fides_Wallet_Design::license_label($item);
        $open      = $item['openSource'] ?? null;
        $platforms = Fides_Wallet_Design::platforms($item);
        $standards = Fides_Wallet_Design::standards($item);
        $features  = Fides_Wallet_Design::strings($item['features'] ?? array());
        $pricing   = trim((string) ($item['pricing'] ?? ''));
        $eidas     = Fides_Wallet_Design::eidas_selected($item);

        $product = array(
            'Provider' => $provider !== '' ? ($org_url !== '' ? '<a href="' . esc_url($org_url) . '">' . esc_html($provider) . '</a>' : esc_html($provider)) : '',
            'Country'  => esc_html(Fides_Wallet_Design::country_label(Fides_Wallet_Design::country_code($item))),
            'Status'   => esc_html(Fides_Wallet_Design::status_label($item)),
        );
        // Platforms belong on personal wallets (apps). Business wallets use deployment model instead;
        // the add/update form already hides Platforms for organizational type.
        if ($personal) {
            $product['Platforms'] = esc_html(implode(', ', $platforms));
        } else {
            $product['Deployment model'] = esc_html(Fides_Wallet_Design::deployment_label($item));
            $product['SLA available']    = self::boolean($item['slaAvailable'] ?? null);
        }
        $product[ self::term('Open source', 'openSource') ] = self::boolean($open);
        $product['License']                                  = esc_html($license);
        $product['Repository']                               = $repo !== '' ? self::external_link($repo, (string) preg_replace('~^https?://(www\.)?~i', '', $repo), '', Fides_Wallet_Design::sales_track_attrs($item, 'code_repository')) : '';

        // Order: Product | Formats; Keys | (Standards + Pricing stacked); eIDAS full width.
        $groups = array(
            array('Product information', $product, 'product'),
            array('Formats and protocols', array(
                self::term('Credential formats', 'vcFormat')                 => self::values_html(Fides_Wallet_Design::credential_formats($item), 'vcFormat'),
                self::term('Issuance protocols', 'issuanceProtocol')         => self::values_html(self::plain(Fides_Wallet_Design::issuance_protocols($item)), 'issuanceProtocol'),
                self::term('Presentation protocols', 'presentationProtocol') => self::values_html(self::plain(Fides_Wallet_Design::presentation_protocols($item)), 'presentationProtocol'),
                self::term('Interoperability profiles', 'interopProfile')    => self::values_html(self::plain(Fides_Wallet_Design::strings($item['interoperabilityProfiles'] ?? array())), 'interopProfile'),
            ), 'formats'),
            array('Keys and identifiers', array(
                self::term('Identifiers', 'identifiers')                    => self::values_html(self::plain(Fides_Wallet_Design::identifiers($item)), 'identifiers'),
                self::term('Key storage', 'keyStorage')                     => self::values_html(self::plain(Fides_Wallet_Design::strings($item['keyStorage'] ?? array())), 'keyStorage'),
                self::term('Signing algorithms', 'signingAlgorithm')        => self::values_html(self::plain(Fides_Wallet_Design::signing_algorithms($item)), 'signingAlgorithm'),
                self::term('Credential status methods', 'credentialStatus') => self::values_html(self::plain(Fides_Wallet_Design::status_methods($item)), 'credentialStatus'),
            ), 'keys'),
        );

        $out = '';
        foreach ($groups as $group) {
            list($title, $rows, $col) = $group;
            $out .= self::spec_block($title, $rows, $col);
        }

        $standards_rows = array(
            'Standards' => esc_html(implode(', ', $standards)),
            // Inline list (same as Standards): a vertical list grows too tall for long feature sets.
            'Features'  => esc_html(implode(', ', $features)),
        );
        $price_body = $pricing !== '' ? esc_html($pricing) : '<span class="fides-cx-muted">' . esc_html(self::NOT_PROVIDED) . '</span>';
        $out       .= '<div class="fides-cx-spec-stack">'
            . self::spec_block('Standards and features', $standards_rows, 'standards')
            . '<section class="fides-cx-spec fides-cx-spec--pricing"><h3 class="fides-cx-spec__title">Pricing</h3><p class="fides-cx-spec__prose">' . $price_body . '</p></section>'
            . '</div>';

        // Full eIDAS matrix always: short abbreviations with hover/glossary for the full name (Paper).
        $selected = array_fill_keys($eidas, true);
        $out     .= '<section class="fides-cx-spec fides-cx-spec--eidas"><h3 class="fides-cx-spec__title">' . self::term('eIDAS trust services', 'eidasTrustService') . '</h3><ul class="fides-cx-checks fides-cx-checks--eidas">';
        foreach (Fides_Wallet_Design::EIDAS_ORDER as $code) {
            $on    = isset($selected[ $code ]);
            $abbr  = Fides_Wallet_Design::EIDAS_ABBREVIATIONS[ $code ] ?? $code;
            $full  = Fides_Wallet_Design::EIDAS_LABELS[ $code ] ?? $code;
            $label = class_exists('Fides_DS_Glossary')
                ? Fides_DS_Glossary::term($abbr, 'eidas-' . $code, array('title' => $abbr, 'description' => $full))
                : '<abbr title="' . esc_attr($full) . '">' . esc_html($abbr) . '</abbr>';
            $out  .= '<li class="' . ($on ? 'is-provided' : 'is-empty') . '"><span class="fides-cx-checks__box" aria-hidden="true">' . ($on ? '✓' : '') . '</span>'
                . $label
                . '<span class="fides-ds-visually-hidden">: ' . esc_html($full) . ($on ? ' (provided)' : ' (not provided)') . '</span></li>';
        }
        $out .= '</ul></section>';
        return $out;
    }

    /** One specification card: title + label/value rows; empty values show "Not provided". */
    private static function spec_block(string $title, array $rows, string $col): string {
        $out = '<section class="fides-cx-spec fides-cx-spec--' . esc_attr($col) . '"><h3 class="fides-cx-spec__title">' . esc_html($title) . '</h3><dl class="fides-cx-spec__rows">';
        foreach ($rows as $label => $value) {
            $value = $value !== '' ? $value : '<span class="fides-cx-muted">' . esc_html(self::NOT_PROVIDED) . '</span>';
            $dt    = strpos((string) $label, '<') === 0 ? (string) $label : esc_html((string) $label);
            $out  .= '<div class="fides-cx-spec__row"><dt>' . $dt . '</dt><dd>' . $value . '</dd></div>';
        }
        return $out . '</dl></section>';
    }

    /**
     * EUDI landscape status (Paper): own section + tab for national wallets in the iGrant overlay.
     * Left meta panel (status pill, assurance, QTSP, tracker link); right column with landscape notes.
     */
    private static function eudi_html(?array $tracker): string {
        if ($tracker === null) {
            return '';
        }
        $status = trim((string) ($tracker['status'] ?? ''));
        $level  = trim((string) ($tracker['assuranceLevel'] ?? ''));
        $qtsp   = trim((string) ($tracker['qtspPartner'] ?? ''));
        $notes  = trim((string) ($tracker['notes'] ?? ''));
        $link   = Fides_Wallet_Design::http_url((string) ($tracker['trackerPageUrl'] ?? '')) ?: 'https://eudi-wallet-tracker.igrant.io/';
        $date   = trim((string) ($tracker['sourceLastUpdated'] ?? ''));
        $date_label = self::tracker_date_label($date);

        $meta = '';
        if ($status !== '') {
            $meta .= '<div class="fides-cx-eudi__field"><div class="fides-cx-eudi__label">Deployment status</div>'
                . '<span class="fides-cx-eudi__badge ' . esc_attr(self::eudi_status_badge_class($status)) . '">' . esc_html($status) . '</span></div>';
        }
        if ($level !== '') {
            $meta .= '<div class="fides-cx-eudi__field"><div class="fides-cx-eudi__label">Assurance level</div>'
                . '<div class="fides-cx-eudi__value">' . esc_html(ucfirst(strtolower($level))) . '</div></div>';
        }
        if ($qtsp !== '') {
            $meta .= '<div class="fides-cx-eudi__field"><div class="fides-cx-eudi__label">QTSP partner</div>'
                . '<div class="fides-cx-eudi__value">' . Fides_Wallet_Design::qtsp_partners_html($qtsp, 'fides-cx-eudi__org') . '</div></div>';
        }

        $notes_html = '';
        foreach (self::eudi_note_paragraphs($notes) as $paragraph) {
            $notes_html .= '<p>' . esc_html($paragraph) . '</p>';
        }
        if ($notes_html === '') {
            $notes_html = '<div class="fides-cx-eudi__label">Landscape notes</div><p class="fides-cx-muted">' . esc_html(self::NOT_PROVIDED) . '</p>';
        }
        $notes_html .= '<p class="fides-cx-eudi__source">' . self::external_link($link, 'iGrant EUDI Wallet Tracker', 'fides-cx-eudi__tracker');
        if ($date_label !== '') {
            $notes_html .= ' <span class="fides-cx-eudi__updated">Updated ' . esc_html($date_label) . '</span>';
        }
        $notes_html .= '</p>';

        return '<section class="fides-cx-section fides-cx-section--eudi" id="eudi-landscape" aria-labelledby="eudi-landscape-title">'
            . '<div class="fides-cx-eudi">'
            . '<div class="fides-cx-eudi__heading"><h2 class="fides-cx-h2" id="eudi-landscape-title">EUDI landscape</h2><span class="fides-cx-eudi__by">iGrant</span></div>'
            . '<div class="fides-cx-eudi__body">'
            . '<aside class="fides-cx-eudi__meta">' . $meta . '</aside>'
            . '<div class="fides-cx-eudi__notes">' . $notes_html . '</div>'
            . '</div></div></section>';
    }

    /** CSS modifier for the landscape status pill (same mapping as the catalog modal). */
    private static function eudi_status_badge_class(string $status): string {
        $map = array(
            'Production (EU Notified)'           => 'fides-cx-eudi__badge--prod-notified',
            'Production (EU Notification Pending)' => 'fides-cx-eudi__badge--prod-pending',
            'Public Pilot'                       => 'fides-cx-eudi__badge--public-pilot',
            'Closed Pilot / LSP'                 => 'fides-cx-eudi__badge--closed-pilot',
            'Planned for Production'             => 'fides-cx-eudi__badge--planned',
            'No plans'                           => 'fides-cx-eudi__badge--no-plans',
        );
        return $map[ $status ] ?? 'fides-cx-eudi__badge--unknown';
    }

    /** ISO date → "11 Dec 2026", the same short form as the registry check date. */
    private static function tracker_date_label(string $iso): string {
        if ($iso === '') {
            return '';
        }
        $ts = strtotime($iso . (preg_match('/^\d{4}-\d{2}-\d{2}$/', $iso) ? ' UTC' : ''));
        return $ts ? date_i18n('j M Y', $ts, true) : $iso;
    }

    /**
     * Split tracker notes into readable paragraphs. Prefer blank-line breaks; otherwise soft-split a long blob
     * at sentence boundaries (Paper shows three short paragraphs for Romania).
     *
     * @return list<string>
     */
    private static function eudi_note_paragraphs(string $notes): array {
        $parts = self::paragraphs($notes);
        if (count($parts) > 1) {
            return $parts;
        }
        if ($notes === '') {
            return array();
        }
        $sentences = preg_split('/(?<=[.!?])\s+/', $notes, -1, PREG_SPLIT_NO_EMPTY);
        if (! is_array($sentences) || count($sentences) < 2) {
            return array($notes);
        }
        $paras = array();
        $buf   = '';
        foreach ($sentences as $sentence) {
            $next = $buf === '' ? $sentence : $buf . ' ' . $sentence;
            if ($buf !== '' && strlen($next) > 320) {
                $paras[] = $buf;
                $buf     = $sentence;
            } else {
                $buf = $next;
            }
        }
        if ($buf !== '') {
            $paras[] = $buf;
        }
        return $paras;
    }

    // ---------- Relations ----------

    private static function use_case_row(array $use_case): string {
        $id      = (string) $use_case['id'];
        $title   = trim((string) ($use_case['title'] ?? '')) ?: $id;
        $owner   = trim((string) ($use_case['organizationName'] ?? ''));
        $image   = Fides_Wallet_Design::http_url((string) ($use_case['imageUrl'] ?? ''));
        if ($image === '' && ! empty($use_case['imageUrls']) && is_array($use_case['imageUrls'])) {
            foreach ($use_case['imageUrls'] as $candidate) {
                $image = Fides_Wallet_Design::http_url((string) $candidate);
                if ($image !== '') {
                    break;
                }
            }
        }
        $initial = $title !== '' ? mb_strtoupper(mb_substr($title, 0, 1)) : '?';
        $mark    = $image !== ''
            ? '<img src="' . esc_url($image) . '" alt="" loading="lazy" decoding="async" data-cx-logo><span class="fides-cx-logo-fallback" aria-hidden="true" hidden>' . esc_html($initial) . '</span>'
            : '<span class="fides-cx-logo-fallback" aria-hidden="true">' . esc_html($initial) . '</span>';
        $logo_class = 'fides-cx-wallet__logo' . ($image !== '' ? ' fides-cx-wallet__logo--media' : '');
        $likes = Fides_Wallet_Design::use_case_likes($id);
        $like  = class_exists('Fides_CX_Shell') ? Fides_CX_Shell::relation_likes($likes) : '';
        $url   = Fides_Wallet_Design::use_case_url($id);
        if ($url === '') {
            return '';
        }
        return '<a class="fides-cx-wallet fides-relation-card" href="' . esc_url($url) . '">'
            . '<span class="' . esc_attr($logo_class) . '">' . $mark . '</span>'
            . '<span class="fides-cx-wallet__text"><span class="fides-cx-wallet__name fides-relation-card__title">' . esc_html($title) . '</span>'
            . ($owner !== '' ? '<span class="fides-cx-wallet__provider">' . esc_html($owner) . '</span>' : '')
            . '</span>' . $like . '<span class="fides-cx-wallet__arrow fides-relation-card__arrow" aria-hidden="true">→</span></a>';
    }

    // ---------- Glossary ----------

    private static function term(string $label, string $key, ?array $entry = null): string {
        $entry = $entry ?? Fides_Wallet_Design::vocabulary_entry_for($key);
        $info  = self::info_html($label, $key, $entry);
        return $info === '' ? esc_html($label) : '<span class="fides-cx-termhead"><span>' . esc_html($label) . '</span>' . $info . '</span>';
    }

    /** The small (i) button alone; it opens the shared glossary dialog. '' without a description. */
    public static function info_html(string $label, string $key, array $entry, string $name = ''): string {
        if (! $entry || strpos(Fides_DS_Glossary::term($label, $key, $entry), '<button') !== 0) {
            return '';
        }
        $name = $name !== '' ? $name : 'Definition of ' . (strlen($label) > 1 && ctype_upper($label[1]) ? $label : lcfirst($label));
        return self::info_button(Fides_DS_Glossary::template_id($key), $name);
    }

    public static function info_button(string $template_id, string $name): string {
        return '<button type="button" class="fides-cx-info" data-fides-ds-term="' . esc_attr($template_id) . '" aria-haspopup="dialog" aria-label="' . esc_attr(Fides_Wallet_Design::translated($name)) . '">'
            . '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false"><circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M8 7v4.2M8 4.6v.1" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg></button>';
    }

    // ---------- Media ----------

    /**
     * Personal wallets: Paper “Description left, carousel right” — portrait phone frames for App Store-style
     * screenshots (no 16:9 letterboxing). Business wallets keep the shared 16:9 gallery + thumb strip.
     *
     * @param list<string>                $images
     * @param list<array<string, string>> $videos
     */
    /**
     * Personal: screenshots → phone carousel, with landscape images after them in the same carousel.
     * Only landscape images → 16:9 gallery.
     * Business: always 16:9 gallery.
     *
     * @param list<string>                $images
     * @param list<array<string, string>> $videos
     */
    private static function media_html(array $images, array $videos, bool $personal, string $wallet_name = ''): string {
        if (! $personal) {
            return self::gallery_media_html($images, $videos);
        }

        $phone  = array();
        $wide   = array();
        foreach ($images as $url) {
            if (self::image_is_wide($url)) {
                $wide[] = $url;
            } else {
                // Portrait, square-ish phone shots, or unknown (measure failed) → phone frame.
                $phone[] = $url;
            }
        }

        // Only landscape/marketing art (e.g. Sphereon store banner) → 16:9 gallery.
        if ($wide && ! $phone) {
            return self::gallery_media_html($wide, $videos);
        }

        // One carousel: screenshots first, landscape images after them.
        return self::phones_media_html(array_merge($phone, $wide), $videos, $wallet_name, $wide);
    }

    /**
     * Landscape / 16:9-style media gallery (business wallets, and personal when images are wide).
     *
     * @param list<string>                $images
     * @param list<array<string, string>> $videos
     */
    private static function gallery_media_html(array $images, array $videos): string {
        $items = Fides_DS_Gallery::items($images, $videos);
        $title = $items ? Fides_DS_Gallery::title(count($images), count($videos)) : 'Media';
        $tiles = '';
        foreach ($items as $index => $media) {
            $tiles .= '<li><a class="fides-ds-gallery__thumb fides-cx-tile" href="' . esc_url(Fides_Wallet_Design::outbound_url($media['url'])) . '" data-kind="' . esc_attr($media['kind']) . '"'
                . ' data-label="' . esc_attr($media['label']) . '" data-poster="' . esc_url($media['poster']) . '"'
                . ' data-embed="' . esc_url($media['embed']) . '" data-provider="' . esc_attr($media['provider']) . '"'
                . ($index === 0 ? ' aria-current="true"' : '') . '>'
                . '<span class="fides-ds-gallery__thumb-media">' . ($media['poster'] !== '' ? '<img src="' . esc_url($media['poster']) . '" alt="" loading="lazy" decoding="async">' : '') . '</span>'
                . '<span class="fides-ds-visually-hidden">Show ' . esc_html($media['label']) . '</span></a></li>';
        }
        for ($i = $items ? self::MEDIA_TILES : 0; $i < self::MEDIA_TILES; $i++) {
            $tiles .= '<li class="fides-cx-tile fides-cx-tile--empty" aria-hidden="true">' . self::ICON_IMAGE . '</li>';
        }
        $html = '<div class="fides-cx-media" role="group" aria-label="' . esc_attr($title) . '">';
        if ($items) {
            $html .= '<div class="fides-ds-gallery fides-cx-gallery" data-fides-ds-gallery>'
                . '<div class="fides-ds-gallery__stage" aria-live="polite">' . Fides_DS_Gallery::stage_html($items[0]) . '</div>';
        } else {
            $html .= '<div class="fides-cx-gallery"><div class="fides-cx-media__empty">' . self::ICON_IMAGE . '<p>No videos or images provided yet.</p></div>';
        }
        $list_label = $items ? ' aria-label="' . esc_attr($title) . '"' : ' aria-hidden="true"';
        return $html . '<ul class="fides-ds-gallery__strip fides-cx-tiles"' . $list_label . '>' . $tiles . '</ul></div></div>';
    }

    /**
     * True when the image is landscape enough to show as 16:9 (not a phone screenshot).
     * Phone shots are typically ~9:19 (ratio ≈ 0.46–0.56). Threshold 0.85 ≈ nearly square and wider.
     */
    private static function image_is_wide(string $url): bool {
        $ratio = self::image_aspect_ratio($url);
        return $ratio !== null && $ratio >= 0.85;
    }

    /** @return float|null width/height, or null when dimensions cannot be read */
    private static function image_aspect_ratio(string $url): ?float {
        if ($url === '') {
            return null;
        }
        $cache_key = 'fides_cx_img_ar_' . md5($url);
        if (function_exists('get_transient')) {
            $cached = get_transient($cache_key);
            if ($cached === '0') {
                return null;
            }
            if (is_string($cached) && is_numeric($cached)) {
                return (float) $cached;
            }
        }

        $size = null;
        if (function_exists('wp_getimagesize')) {
            $size = wp_getimagesize($url);
        }
        if (! is_array($size)) {
            // phpcs:ignore WordPress.PHP.NoSilencedErrors.Discouraged -- remote probe; failure is fine.
            $size = @getimagesize($url);
        }

        $ratio = null;
        if (is_array($size) && (int) $size[0] > 0 && (int) $size[1] > 0) {
            $ratio = (float) $size[0] / (float) $size[1];
        }

        if (function_exists('set_transient')) {
            set_transient($cache_key, $ratio === null ? '0' : (string) $ratio, WEEK_IN_SECONDS);
        }

        return $ratio;
    }

    /**
     * Portrait screenshot carousel for personal wallets (Paper iGrant layout).
     *
     * @param list<string>                $images
     * @param list<array<string, string>> $videos
     * @param list<string>                $wide   Images shown in a landscape frame instead of a phone frame.
     */
    private static function phones_media_html(array $images, array $videos, string $wallet_name, array $wide = array()): string {
        $title = 'Screenshots';
        // data-cx-aspect-check: JS corrects to 16:9 when server-side size probe failed but images are wide.
        $html  = '<div class="fides-cx-media fides-cx-media--phones" data-cx-aspect-check role="group" aria-label="' . esc_attr($title) . '">';
        if ($images) {
            $total = count($images);
            $slides = '';
            foreach ($images as $index => $url) {
                $n       = $index + 1;
                $is_wide = in_array($url, $wide, true);
                $noun    = $is_wide ? 'Image' : 'Screenshot';
                $alt     = $wallet_name !== ''
                    ? sprintf('%s %d of %d, %s', $noun, $n, $total, $wallet_name)
                    : sprintf('%s %d of %d', $noun, $n, $total);
                // The ratio sizes the landscape frame before the lazy image has loaded.
                $slides .= ($is_wide ? '<li class="is-wide" style="--cx-ratio:' . esc_attr((string) round((float) self::image_aspect_ratio($url), 4)) . '">' : '<li>')
                    . '<a class="fides-cx-phone" href="' . esc_url(Fides_Wallet_Design::outbound_url($url)) . '" rel="noopener" target="_blank">'
                    . '<img src="' . esc_url($url) . '" alt="' . esc_attr($alt) . '" loading="' . ($index < 3 ? 'eager' : 'lazy') . '" decoding="async">'
                    . '<span class="fides-ds-visually-hidden">Enlarge ' . esc_html(strtolower($noun) . ' ' . $n) . '</span>'
                    . '</a></li>';
            }
            $html .= '<div class="fides-cx-phones" data-cx-slider>'
                . '<ul class="fides-cx-slider__track fides-cx-phones__track" tabindex="0">' . $slides . '</ul>'
                . '<div class="fides-cx-slider__nav" data-cx-slider-nav hidden>'
                . '<button type="button" class="fides-cx-slider__btn" data-cx-slider-prev aria-label="Previous screenshots">‹</button>'
                . '<button type="button" class="fides-cx-slider__btn" data-cx-slider-next aria-label="Next screenshots">›</button>'
                . '</div></div>';
        } else {
            $html .= '<div class="fides-cx-phones fides-cx-phones--empty">'
                . '<div class="fides-cx-media__empty fides-cx-media__empty--phone">' . self::ICON_IMAGE . '<p>No screenshots provided yet.</p></div>'
                . '</div>';
        }

        if ($videos) {
            $first = $videos[0];
            $label = count($videos) === 1 ? 'Show video' : 'Show videos';
            // Open/close buttons share one slot below the media (same place + same style).
            $html .= '<div class="fides-cx-phones__video-wrap" data-cx-phones-video>'
                . '<div class="fides-cx-phones__video-stage" hidden>'
                . '<div class="fides-ds-gallery fides-cx-gallery" data-fides-ds-gallery>'
                . '<div class="fides-ds-gallery__stage" aria-live="polite">' . Fides_DS_Gallery::stage_html($first) . '</div>';
            if (count($videos) > 1) {
                $html .= '<ul class="fides-ds-gallery__strip fides-cx-tiles" aria-label="Videos">';
                foreach ($videos as $index => $media) {
                    $html .= '<li><a class="fides-ds-gallery__thumb fides-cx-tile" href="' . esc_url(Fides_Wallet_Design::outbound_url($media['url'])) . '" data-kind="video"'
                        . ' data-label="' . esc_attr($media['label']) . '" data-poster="' . esc_url($media['poster']) . '"'
                        . ' data-embed="' . esc_url($media['embed']) . '" data-provider="' . esc_attr($media['provider']) . '"'
                        . ($index === 0 ? ' aria-current="true"' : '') . '>'
                        . '<span class="fides-ds-gallery__thumb-media">' . ($media['poster'] !== '' ? '<img src="' . esc_url($media['poster']) . '" alt="" loading="lazy" decoding="async">' : '') . '</span>'
                        . '<span class="fides-ds-visually-hidden">Show ' . esc_html($media['label']) . '</span></a></li>';
                }
                $html .= '</ul>';
            }
            $html .= '</div></div>'
                . '<button type="button" class="fides-cx-phones__video-btn" data-cx-phones-video-open aria-expanded="false">'
                . '<span aria-hidden="true">▶</span> ' . esc_html($label) . '</button>'
                . '<button type="button" class="fides-cx-phones__video-btn" data-cx-phones-video-close hidden>Show screenshots</button>'
                . '</div>';
        }

        return $html . '</div>';
    }

    /** @return list<string> */
    private static function images(array $item): array {
        return array_values(array_unique(array_filter(array_map(static function ($url) {
            return is_string($url) ? Fides_DS_Gallery::http_url($url) : '';
        }, (array) ($item['media']['images'] ?? array())))));
    }

    /** @return list<array<string, string>> */
    private static function videos(array $item): array {
        $videos = array();
        foreach ((array) ($item['media']['videos'] ?? array()) as $row) {
            $url   = is_array($row) ? (string) ($row['url'] ?? '') : (string) $row;
            $video = Fides_DS_Gallery::video($url, is_array($row) ? (string) ($row['provider'] ?? '') : null);
            if ($video !== null && ! isset($videos[ $video['url'] ])) {
                $videos[ $video['url'] ] = $video;
            }
        }
        return array_values($videos);
    }

    private static function external_link(string $url, string $text, string $class = '', string $attrs = ''): string {
        return '<a' . ($class !== '' ? ' class="' . esc_attr($class) . '"' : '') . ' href="' . esc_url(Fides_Wallet_Design::outbound_url($url)) . '"' . $attrs . ' rel="noopener" target="_blank">'
            . esc_html($text) . '<span aria-hidden="true"> ↗</span><span class="fides-ds-visually-hidden"> (opens in a new tab)</span></a>';
    }

    /** @return list<string> */
    private static function paragraphs(string $text): array {
        $text = trim(str_replace("\r\n", "\n", $text));
        return $text === '' ? array() : array_values(array_filter(array_map('trim', preg_split('/\n\s*\n/', $text))));
    }

    /** @param list<string> $paragraphs */
    private static function paragraphs_html(array $paragraphs): string {
        $html = '';
        foreach ($paragraphs as $paragraph) {
            $html .= '<p>' . nl2br(esc_html($paragraph), false) . '</p>';
        }
        return $html;
    }
}
