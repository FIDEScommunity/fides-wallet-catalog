<?php
/**
 * Design-system data layer for wallets (design pilot, "cx" shell).
 *
 * Data, labels, filters, facets, sorting and URLs for the personal and business overview
 * ([fides_wallet_catalog design="pilot" type="personal|organizational"]) and the record page
 * ([fides_wallet_detail], served at /wallet/{id}/). Filter groups follow Paper (FIDES Catalogs&Details):
 * personal has Availability, Provider and Platform; business has Capabilities instead. Neither listing
 * uses Status, Type or Open source as sidebar filters.
 *
 * Every value comes from the record; nothing is inferred except the two derived personal facets
 * (availability and government provider), which use the same rules as wallet-catalog.js.
 *
 * Listing depth: every listing is treated as a full listing (all fields visible). The gating rules of the shared
 * modal stay available behind has_full_content(); the single switch is the filter fides_wallet_open_listing_fields
 * (default true), or the option "openListingFields" of the site's edit access.
 *
 * @package fides-wallet-catalog
 */

if (! defined('ABSPATH')) {
    exit;
}

final class Fides_Wallet_Design {

    public const STYLE_HANDLE  = 'fides-wallet-design';
    public const SCRIPT_HANDLE = 'fides-wallet-design';
    public const PAGE_SIZE     = 18;
    public const PAGE_PARAM    = 'catalog_page';
    public const DETAIL_PATH   = '/wallet/';
    public const CATALOG_REPOSITORY = 'https://github.com/FIDEScommunity/fides-wallet-catalog';

    /** Sort keys and labels of the listing script, in its order. */
    public const SORTS = array(
        'explore'     => 'Explore',
        'lastUpdated' => 'Last updated',
        'rating'      => 'Likes',
        'az'          => 'A-Z',
    );

    /**
     * Filter groups (URL parameter => definition), in the sidebar order of the listing script.
     * kind: "flags" = independent on/off options; "list" = OR within the group, AND between groups.
     * only: restricts a group to one wallet type.
     */
    public const GROUPS = array(
        // quick: flat checkboxes under “Quick filters” (Paper), not expandable groups.
        'added'        => array('label' => 'Added last 30 days', 'kind' => 'flags', 'vocab' => '', 'quick' => true),
        'eudi'         => array('label' => 'National EUDI wallets', 'kind' => 'flags', 'vocab' => 'EUDI Wallet', 'only' => 'personal', 'quick' => true),
        // European Commission registers (candidate / certified), separate from the iGrant national-wallet overlay.
        'eudiregistry' => array('label' => 'EUDI register', 'kind' => 'list', 'vocab' => '', 'only' => 'personal', 'quick' => true),
        'availability' => array('label' => 'Availability', 'kind' => 'list', 'vocab' => '', 'only' => 'personal'),
        'provider'     => array('label' => 'Provider', 'kind' => 'list', 'vocab' => '', 'only' => 'personal'),
        'platform'     => array('label' => 'Platform', 'kind' => 'list', 'vocab' => 'platform', 'only' => 'personal'),
        'capability'   => array('label' => 'Capabilities', 'kind' => 'list', 'vocab' => 'capabilities', 'only' => 'organizational'),
        'country'      => array('label' => 'Country', 'kind' => 'list', 'vocab' => 'country'),
        'interop'      => array('label' => 'Interop Profile', 'kind' => 'list', 'vocab' => 'interopProfile'),
        'vcformat'     => array('label' => 'VC format', 'kind' => 'list', 'vocab' => 'vcFormat'),
        'issuance'     => array('label' => 'Issuance Protocol', 'kind' => 'list', 'vocab' => 'issuanceProtocol'),
        'presentation' => array('label' => 'Presentation Protocol', 'kind' => 'list', 'vocab' => 'presentationProtocol'),
        'identifier'   => array('label' => 'Identifiers', 'kind' => 'list', 'vocab' => 'identifiers'),
        'keystorage'   => array('label' => 'Key Storage', 'kind' => 'list', 'vocab' => 'keyStorage'),
        'signing'      => array('label' => 'Signing Algorithm', 'kind' => 'list', 'vocab' => 'signingAlgorithm'),
        'status'       => array('label' => 'Credential Status', 'kind' => 'list', 'vocab' => 'credentialStatus'),
        'license'      => array('label' => 'License', 'kind' => 'list', 'vocab' => 'license'),
    );

    private const CREDENTIAL_FORMAT_ORDER = array(
        'sd_jwt_vc', 'mdoc', 'jwt_vc', 'vcdm_1_1', 'vcdm_2_0', 'anoncreds', 'idemix',
        'apple_wallet_pass', 'google_wallet_pass', 'acdc',
    );

    private const CREDENTIAL_FORMAT_LABELS = array(
        'sd_jwt_vc'          => 'SD-JWT VC',
        'mdoc'               => 'ISO mDoc',
        'jwt_vc'             => 'JWT VC',
        'vcdm_1_1'           => 'VCDM 1.1',
        'vcdm_2_0'           => 'VCDM 2.0',
        'anoncreds'          => 'AnonCreds',
        'idemix'             => 'Idemix',
        'apple_wallet_pass'  => 'Apple Wallet Pass',
        'google_wallet_pass' => 'Google Wallet Pass',
        'acdc'               => 'ACDC',
    );

    /** Option value => vocabulary key, per vocabulary group (WALLET_OPTION_TO_VOCAB). */
    private const OPTION_TO_VOCAB = array(
        'issuanceProtocol'     => array('DIDComm Issue Credential v2' => 'DIDComm v2', 'DIDComm Issue Credential v1' => 'DIDComm v1'),
        'presentationProtocol' => array('DIDComm Present Proof v2' => 'DIDComm v2', 'DIDComm Present Proof v1' => 'DIDComm v1'),
        'identifiers'          => array(
            'did:web' => 'didWeb', 'did:key' => 'didKey', 'did:jwk' => 'didJwk', 'did:peer' => 'didPeer',
            'did:ebsi' => 'didEbsi', 'did:webvh' => 'didWebvh',
        ),
        'keyStorage'           => array(
            'Secure Enclave (iOS)' => 'secureEnclaveIos', 'StrongBox (Android)' => 'strongboxAndroid',
            'Software' => 'softwareKeyStorage', 'HSM' => 'hsm', 'TEE' => 'tee',
        ),
        'signingAlgorithm'     => array('ES256' => 'ecdsaEs256', 'ECDSA ES256' => 'ecdsaEs256'),
        'credentialStatus'     => array(
            'JWT Validity' => 'jwtValidity', 'IETF Token Status List' => 'ietfTokenStatusList', 'PKI Cert Validity' => 'pkiCertValidity',
        ),
    );

    /**
     * Spelling variants in the data that mean the same thing. They are merged for filters and display only; the
     * catalog data is never rewritten.
     */
    private const IDENTIFIER_ALIASES = array('jwk' => 'did:jwk', 'x509' => 'x509');
    private const STATUS_ALIASES     = array(
        'token status list'                           => 'IETF Token Status List',
        'w3c verifiable credentials status list v2021' => 'StatusList2021',
        'bitstringstatuslist v1.0'                    => 'Bitstring Status List',
    );

    public const LICENSE_LABELS = array(
        'MIT' => 'MIT', 'Apache-2.0' => 'Apache-2.0', 'GPL-3.0-or-later' => 'GPL-3.0 or later',
        'AGPL-3.0-or-later' => 'AGPL-3.0 or later', 'LGPL-3.0-or-later' => 'LGPL-3.0 or later', 'EUPL-1.2' => 'EUPL-1.2',
        'MPL-2.0' => 'MPL-2.0', 'BSD-3-Clause' => 'BSD-3-Clause', 'ISC' => 'ISC',
        'proprietary' => 'Proprietary (closed source)', 'other' => 'Other',
    );

    public const STATUS_LABELS = array(
        'development' => 'In Development',
        'beta'        => 'Beta',
        'production'  => 'Production',
        'deprecated'  => 'Deprecated',
    );

    private const CAPABILITY_ORDER = array('holder', 'issuer', 'verifier');

    public const EIDAS_ORDER = array(
        'Q_CERT_ESIG', 'Q_CERT_ESEAL', 'Q_TIMESTAMP', 'Q_ERDS', 'Q_WAC', 'Q_EARCH', 'Q_VC', 'Q_PRES',
        'Q_PRES_ESEAL', 'Q_PRES_ESIG', 'Q_VAL_ESEAL', 'Q_VAL_ESIG', 'Q_REM_MANAGE_Q_SEAL_CD',
        'Q_REM_MANAGE_Q_SIG_CD', 'QEAA',
    );

    public const EIDAS_ABBREVIATIONS = array(
        'Q_CERT_ESIG' => 'QESig', 'Q_CERT_ESEAL' => 'QESeal', 'Q_TIMESTAMP' => 'QTimestamp', 'Q_ERDS' => 'QERDS',
        'Q_WAC' => 'QWAC', 'Q_EARCH' => 'QEArch', 'Q_VC' => 'QVal', 'Q_PRES' => 'QPres', 'Q_PRES_ESEAL' => 'QPresSeal',
        'Q_PRES_ESIG' => 'QPresSig', 'Q_VAL_ESEAL' => 'QValSeal', 'Q_VAL_ESIG' => 'QValSig',
        'Q_REM_MANAGE_Q_SEAL_CD' => 'QRemSeal', 'Q_REM_MANAGE_Q_SIG_CD' => 'QRemSig', 'QEAA' => 'QEAA',
    );

    public const EIDAS_LABELS = array(
        'Q_CERT_ESIG' => 'Qualified electronic signature certificate',
        'Q_CERT_ESEAL' => 'Qualified electronic seal certificate',
        'Q_TIMESTAMP' => 'Qualified timestamp',
        'Q_ERDS' => 'Qualified electronic registered delivery service',
        'Q_WAC' => 'Qualified website authentication certificate',
        'Q_EARCH' => 'Qualified electronic archiving',
        'Q_VC' => 'Qualified validation service',
        'Q_PRES' => 'Qualified preservation service',
        'Q_PRES_ESEAL' => 'Qualified preservation service for electronic seals',
        'Q_PRES_ESIG' => 'Qualified preservation service for electronic signatures',
        'Q_VAL_ESEAL' => 'Qualified validation service for electronic seals',
        'Q_VAL_ESIG' => 'Qualified validation service for electronic signatures',
        'Q_REM_MANAGE_Q_SEAL_CD' => 'Qualified management of remote seal creation devices',
        'Q_REM_MANAGE_Q_SIG_CD' => 'Qualified management of remote signature creation devices',
        'QEAA' => 'Qualified electronic attestation of attributes',
    );

    private const OPTION_LABELS = array(
        'added'        => array('30' => 'Added last 30 days'),
        'eudi'         => array('national' => 'National EUDI wallets'),
        'eudiregistry' => array('candidate' => 'EUDI Candidate', 'certified' => 'EUDI Certified'),
        'availability' => array('available' => 'Publicly available', 'development' => 'Not publicly available'),
        'provider'     => array('government' => 'Government', 'private' => 'Non-government'),
        'license'      => array('open' => 'Open Source', 'proprietary' => 'Proprietary'),
        'capability'   => array('holder' => 'Holder', 'issuer' => 'Issuer', 'verifier' => 'Verifier'),
    );

    private const GOVERNMENT_KEYWORDS = array(
        'government', 'federal', 'ministry', 'state-owned', 'state owned', 'logius', 'agency', 'national eudi',
        'eudi wallet', 'public sector', 'republic', 'régimen', 'gobierno', 'gouvernement', 'regierung',
    );

    /** @var list<array<string, mixed>>|null */
    private static ?array $items = null;
    /** @var array<string, int>|null */
    private static ?array $likes = null;
    /** @var array<string, array<string, mixed>>|null */
    private static ?array $vocabulary = null;
    /** @var array<string, list<array<string, mixed>>>|null */
    private static ?array $use_cases = null;
    /** True only after the use case source returned a readable catalog. */
    private static bool $use_cases_available = false;
    /** @var array<string, int>|null */
    private static ?array $use_case_likes = null;
    private static string $scope = '';

    public static function bootstrap(): void {
        add_action('wp_enqueue_scripts', array(__CLASS__, 'register_assets'), 24);
        add_action('wp_enqueue_scripts', array(__CLASS__, 'enqueue_for_current_post'), 25);
        add_action('template_redirect', array(__CLASS__, 'redirect_to_detail_route'), 5);
        add_filter('get_canonical_url', array(__CLASS__, 'filter_canonical'), 20, 2);
        add_filter('document_title_parts', array(__CLASS__, 'filter_title_parts'), 20);
        add_filter('pre_get_document_title', array(__CLASS__, 'filter_document_title'), 30);
        add_filter('wp_robots', array(__CLASS__, 'filter_robots'), 20);
        add_filter('wpseo_canonical', array(__CLASS__, 'filter_yoast_overview_url'), 100);
        add_filter('wpseo_opengraph_url', array(__CLASS__, 'filter_yoast_overview_url'), 100);
        add_action('wp_head', array(__CLASS__, 'render_og_locale'), 100);
    }

    public static function flush_cache(): void {
        self::$items      = null;
        self::$likes      = null;
        self::$vocabulary = null;
        self::$use_cases  = null;
        self::$use_cases_available = false;
        self::$use_case_likes = null;
        self::$scope      = '';
    }

    /** True when the shared design system is loaded (tiles with the DS and cx classes). */
    public static function available(): bool {
        return class_exists('Fides_DS_Detail_Top') && class_exists('Fides_DS_Gallery') && class_exists('Fides_CX_Shell');
    }

    // ---------- Assets ----------

    public static function register_assets(): void {
        $css = FIDES_WALLET_CATALOG_PATH . 'assets/wallet-design.css';
        $js  = FIDES_WALLET_CATALOG_PATH . 'assets/wallet-design.js';
        if (class_exists('Fides_CX_Shell')) {
            Fides_CX_Shell::register();
        }
        $style_deps  = wp_style_is('fides-cx-shell', 'registered') ? array('fides-cx-shell') : array();
        $script_deps = wp_script_is('fides-cx-shell', 'registered') ? array('fides-cx-shell') : array();
        wp_register_style(self::STYLE_HANDLE, FIDES_WALLET_CATALOG_URL . 'assets/wallet-design.css', $style_deps, file_exists($css) ? (string) filemtime($css) : FIDES_WALLET_CATALOG_VERSION);
        wp_register_script(self::SCRIPT_HANDLE, FIDES_WALLET_CATALOG_URL . 'assets/wallet-design.js', $script_deps, file_exists($js) ? (string) filemtime($js) : FIDES_WALLET_CATALOG_VERSION, true);
    }

    public static function enqueue_for_current_post(): void {
        if (! is_singular()) {
            return;
        }
        $post = get_post();
        if ($post instanceof WP_Post && self::is_pilot_content((string) $post->post_content)) {
            self::enqueue();
        }
    }

    public static function is_pilot_content(string $content): bool {
        return has_shortcode($content, 'fides_wallet_detail') || (has_shortcode($content, 'fides_wallet_catalog') && strpos($content, 'design="pilot"') !== false);
    }

    public static function enqueue(): void {
        if (! wp_style_is(self::STYLE_HANDLE, 'registered')) {
            self::register_assets();
        }
        wp_enqueue_style('fides-design-system');
        wp_enqueue_script('fides-design-system');
        if (class_exists('Fides_CX_Shell')) {
            Fides_CX_Shell::enqueue();
        }
        wp_enqueue_style(self::STYLE_HANDLE);
        wp_enqueue_script(self::SCRIPT_HANDLE);
    }

    // ---------- Record route, canonical, title, robots ----------

    /** Page ID of the pilot record page ([fides_wallet_detail] on a design pilot page), 0 when there is none. */
    public static function pilot_detail_page_id(): int {
        static $cached = null;
        if ($cached !== null) {
            return $cached;
        }
        $cached = 0;
        $filtered = apply_filters('fides_wallet_pilot_detail_page_id', null);
        if (is_int($filtered)) {
            $cached = $filtered;
            return $cached;
        }
        $posts = get_posts(array(
            'post_type'        => 'page',
            'post_status'      => 'publish',
            'posts_per_page'   => 20,
            's'                => 'fides_wallet_detail',
            'meta_key'         => '_fides_design_pilot',
            'meta_value'       => '1',
            'suppress_filters' => true,
        ));
        foreach ($posts as $post) {
            if ($post instanceof WP_Post && has_shortcode((string) $post->post_content, 'fides_wallet_detail')) {
                $cached = (int) $post->ID;
                break;
            }
        }
        return $cached;
    }

    /** Kept for callers of the former pilot (connector pages): the record page permalink, '' when there is none. */
    public static function pilot_detail_base(): string {
        $id = self::pilot_detail_page_id();
        return $id > 0 ? (string) get_permalink($id) : '';
    }

    public static function is_detail_route(): bool {
        $path = (string) wp_parse_url(isset($_SERVER['REQUEST_URI']) ? (string) wp_unslash($_SERVER['REQUEST_URI']) : '', PHP_URL_PATH);
        return (bool) preg_match('#(^|/)wallet/[^/]+/?$#', $path);
    }

    private static function on_detail_route(): bool {
        $page = self::pilot_detail_page_id();
        return $page > 0 && self::is_detail_route() && is_page() && (int) get_queried_object_id() === $page;
    }

    private static function routed_record(): ?array {
        if (! self::on_detail_route()) {
            return null;
        }
        $id = self::requested_id();
        return $id !== '' ? self::find($id) : null;
    }

    public static function filter_canonical($url, $post = null) {
        if (! self::on_detail_route()) {
            return self::with_overview_page($url);
        }
        $item = self::routed_record();
        return $item !== null ? self::detail_url((string) $item['id']) : '';
    }

    /** Yoast canonical and og:url of an overview follow the page number. */
    public static function filter_yoast_overview_url($url) {
        return self::on_detail_route() ? $url : self::with_overview_page($url);
    }

    /**
     * URL of an unfiltered follow-on overview page (?catalog_page=2), which is its own canonical. '' for page 1, for
     * filtered, searched or sorted URLs (they keep the plain overview) and on every other page. A page number past the
     * end shows the last page, so it points there.
     */
    public static function overview_paged_url(): string {
        if (! is_singular() || ! class_exists('Fides_CX_Shell')) {
            return '';
        }
        $post = get_post();
        if (! $post instanceof WP_Post
            || ! preg_match('/\[fides_wallet_catalog\b[^\]]*\bdesign="pilot"[^\]]*\]/', (string) $post->post_content, $tag)
        ) {
            return '';
        }
        $plain = (string) get_permalink($post);
        self::scope(preg_match('/\btype="organizational"/', $tag[0]) ? 'organizational' : 'personal');
        $total = count(self::filter_items(self::items_of_type(self::$scope), self::requested_state()));
        $url   = Fides_CX_Shell::overview_canonical_url($plain, 'catalog_page', (int) ceil($total / self::PAGE_SIZE));
        return $url === $plain ? '' : $url;
    }

    /** Swaps the plain address of the current page for its page number; a canonical an editor typed is left alone. */
    private static function with_overview_page($url) {
        $paged = self::overview_paged_url();
        if ($paged === '' || ! is_string($url) || $url === ''
            || untrailingslashit($url) !== untrailingslashit((string) get_permalink((int) get_queried_object_id()))) {
            return $url;
        }
        return $paged;
    }

    /** @param array<string, string> $parts */
    public static function filter_title_parts($parts) {
        if (! self::on_detail_route() || ! is_array($parts)) {
            return $parts;
        }
        $item           = self::routed_record();
        $parts['title'] = $item !== null
            ? (string) $item['name'] . ' - ' . self::translated(self::is_personal($item) ? 'Personal wallets' : 'Business wallets', 'Wallet catalog')
            : self::translated('Wallet not found');
        return $parts;
    }

    public static function filter_document_title($title) {
        if (! self::on_detail_route() || ! is_string($title) || $title === '') {
            return $title;
        }
        $item = self::routed_record();
        if ($item === null) {
            return $title;
        }
        $sep   = apply_filters('document_title_separator', '-');
        $parts = array((string) $item['name'], self::translated(self::is_personal($item) ? 'Personal wallets' : 'Business wallets', 'Wallet catalog'));
        $blog  = trim((string) get_bloginfo('name'));
        if ($blog !== '') {
            $parts[] = $blog;
        }
        return implode(' ' . $sep . ' ', $parts);
    }

    public static function filter_robots($robots) {
        if (! is_array($robots)) {
            return $robots;
        }
        if (self::on_detail_route() && self::routed_record() === null) {
            $robots['noindex'] = true;
        } elseif (is_singular() && ! self::on_detail_route() && class_exists('Fides_CX_Shell')) {
            $post = get_post();
            if ($post instanceof WP_Post && has_shortcode((string) $post->post_content, 'fides_wallet_catalog')) {
                $robots = Fides_CX_Shell::robots_for_overview($robots, self::is_pilot_content((string) $post->post_content));
            }
        }
        return $robots;
    }

    public static function render_og_locale(): void {
        if (defined('WPSEO_VERSION') || self::routed_record() === null) {
            return;
        }
        $locale = (string) get_locale();
        if (preg_match('/^[a-z]{2,3}_[A-Z]{2}$/', $locale)) {
            echo '<meta property="og:locale" content="' . esc_attr($locale) . "\" />\n";
        }
    }

    /**
     * One address per record, /wallet/{id}/:
     * - ?wallet={id} on a pilot page moves there (301), except on the submit and update form pages;
     * - an unknown id on /wallet/{id}/ answers 404 (also for old ?wallet= links).
     * Nothing happens while there is no pilot record page.
     */
    public static function redirect_to_detail_route(): void {
        if (is_admin() || wp_doing_ajax() || (defined('REST_REQUEST') && REST_REQUEST) || is_feed()) {
            return;
        }
        $detail_page = self::pilot_detail_page_id();
        if ($detail_page === 0) {
            return;
        }
        $post    = is_singular() ? get_post() : null;
        $content = $post instanceof WP_Post ? (string) $post->post_content : '';
        $is_detail = $post instanceof WP_Post && (int) $post->ID === $detail_page;
        // phpcs:ignore WordPress.Security.NonceVerification.Recommended
        if (! isset($_GET['wallet']) && ! $is_detail) {
            return;
        }
        $id = self::requested_id();
        if ($is_detail && self::is_detail_route()) {
            if ($id === '' || self::find($id) === null) {
                status_header(404);
                nocache_headers();
            }
            return;
        }
        if ($content !== '' && (has_shortcode($content, 'fides_wallet_update_form') || has_shortcode($content, 'fides_wallet_submit_form') || strpos($content, 'fides_wallet_catalog_update') !== false)) {
            return;
        }
        if (self::is_form_page($post)) {
            return;
        }
        // phpcs:ignore WordPress.Security.NonceVerification.Recommended
        $from_query = isset($_GET['wallet']);
        if (! $from_query) {
            $id = '';
        }
        if ($is_detail && $id === '' && preg_match('/\[fides_wallet_detail[^\]]*\bid="([^"]+)"/', $content, $m)) {
            $id = $m[1];
        }
        if ($id === '' || self::find($id) === null) {
            if ($from_query && $id !== '') {
                status_header(404);
                nocache_headers();
            }
            return;
        }
        wp_safe_redirect(self::detail_url($id), 301);
        exit;
    }

    /** The update/submit form pages read ?wallet= to preselect a record. */
    private static function is_form_page($post): bool {
        if (! $post instanceof WP_Post) {
            return false;
        }
        foreach (array('fides_wallet_catalog_update_form', 'fides_wallet_update_form', 'fides_wallet_submit_form', 'fides_wallet_catalog_submit_form') as $tag) {
            if (has_shortcode((string) $post->post_content, $tag)) {
                return true;
            }
        }
        return false;
    }

    // ---------- Data ----------

    /** All published wallets of both types from the shared catalog source (the listing's data). */
    public static function items(): array {
        if (self::$items !== null) {
            return self::$items;
        }
        $items = array();
        if (class_exists('Fides_Catalog_Source')) {
            $source = Fides_Catalog_Source::for('wallet');
            if ($source) {
                $items = $source->all();
            }
        }
        if (empty($items)) {
            $path  = FIDES_WALLET_CATALOG_PATH . 'data/aggregated.json';
            $data  = file_exists($path) ? json_decode((string) file_get_contents($path), true) : null;
            $items = is_array($data) && isset($data['wallets']) && is_array($data['wallets']) ? $data['wallets'] : array();
        }
        /** Filters the wallets used by the design views (tests inject fixtures). */
        $items       = apply_filters('fides_wallet_design_items', $items);
        self::$items = array_values(array_filter(is_array($items) ? $items : array(), static function ($item) {
            return is_array($item) && ! empty($item['id']) && ! empty($item['name']);
        }));
        return self::$items;
    }

    /** Wallets of one type ("personal" or "organizational"). */
    public static function items_of_type(string $type): array {
        return array_values(array_filter(self::items(), static function ($item) use ($type) {
            return strtolower((string) ($item['type'] ?? '')) === $type;
        }));
    }

    public static function find(string $id): ?array {
        $id = trim($id);
        if ($id === '') {
            return null;
        }
        foreach (self::items() as $item) {
            if ((string) $item['id'] === $id) {
                return $item;
            }
        }
        return null;
    }

    /** Requested record id: /wallet/{id}/ (query var) or ?wallet= (validated), else the fallback. */
    public static function requested_id(string $fallback = ''): string {
        $id = (string) get_query_var('wallet', '');
        // phpcs:ignore WordPress.Security.NonceVerification.Recommended
        if ($id === '' && isset($_GET['wallet']) && is_string($_GET['wallet'])) {
            $id = (string) wp_unslash($_GET['wallet']); // phpcs:ignore WordPress.Security.NonceVerification.Recommended
        }
        $id = trim(rawurldecode($id));
        if (preg_match('/^[A-Za-z0-9][A-Za-z0-9._~-]*$/', $id)) {
            return $id;
        }
        return trim($fallback);
    }

    public static function is_personal(array $wallet): bool {
        return strtolower((string) ($wallet['type'] ?? '')) === 'personal';
    }

    public static function likes(string $id): int {
        if (self::$likes === null) {
            self::$likes = array();
            if (class_exists('Fides_Catalog_Ratings') && method_exists('Fides_Catalog_Ratings', 'like_counts_for_ids')) {
                $counts      = Fides_Catalog_Ratings::like_counts_for_ids('wallet', array_map(static function ($item) {
                    return (string) $item['id'];
                }, self::items()));
                self::$likes = is_array($counts) ? array_map('intval', $counts) : array();
            }
        }
        return (int) (self::$likes[ $id ] ?? 0);
    }

    /** UI string in the current TranslatePress language (English when there is no translation). */
    public static function translated(string $text, string $source = ''): string {
        return class_exists('Fides_CX_Shell') ? Fides_CX_Shell::translated($text, $source) : $text;
    }

    // ---------- URLs ----------

    /** Root-relative addresses from shortcode attributes go through home_url(), so /nl/ stays on the Dutch site. */
    public static function local_url(string $url): string {
        $url = trim($url);
        return ($url !== '' && $url[0] === '/' && strpos($url, '//') !== 0) ? home_url($url) : $url;
    }

    /** Canonical record URL: /wallet/{id}/. */
    public static function detail_url(string $id, string $detail_base = ''): string {
        return self::share_url($id);
    }

    public static function share_url(string $id): string {
        $path = function_exists('fides_wallet_catalog_share_path') ? fides_wallet_catalog_share_path() : '/wallet/';
        return home_url(rtrim($path, '/') . '/' . rawurlencode($id) . '/');
    }

    public static function http_url($url): string {
        $url = is_string($url) ? trim($url) : '';
        return preg_match('#^https?://[^\s/]+#i', $url) ? $url : '';
    }

    /**
     * Outbound attribution, same rules as appendOutboundUtm() in the shared fides-catalog-ui.js: links to another host
     * get utm_source=fides.community, utm_medium=referral, utm_campaign=wallet_catalog; own and fides.community links and
     * links that already carry utm_source stay as they are. The filter fides_catalog_outbound_utm switches it off.
     */
    public static function outbound_url(string $url): string {
        if (! apply_filters('fides_catalog_outbound_utm', true, 'wallet')) {
            return $url;
        }
        $parts = wp_parse_url($url);
        if (! is_array($parts) || ! in_array(strtolower((string) ($parts['scheme'] ?? '')), array('http', 'https'), true) || empty($parts['host'])) {
            return $url;
        }
        $host = preg_replace('/^www\./', '', strtolower((string) $parts['host']));
        $own  = preg_replace('/^www\./', '', strtolower((string) wp_parse_url(home_url('/'), PHP_URL_HOST)));
        if ($host === $own || $host === 'fides.community' || substr($host, -16) === '.fides.community') {
            return $url;
        }
        parse_str((string) ($parts['query'] ?? ''), $query);
        if (array_key_exists('utm_source', $query)) {
            return $url;
        }
        return add_query_arg(array('utm_source' => 'fides.community', 'utm_medium' => 'referral', 'utm_campaign' => 'wallet_catalog'), $url);
    }

    /** Overview of the wallet's own type (Back and breadcrumb); the pilot page when one exists, else the live path. */
    public static function overview_url(string $type): string {
        static $cache = array();
        if (isset($cache[ $type ])) {
            return $cache[ $type ];
        }
        $default = home_url($type === 'organizational' ? fides_wallet_catalog_business_listing_path() : fides_wallet_catalog_personal_listing_path());
        $url     = $default;
        $posts   = get_posts(array(
            'post_type'        => 'page',
            'post_status'      => 'publish',
            'posts_per_page'   => 20,
            's'                => 'fides_wallet_catalog',
            'meta_key'         => '_fides_design_pilot',
            'meta_value'       => '1',
            'suppress_filters' => true,
        ));
        foreach ($posts as $post) {
            if ($post instanceof WP_Post && has_shortcode((string) $post->post_content, 'fides_wallet_catalog')
                && preg_match('/\[fides_wallet_catalog[^\]]*\btype="' . ($type === 'organizational' ? 'organizational' : 'personal') . '"/', (string) $post->post_content)) {
                $url = (string) get_permalink($post);
                break;
            }
        }
        $filtered = apply_filters('fides_wallet_overview_url', $url, $type);
        $cache[ $type ] = is_string($filtered) && $filtered !== '' ? $filtered : $url;
        return $cache[ $type ];
    }

    /** Submit form page: the first published page with [fides_wallet_submit_form], '' when this site has none. */
    public static function add_url(): string {
        static $cached = null;
        if ($cached !== null) {
            return $cached;
        }
        $cached = '';
        $posts  = get_posts(array('post_type' => 'page', 'post_status' => 'publish', 'posts_per_page' => 10, 's' => 'fides_wallet_submit_form', 'suppress_filters' => true));
        foreach ($posts as $post) {
            if ($post instanceof WP_Post && has_shortcode((string) $post->post_content, 'fides_wallet_submit_form')) {
                $cached = (string) get_permalink($post);
                break;
            }
        }
        return (string) apply_filters('fides_wallet_form_url', $cached, array('fides_wallet_submit_form'));
    }

    public static function update_form_url(): string {
        return class_exists('FIDES_Wallet_Catalog') ? self::form_url(FIDES_Wallet_Catalog::update_form_url(), array('fides_wallet_update_form', 'fides_wallet_catalog_update_form')) : '';
    }

    /**
     * A form link only when it leads to a form: a URL on this site must be a published page containing one of the
     * shortcodes. URLs on another host stay as configured.
     *
     * @param list<string> $shortcodes
     */
    public static function form_url(string $url, array $shortcodes): string {
        $url = trim($url);
        if ($url === '') {
            return '';
        }
        $host = (string) wp_parse_url($url, PHP_URL_HOST);
        $home = (string) wp_parse_url((string) get_option('home'), PHP_URL_HOST);
        if ($host !== '' && $home !== '' && strcasecmp($host, $home) !== 0) {
            return (string) apply_filters('fides_wallet_form_url', $url, $shortcodes);
        }
        $path      = trim((string) wp_parse_url($url, PHP_URL_PATH), '/');
        $home_path = trim((string) wp_parse_url((string) get_option('home'), PHP_URL_PATH), '/');
        if ($home_path !== '' && strpos($path . '/', $home_path . '/') === 0) {
            $path = trim(substr($path, strlen($home_path)), '/');
        }
        $page = $path !== '' ? get_page_by_path($path) : null;
        if (! $page instanceof WP_Post && preg_match('#^[a-z]{2}(?:_[A-Z]{2})?/(.+)$#', $path, $m)) {
            $page = get_page_by_path($m[1]);
        }
        $ok = false;
        if ($page instanceof WP_Post && $page->post_status === 'publish') {
            foreach ($shortcodes as $tag) {
                if (has_shortcode((string) $page->post_content, $tag)) {
                    $ok = true;
                    break;
                }
            }
        }
        return (string) apply_filters('fides_wallet_form_url', $ok ? $url : '', $shortcodes);
    }

    public static function update_url(array $wallet): string {
        if (! self::can_edit($wallet)) {
            return '';
        }
        $form = self::update_form_url();
        return $form !== '' ? add_query_arg('wallet', rawurlencode((string) $wallet['id']), $form) : '';
    }

    /** First Learn article for wallets; resolves the pilot Learn tree when present. */
    public static function learn_url(): string {
        foreach (array(
            'fides-design-pilot/learn/topics/the-big-picture/what-is-a-digital-wallet',
            'learn/topics/the-big-picture/what-is-a-digital-wallet',
        ) as $path) {
            $page = get_page_by_path($path);
            if ($page instanceof WP_Post) {
                return (string) get_permalink($page);
            }
        }
        return home_url('/learn/topics/the-big-picture/what-is-a-digital-wallet/');
    }

    /** Learn base ("…/learn") derived from learn_url(), so pilot and live paths both work. */
    public static function learn_base(): string {
        if (preg_match('#^(.*?/learn)(?:/|$)#', self::learn_url(), $match)) {
            return untrailingslashit($match[1]);
        }
        return untrailingslashit(home_url('/learn'));
    }

    /**
     * "Learn more" topics for the overview and the record page: [title, URL].
     *
     * @return list<array{0:string, 1:string}>
     */
    public static function learn_links(): array {
        $learn = self::learn_base();
        return array(
            array('What is a digital wallet?', self::learn_url()),
            array('How do wallets and services exchange information?', $learn . '/topics/technology/how-do-wallets-and-services-exchange-information/'),
            array('Business wallets: where to start', $learn . '/topics/for-businesses/business-wallets-where-to-start/'),
        );
    }

    /** Compact "Learn more" block (h2 on the overview, h3 inline on the record). */
    public static function learn_block(bool $inline = false): string {
        $tag   = $inline ? 'h3' : 'h2';
        $items = '';
        foreach (self::learn_links() as $link) {
            $items .= '<li><a class="fides-cx-learn__link" href="' . esc_url($link[1]) . '">' . esc_html($link[0]) . '</a></li>';
        }
        return '<aside class="fides-cx-learn' . ($inline ? ' fides-cx-learn--inline' : '') . '" aria-labelledby="fides-cx-learn-title">'
            . '<' . $tag . ' class="fides-cx-learn__title" id="fides-cx-learn-title">Learn more</' . $tag . '>'
            . '<ul class="fides-cx-learn__list">' . $items . '</ul></aside>';
    }

    public static function organization_catalog_url(): string {
        $candidates = array(
            (string) get_option('fides_wallet_organization_url', ''),
            (string) get_option('fides_wallet_catalog_organization_catalog_url', ''),
        );
        foreach ($candidates as $candidate) {
            $url = self::http_url($candidate);
            if ($url === '' || self::legacy_organization_catalog_url($url)) {
                continue;
            }
            return $url;
        }
        if (class_exists('Fides_DS_Site_Shell')) {
            $url = Fides_DS_Site_Shell::url('/organizations/');
            if ($url !== '') {
                return $url;
            }
        }
        return home_url('/organizations/');
    }

    /** The former catalog path redirects to /organizations/. */
    private static function legacy_organization_catalog_url(string $url): bool {
        $path = (string) wp_parse_url($url, PHP_URL_PATH);
        return untrailingslashit($path) === '/ecosystem-explorer/organization-catalog';
    }

    /** Organization profile URL when the provider is in the loaded organization catalog, else ''. */
    public static function organization_url(array $wallet): string {
        $org_id = self::org_id($wallet);
        if ($org_id === '' || self::organization_record($org_id) === null) {
            return '';
        }
        return self::organization_detail_url($org_id);
    }

    /** Organization page for an organization id, '' when the record is not in the loaded catalog. */
    public static function organization_url_by_id(string $org_id): string {
        return $org_id !== '' && self::organization_record($org_id) !== null ? self::organization_detail_url($org_id) : '';
    }

    /**
     * Organization record from the pilot design class when that class is loaded, otherwise from the
     * organization catalog source registered by the installed organization plugin. Null when the id is absent.
     *
     * @return array<string, mixed>|null
     */
    private static function organization_record(string $org_id): ?array {
        if (class_exists('Fides_Organization_Design') && method_exists('Fides_Organization_Design', 'find')) {
            $found = Fides_Organization_Design::find($org_id);
            return is_array($found) ? $found : null;
        }
        foreach (self::loaded_catalog_items('organization') ?? array() as $item) {
            if ((string) ($item['id'] ?? '') === $org_id) {
                return $item;
            }
        }
        return null;
    }

    /**
     * Pilot detail URL when the organization design class is loaded, otherwise the existing share route
     * /organization/{id}/ (org:credenco becomes /organization/org%3Acredenco/). Empty when the destination is not on this site.
     */
    private static function organization_detail_url(string $org_id): string {
        if (! preg_match('/^org:[^\s\/]+$/', $org_id)) {
            return '';
        }
        if (class_exists('Fides_Organization_Design') && method_exists('Fides_Organization_Design', 'detail_url')) {
            return self::same_site_url((string) Fides_Organization_Design::detail_url($org_id));
        }
        $path = function_exists('fides_org_catalog_share_path') ? fides_org_catalog_share_path() : '/organization/';
        return self::same_site_url(home_url(rtrim($path, '/') . '/' . rawurlencode($org_id) . '/'));
    }

    /** Absolute URL on this site, or '' when the destination is missing or points elsewhere. */
    private static function same_site_url(string $url): string {
        $url = trim($url);
        if ($url === '' || ! preg_match('#^https?://#i', $url)) {
            return '';
        }
        $host = strtolower((string) wp_parse_url($url, PHP_URL_HOST));
        $home = strtolower((string) wp_parse_url(home_url('/'), PHP_URL_HOST));
        return ($host !== '' && $home !== '' && $host === $home) ? $url : '';
    }

    /**
     * Items of a registered catalog source. Null when the type is not registered or no payload is available.
     * An empty list means the source answered and contains no items.
     *
     * @return list<array<string, mixed>>|null
     */
    private static function loaded_catalog_items(string $type): ?array {
        if (! class_exists('Fides_Catalog_Source')) {
            return null;
        }
        $source = Fides_Catalog_Source::for($type);
        if (! $source) {
            return null;
        }
        $items = $source->all();
        if (is_array($items) && $items !== array()) {
            return array_values(array_filter($items, 'is_array'));
        }
        if (method_exists($source, 'last_known_payload') && is_array($source->last_known_payload())) {
            return array();
        }
        return null;
    }

    /**
     * iGrant qtspPartner string → HTML with each known name linked to its organization listing.
     * Splits on commas / "and"; unmatched names stay plain text.
     */
    public static function qtsp_partners_html(string $raw, string $link_class = ''): string {
        $raw = trim($raw);
        if ($raw === '') {
            return '';
        }
        $parts = preg_split('/\s*(?:,|;|\band\b)\s*/i', $raw, -1, PREG_SPLIT_NO_EMPTY);
        if (! is_array($parts) || $parts === array()) {
            return esc_html($raw);
        }
        $bits = array();
        foreach ($parts as $part) {
            $name = trim((string) $part);
            if ($name === '') {
                continue;
            }
            $url = self::organization_url_for_name($name);
            $bits[] = $url !== ''
                ? '<a' . ($link_class !== '' ? ' class="' . esc_attr($link_class) . '"' : '') . ' href="' . esc_url($url) . '" data-no-translation>' . esc_html($name) . '</a>'
                : esc_html($name);
        }
        return implode(', ', $bits);
    }

    /** Organization detail URL by display / legal name (case-insensitive, punctuation-insensitive), else ''. */
    public static function organization_url_for_name(string $name): string {
        $org = self::organization_by_name($name);
        if ($org === null) {
            return '';
        }
        return self::organization_detail_url((string) ($org['id'] ?? ''));
    }

    /**
     * @return array<string, mixed>|null
     */
    public static function organization_by_name(string $name): ?array {
        $key = self::org_name_key($name);
        if ($key === '') {
            return null;
        }
        if (class_exists('Fides_Organization_Design') && method_exists('Fides_Organization_Design', 'items')) {
            $items = Fides_Organization_Design::items();
        } else {
            $items = self::loaded_catalog_items('organization');
        }
        if (! is_array($items)) {
            return null;
        }
        $exact = null;
        $legal = null;
        foreach ($items as $item) {
            if (! is_array($item)) {
                continue;
            }
            if (self::org_name_key((string) ($item['name'] ?? '')) === $key) {
                $exact = $item;
                break;
            }
            if ($legal === null && self::org_name_key((string) ($item['legalName'] ?? '')) === $key) {
                $legal = $item;
            }
        }
        return $exact ?? $legal;
    }

    /** Lowercase alphanumeric key for fuzzy org name matching (CERTSIGN ≈ certSIGN S.A.). */
    private static function org_name_key(string $name): string {
        return strtolower((string) preg_replace('/[^a-z0-9]+/i', '', $name));
    }

    // ---------- Access (mirrors fides-catalog-ui.js) ----------

    public static function tier_ui_enabled(): bool {
        return function_exists('fides_catalog_tier_ui_enabled') && fides_catalog_tier_ui_enabled();
    }

    /** @return array<string, mixed> */
    private static function access(): array {
        if (class_exists('Fides_Organization_Design') && method_exists('Fides_Organization_Design', 'edit_access')) {
            return (array) Fides_Organization_Design::edit_access();
        }
        return array('isAdmin' => current_user_can('manage_options'));
    }

    /** @return list<string> */
    private static function access_ids(string $key): array {
        $ids = self::access()[ $key ] ?? array();
        return is_array($ids) ? array_map('strval', $ids) : array();
    }

    public static function org_id(array $wallet): string {
        $top = trim((string) ($wallet['orgId'] ?? ''));
        if (strpos($top, 'org:') === 0) {
            return $top;
        }
        $provider = trim((string) ($wallet['provider']['orgId'] ?? ''));
        return strpos($provider, 'org:') === 0 ? $provider : '';
    }

    /** "Official listing": explicit catalogTier other than Community/Gratis. */
    public static function is_official(array $wallet): bool {
        $tier = strtolower(trim((string) ($wallet['catalogTier'] ?? '')));
        return $tier !== '' && $tier !== 'gratis' && $tier !== 'community';
    }

    public static function is_pro(array $wallet): bool {
        if (! self::tier_ui_enabled()) {
            return false;
        }
        if (self::is_official($wallet)) {
            return true;
        }
        if (trim((string) ($wallet['catalogTier'] ?? '')) !== '') {
            return false;
        }
        $org = self::org_id($wallet);
        return $org !== '' && in_array($org, self::access_ids('proOrgIds'), true);
    }

    /**
     * Central switch for "all fields visible": every listing is treated as a full listing. The filter
     * fides_wallet_open_listing_fields (default true) turns the depth rules below back on.
     */
    public static function open_listing_fields(): bool {
        return (bool) apply_filters('fides_wallet_open_listing_fields', true);
    }

    /** Full public fields: open switch, tier UI off, Official, curated full depth, or a full-listing account. */
    public static function has_full_content(array $wallet): bool {
        if (self::open_listing_fields() || ! self::tier_ui_enabled()) {
            return true;
        }
        $org = self::org_id($wallet);
        return self::is_official($wallet)
            || strtolower((string) ($wallet['catalogListingDepth'] ?? '')) === 'full'
            || ($org !== '' && in_array($org, self::access_ids('fullOrgIds'), true));
    }

    /** Pro listings only for the linked owner or an administrator; Community listings for every signed-in user. */
    public static function can_edit(array $wallet): bool {
        $access = self::access();
        if (! self::tier_ui_enabled()) {
            return ! empty($access['isAdmin']) || is_user_logged_in();
        }
        if (! is_user_logged_in()) {
            return false;
        }
        if (! empty($access['isAdmin'])) {
            return true;
        }
        $org = self::org_id($wallet);
        if ($org === '' || ! self::is_pro($wallet)) {
            return true;
        }
        return in_array($org, self::access_ids('ownedOrgIds'), true);
    }

    // ---------- Labels and values ----------

    /** @return list<string> */
    public static function strings($values): array {
        $out = array();
        foreach (is_array($values) ? $values : ($values === null || $values === '' ? array() : array($values)) as $value) {
            $value = is_scalar($value) ? trim((string) $value) : '';
            if ($value !== '' && ! in_array($value, $out, true)) {
                $out[] = $value;
            }
        }
        return $out;
    }

    public static function provider_name(array $wallet): string {
        return trim((string) ($wallet['provider']['name'] ?? ''));
    }

    public static function country_code(array $wallet): string {
        $code = strtoupper(trim((string) ($wallet['provider']['country'] ?? '')));
        if ($code === '') {
            $code = strtoupper(trim((string) ($wallet['eudiTracker']['isoAlpha2'] ?? '')));
        }
        return preg_match('/^[A-Z]{2}$/', $code) ? $code : '';
    }

    public static function country_label(string $code): string {
        $code = trim($code);
        if ($code === '') {
            return '';
        }
        if (class_exists('Fides_Organization_Design') && method_exists('Fides_Organization_Design', 'country_label')) {
            $label = Fides_Organization_Design::country_label($code);
            // The pilot class returns "Unknown Region" for a code it cannot name. Keep the original value instead.
            return ($label !== '' && strcasecmp($label, 'Unknown Region') !== 0) ? $label : $code;
        }
        $upper = strtoupper($code);
        $names = array(
            'CZ' => 'Czech Republic',
            'EU' => 'European Union',
            'KR' => 'South Korea',
            'XK' => 'Kosovo',
            'TR' => 'Turkey',
            'VA' => 'Vatican City',
            'US' => 'United States',
            'GB' => 'United Kingdom',
        );
        if (isset($names[ $upper ])) {
            return $names[ $upper ];
        }
        if (function_exists('locale_get_display_region') && preg_match('/^[A-Z]{2}$/', $upper)) {
            $locale = function_exists('determine_locale') ? (string) determine_locale() : 'en';
            $lang   = strtolower(substr($locale, 0, 2));
            foreach (array_unique(array($lang !== '' ? $lang : 'en', 'en')) as $try) {
                $name = trim((string) locale_get_display_region('-' . $upper, $try));
                if ($name !== '' && strtoupper($name) !== $upper && strcasecmp($name, 'Unknown Region') !== 0) {
                    return $name;
                }
            }
        }
        return $code;
    }

    public static function logo(array $wallet): string {
        $logo = self::http_url($wallet['logo'] ?? '');
        return $logo !== '' ? $logo : self::http_url($wallet['provider']['logo'] ?? '');
    }

    /**
     * "Provider · Country" with each part in its own element, so the translation layer translates the country name as
     * a standalone string while the provider name is never translated.
     */
    public static function provider_line_html(string $provider, string $country, string $org_url = '', string $link_class = ''): string {
        $parts = array();
        if ($provider !== '') {
            $parts[] = $org_url !== ''
                ? '<a' . ($link_class !== '' ? ' class="' . esc_attr($link_class) . '"' : '') . ' href="' . esc_url($org_url) . '" data-no-translation>' . esc_html($provider) . '</a>'
                : '<span data-no-translation>' . esc_html($provider) . '</span>';
        }
        if ($country !== '') {
            $parts[] = '<span>' . esc_html($country) . '</span>';
        }
        return implode(' · ', $parts);
    }

    public static function license_label(array $wallet): string {
        $license = trim((string) ($wallet['license'] ?? ''));
        if ($license === '') {
            return '';
        }
        if ($license === 'other') {
            $other = trim((string) ($wallet['licenseOther'] ?? ''));
            return $other !== '' ? $other : self::LICENSE_LABELS['other'];
        }
        return self::LICENSE_LABELS[ $license ] ?? $license;
    }

    public static function status_label(array $wallet): string {
        $status = trim((string) ($wallet['status'] ?? ''));
        return $status === '' ? '' : (self::STATUS_LABELS[ $status ] ?? $status);
    }

    /** @return list<string> */
    public static function capability_values(array $wallet): array {
        $caps = array_values(array_filter(array_map('strtolower', self::strings($wallet['capabilities'] ?? array()))));
        return array_merge(array_values(array_intersect(self::CAPABILITY_ORDER, $caps)), array_values(array_diff(array_unique($caps), self::CAPABILITY_ORDER)));
    }

    /** @return list<string> */
    public static function platforms(array $wallet): array {
        return self::strings($wallet['platforms'] ?? array());
    }

    /** Deployment as the classic labels; hybrid lists both. '' when not stated. */
    public static function deployment_label(array $wallet): string {
        $model = strtolower(trim((string) ($wallet['deploymentModel'] ?? '')));
        if ($model === '') {
            return '';
        }
        $labels = array('saas' => 'Hosted (SaaS)', 'on_premises' => 'On-premises');
        if ($model === 'hybrid') {
            return implode(' · ', $labels);
        }
        return $labels[ $model ] ?? ucfirst(str_replace('_', ' ', $model));
    }

    /** @return list<array{raw:string,label:string}> */
    public static function credential_formats(array $wallet): array {
        $formats = self::strings($wallet['vcFormat'] ?? array());
        usort($formats, static function (string $a, string $b): int {
            $x = array_search($a, self::CREDENTIAL_FORMAT_ORDER, true);
            $y = array_search($b, self::CREDENTIAL_FORMAT_ORDER, true);
            return ($x === false ? 999 : $x) <=> ($y === false ? 999 : $y);
        });
        return array_map(static function (string $raw): array {
            return array('raw' => $raw, 'label' => self::CREDENTIAL_FORMAT_LABELS[ $raw ] ?? $raw);
        }, $formats);
    }

    /** @return list<string> */
    public static function issuance_protocols(array $wallet): array {
        return self::strings($wallet['issuanceProtocols'] ?? ($wallet['protocols']['issuance'] ?? array()));
    }

    /** @return list<string> */
    public static function presentation_protocols(array $wallet): array {
        return self::strings($wallet['presentationProtocols'] ?? ($wallet['protocols']['presentation'] ?? array()));
    }

    /** @return list<string> identifiers with the data's spelling variants merged (jwk = did:jwk, X509 = x509). */
    public static function identifiers(array $wallet): array {
        $out = array();
        foreach (self::strings($wallet['supportedIdentifiers'] ?? ($wallet['didMethods'] ?? array())) as $raw) {
            $key   = strtolower($raw);
            $value = self::IDENTIFIER_ALIASES[ $key ] ?? $raw;
            if (! in_array($value, $out, true)) {
                $out[] = $value;
            }
        }
        return $out;
    }

    /** @return list<string> status methods with synonyms merged. */
    public static function status_methods(array $wallet): array {
        $out = array();
        foreach (self::strings($wallet['credentialStatusMethods'] ?? array()) as $raw) {
            $value = self::STATUS_ALIASES[ strtolower($raw) ] ?? $raw;
            if (! in_array($value, $out, true)) {
                $out[] = $value;
            }
        }
        return $out;
    }

    /** @return list<string> signing algorithms; numeric COSE ids become "COSE n" as in the listing. */
    public static function signing_algorithms(array $wallet): array {
        $out = array();
        foreach (self::strings($wallet['signingAlgorithms'] ?? array()) as $raw) {
            $value = preg_match('/^-?\d+$/', $raw) ? 'COSE ' . $raw : $raw;
            if (! in_array($value, $out, true)) {
                $out[] = $value;
            }
        }
        return $out;
    }

    /** @return list<string> */
    public static function standards(array $wallet): array {
        $raw = $wallet['standards'] ?? array();
        if (is_string($raw)) {
            $raw = preg_split('/[,\n]/', $raw);
        }
        return self::strings($raw);
    }

    /** @return list<string> */
    public static function eidas_selected(array $wallet): array {
        $codes = self::strings($wallet['eidasTrustServices'] ?? array());
        usort($codes, static function (string $a, string $b): int {
            $x = array_search($a, self::EIDAS_ORDER, true);
            $y = array_search($b, self::EIDAS_ORDER, true);
            return ($x === false ? 999 : $x) <=> ($y === false ? 999 : $y);
        });
        return $codes;
    }

    /** @return list<array{title:string,url:string}> */
    public static function recognition_items(array $wallet, string $key): array {
        $rec = isset($wallet['recognitions']) && is_array($wallet['recognitions']) ? $wallet['recognitions'] : null;
        $out = array();
        if ($rec !== null && isset($rec[ $key ]) && is_array($rec[ $key ])) {
            foreach ($rec[ $key ] as $entry) {
                $title = is_array($entry) ? trim((string) ($entry['title'] ?? '')) : '';
                if ($title !== '') {
                    $out[] = array('title' => $title, 'url' => self::http_url((string) ($entry['url'] ?? '')));
                }
            }
        }
        return $out;
    }

    /** Website, documentation, repository and additional documentation as one list. @return list<array{label:string,url:string,type:string}> */
    public static function product_links(array $wallet): array {
        $rows = array();
        foreach (array('website' => array('Product page', 'product'), 'documentation' => array('Documentation', 'documentation'), 'repository' => array('Code repository', 'code_repository')) as $field => $def) {
            $url = self::http_url((string) ($wallet[ $field ] ?? ''));
            if ($url !== '') {
                $rows[] = array('label' => $def[0], 'url' => $url, 'type' => $def[1]);
            }
        }
        foreach ((array) ($wallet['additionalDocumentation'] ?? array()) as $entry) {
            $title = is_array($entry) ? trim((string) ($entry['title'] ?? '')) : '';
            $url   = is_array($entry) ? self::http_url((string) ($entry['url'] ?? '')) : '';
            if ($title !== '' && $url !== '') {
                $rows[] = array('label' => $title, 'url' => $url, 'type' => 'documentation');
            }
        }
        return $rows;
    }

    /**
     * Store and web destinations of a wallet. Only a real link produces a button: a listed platform without a URL
     * gives nothing (no inactive buttons).
     *
     * @return list<array{kind:string,small:string,strong:string,url:string,type:string}>
     */
    public static function app_buttons(array $wallet): array {
        $links   = isset($wallet['appStoreLinks']) && is_array($wallet['appStoreLinks']) ? $wallet['appStoreLinks'] : array();
        $ios     = self::http_url((string) (($links['iOS'] ?? '') ?: ($links['ios'] ?? '')));
        $android = self::http_url((string) ($links['android'] ?? ''));
        $web     = self::http_url((string) ($links['web'] ?? ''));
        $buttons = array();
        if ($ios !== '') {
            $buttons[] = array('kind' => 'ios', 'small' => 'Download on the', 'strong' => 'App Store', 'url' => $ios, 'type' => 'app_store');
        }
        if ($android !== '') {
            $buttons[] = array('kind' => 'android', 'small' => 'Get it on', 'strong' => 'Google Play', 'url' => $android, 'type' => 'google_play');
        }
        if ($web !== '') {
            $buttons[] = array('kind' => 'web', 'small' => 'Open the', 'strong' => 'web wallet', 'url' => $web, 'type' => 'web_wallet');
        }
        return $buttons;
    }

    public static function analytics_attrs(array $wallet): string {
        return Fides_CX_Shell::analytics_attrs('wallet', self::org_id($wallet), self::provider_name($wallet), (string) ($wallet['id'] ?? ''), (string) ($wallet['name'] ?? ''));
    }

    public static function sales_track_attrs(array $wallet, string $link_type): string {
        $attrs = self::analytics_attrs($wallet);
        return $attrs === '' ? '' : ' data-sales-track="wallet-link"' . $attrs . ' data-link-type="' . esc_attr($link_type) . '" data-matomo-ignore="1"';
    }

    // ---------- Dates ----------

    public static function updated_ts(array $wallet): int {
        foreach (array('updatedAt', 'fetchedAt', 'releaseDate') as $field) {
            $ts = ! empty($wallet[ $field ]) ? strtotime((string) $wallet[ $field ]) : false;
            if ($ts) {
                return (int) $ts;
            }
        }
        return 0;
    }

    public static function updated_recently(array $wallet): bool {
        $ts = self::updated_ts($wallet);
        return $ts > 0 && $ts >= time() - 30 * DAY_IN_SECONDS;
    }

    /** Best-effort “added” date for the Quick filter (same fields as the classic listing). */
    public static function added_ts(array $wallet): int {
        foreach (array('firstSeenAt', 'createdAt', 'addedAt', 'releaseDate') as $field) {
            $ts = ! empty($wallet[ $field ]) ? strtotime((string) $wallet[ $field ]) : false;
            if ($ts) {
                return (int) $ts;
            }
        }
        return 0;
    }

    public static function added_recently(array $wallet): bool {
        $ts = self::added_ts($wallet);
        return $ts > 0 && $ts >= time() - 30 * DAY_IN_SECONDS;
    }

    public static function updated_date(array $wallet): string {
        $ts = self::updated_ts($wallet);
        if ($ts <= 0) {
            return '';
        }
        $month = (int) gmdate('n', $ts);
        $nl    = strpos((string) determine_locale(), 'nl') === 0;
        $names = $nl
            ? array('januari', 'februari', 'maart', 'april', 'mei', 'juni', 'juli', 'augustus', 'september', 'oktober', 'november', 'december')
            : array('January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December');
        return gmdate('j', $ts) . ' ' . $names[ $month - 1 ] . ' ' . gmdate('Y', $ts);
    }

    // ---------- Vocabulary ----------

    /** @return array<string, mixed> vocabulary entry for an exact glossary key (bundled copy of the interop-profiles vocabulary). */
    public static function vocabulary_entry_for(string $key): array {
        $terms = self::vocabulary();
        $entry = $terms[ $key ] ?? null;
        return is_array($entry) ? $entry : array();
    }

    /** @return array<string, array<string, mixed>> */
    public static function vocabulary(): array {
        if (self::$vocabulary !== null) {
            return self::$vocabulary;
        }
        $terms = apply_filters('fides_wallet_design_vocabulary', null);
        if (! is_array($terms)) {
            $terms = get_transient('fides_wallet_design_vocabulary_v2');
        }
        if (! is_array($terms)) {
            $terms    = null;
            $response = wp_remote_get('https://raw.githubusercontent.com/FIDEScommunity/fides-interop-profiles/main/data/vocabulary.json', array('timeout' => 4));
            if (! is_wp_error($response) && (int) wp_remote_retrieve_response_code($response) === 200) {
                $decoded = json_decode((string) wp_remote_retrieve_body($response), true);
                $terms   = is_array($decoded) && isset($decoded['terms']) && is_array($decoded['terms']) ? $decoded['terms'] : null;
            }
            if ($terms === null) {
                $path    = FIDES_WALLET_CATALOG_PATH . 'assets/vocabulary.json';
                $decoded = file_exists($path) ? json_decode((string) file_get_contents($path), true) : null;
                $terms   = is_array($decoded) && isset($decoded['terms']) && is_array($decoded['terms']) ? $decoded['terms'] : array();
            }
            set_transient('fides_wallet_design_vocabulary_v2', $terms, HOUR_IN_SECONDS);
        }
        self::$vocabulary = $terms;
        return self::$vocabulary;
    }

    /** @return array{key:string,entry:array<string,mixed>}|null */
    public static function vocabulary_entry(string $group, string $raw): ?array {
        if ($group === '') {
            return null;
        }
        $key   = self::OPTION_TO_VOCAB[ $group ][ $raw ] ?? $raw;
        $entry = self::vocabulary()[ $key ] ?? null;
        if (! is_array($entry) || trim((string) ($entry['description'] ?? '')) === '') {
            return null;
        }
        return array('key' => $key, 'entry' => $entry);
    }

    /** Inline glossary term for a matched value, else escaped text. */
    public static function term_html(string $group, string $raw, string $label): string {
        $match = self::vocabulary_entry($group, $raw);
        return $match !== null ? Fides_DS_Glossary::term($label, $match['key'], $match['entry']) : esc_html($label);
    }

    // ---------- Relations ----------

    /**
     * Published use cases that link this wallet (links.personalWallets or links.businessWallets refId), alphabetical.
     * Reads the pilot design class when it is loaded, otherwise the use case catalog source of the installed plugin.
     *
     * @return list<array<string, mixed>>
     */
    public static function use_cases_for(string $wallet_id): array {
        self::index_use_cases();
        return self::$use_cases[ $wallet_id ] ?? array();
    }

    /** True when the use case catalog was read. False means the empty state must not claim there are no relations. */
    public static function use_cases_available(): bool {
        self::index_use_cases();
        return self::$use_cases_available;
    }

    /** Detail URL of a linked use case. Pilot route when that design class is loaded, otherwise /use-case/{id}/. */
    public static function use_case_url(string $id): string {
        $id = trim($id);
        if ($id === '' || ! preg_match('/^[A-Za-z0-9][A-Za-z0-9._~-]*$/', $id)) {
            return '';
        }
        if (class_exists('Fides_Use_Case_Design') && method_exists('Fides_Use_Case_Design', 'detail_url')) {
            return self::same_site_url((string) Fides_Use_Case_Design::detail_url($id));
        }
        $path = function_exists('fides_use_case_catalog_share_path') ? fides_use_case_catalog_share_path() : '/use-case/';
        return self::same_site_url(home_url(trailingslashit($path) . rawurlencode($id) . '/'));
    }

    public static function use_case_likes(string $id): int {
        if (class_exists('Fides_Use_Case_Design') && method_exists('Fides_Use_Case_Design', 'like_count')) {
            return (int) Fides_Use_Case_Design::like_count($id);
        }
        if (self::$use_case_likes === null) {
            self::$use_case_likes = array();
            $ids = array();
            foreach (self::$use_cases ?? array() as $list) {
                foreach ($list as $use_case) {
                    $ids[] = (string) ($use_case['id'] ?? '');
                }
            }
            $ids = array_values(array_unique(array_filter($ids)));
            if ($ids && class_exists('Fides_Catalog_Ratings') && method_exists('Fides_Catalog_Ratings', 'like_counts_for_ids')) {
                $counts = Fides_Catalog_Ratings::like_counts_for_ids('usecase', $ids);
                self::$use_case_likes = is_array($counts) ? array_map('intval', $counts) : array();
            }
        }
        return (int) (self::$use_case_likes[ $id ] ?? 0);
    }

    private static function index_use_cases(): void {
        if (self::$use_cases !== null) {
            return;
        }
        self::$use_cases = array();
        self::$use_cases_available = false;
        $items = null;
        if (class_exists('Fides_Use_Case_Design') && method_exists('Fides_Use_Case_Design', 'items')) {
            $loaded = Fides_Use_Case_Design::items();
            $items  = is_array($loaded) ? $loaded : array();
            // The design class falls back to its own export. An empty result is only reliable when that export answered.
            self::$use_cases_available = $items !== array() || self::loaded_catalog_items('usecase') !== null;
        } else {
            $loaded = self::loaded_catalog_items('usecase');
            if ($loaded === null) {
                return;
            }
            $items = $loaded;
            self::$use_cases_available = true;
        }
        foreach ($items as $use_case) {
            if (! is_array($use_case) || empty($use_case['id'])) {
                continue;
            }
            $links = isset($use_case['links']) && is_array($use_case['links']) ? $use_case['links'] : array();
            $refs  = array_merge(
                is_array($links['personalWallets'] ?? null) ? $links['personalWallets'] : array(),
                is_array($links['businessWallets'] ?? null) ? $links['businessWallets'] : array()
            );
            foreach ($refs as $link) {
                $ref = is_array($link) ? trim((string) ($link['refId'] ?? '')) : '';
                if ($ref !== '') {
                    self::$use_cases[ $ref ][ (string) $use_case['id'] ] = $use_case;
                }
            }
        }
        $collator = class_exists('Collator') ? new Collator('en') : null;
        if ($collator) {
            $collator->setStrength(Collator::PRIMARY);
        }
        foreach (self::$use_cases as $ref => $list) {
            $list = array_values($list);
            usort($list, static function ($a, $b) use ($collator) {
                $x = (string) ($a['title'] ?? $a['id']);
                $y = (string) ($b['title'] ?? $b['id']);
                return $collator ? (int) $collator->compare($x, $y) : strcasecmp($x, $y);
            });
            self::$use_cases[ $ref ] = $list;
        }
    }

    // ---------- Derived facets ----------

    public static function is_government(array $wallet): bool {
        // A solution registered by a Member State, whatever the product is called.
        if (Fides_Wallet_EUDI_Registry::data($wallet) !== null) {
            return true;
        }
        $haystack = strtolower(self::provider_name($wallet) . ' ' . (string) ($wallet['name'] ?? ''));
        foreach (self::GOVERNMENT_KEYWORDS as $keyword) {
            if (strpos($haystack, $keyword) !== false) {
                return true;
            }
        }
        return false;
    }

    /** "Publicly available" = the record has an app store or web link, as in the classic listing. */
    public static function is_available(array $wallet): bool {
        return self::app_buttons($wallet) !== array();
    }

    /** Listed in the iGrant EUDI landscape overlay (the Commission reference implementation is a demo and is not). */
    public static function has_eudi_landscape(array $wallet): bool {
        return (string) ($wallet['id'] ?? '') !== 'eudi-reference-personal-wallet'
            && isset($wallet['eudiTracker']) && is_array($wallet['eudiTracker']) && $wallet['eudiTracker'] !== array();
    }

    /**
     * National EUDI wallet: the classification of the published catalog, so the filter and KPI stay when a source
     * is unavailable or its data is withheld. Catalogs without that field fall back to the tracker mapping.
     * The landscape block itself still depends on has_eudi_landscape().
     */
    public static function is_national_eudi_wallet(array $wallet): bool {
        if ((string) ($wallet['id'] ?? '') === 'eudi-reference-personal-wallet') {
            return false;
        }
        return ($wallet['nationalEudiWallet'] ?? null) === true || self::has_eudi_landscape($wallet);
    }

    // ---------- Filters ----------

    /** Select the wallet type of the overview ("personal" or "organizational"); groups of the other type are left out. */
    public static function scope(string $type): void {
        self::$scope = $type === 'organizational' ? 'organizational' : ($type === 'personal' ? 'personal' : '');
    }

    /** @return array<string, array<string, string>> groups that apply to the current scope */
    public static function groups(): array {
        return array_filter(self::GROUPS, static function ($def) {
            return empty($def['only']) || self::$scope === '' || $def['only'] === self::$scope;
        });
    }

    /** @return list<string> values of one filter group for a record */
    public static function group_values(array $wallet, string $group): array {
        switch ($group) {
            case 'added':
                return self::added_recently($wallet) ? array('30') : array();
            case 'eudi':
                return self::is_national_eudi_wallet($wallet) ? array('national') : array();
            case 'eudiregistry':
                $badge = Fides_Wallet_EUDI_Registry::badge($wallet);
                return $badge !== '' ? array($badge) : array();
            case 'availability':
                return array(self::is_available($wallet) ? 'available' : 'development');
            case 'provider':
                return array(self::is_government($wallet) ? 'government' : 'private');
            case 'platform':
                return self::platforms($wallet);
            case 'capability':
                return self::capability_values($wallet);
            case 'country':
                $code = self::country_code($wallet);
                return $code !== '' ? array($code) : array();
            case 'interop':
                return self::strings($wallet['interoperabilityProfiles'] ?? array());
            case 'vcformat':
                return self::strings($wallet['vcFormat'] ?? array());
            case 'issuance':
                return self::issuance_protocols($wallet);
            case 'presentation':
                return self::presentation_protocols($wallet);
            case 'identifier':
                return self::identifiers($wallet);
            case 'keystorage':
                return self::strings($wallet['keyStorage'] ?? array());
            case 'signing':
                return self::signing_algorithms($wallet);
            case 'status':
                return self::status_methods($wallet);
            case 'license':
                return ($wallet['openSource'] ?? null) === true ? array('open') : (($wallet['openSource'] ?? null) === false ? array('proprietary') : array());
        }
        return array();
    }

    public static function option_label(string $group, string $value): string {
        if ($group === 'eudiregistry' && Fides_Wallet_EUDI_Registry::badge_label($value) !== '') {
            return Fides_Wallet_EUDI_Registry::badge_label($value);
        }
        if (isset(self::OPTION_LABELS[ $group ][ $value ])) {
            return self::OPTION_LABELS[ $group ][ $value ];
        }
        if ($group === 'country') {
            return self::country_label($value);
        }
        if ($group === 'vcformat') {
            return self::CREDENTIAL_FORMAT_LABELS[ $value ] ?? $value;
        }
        return $value;
    }

    /** @return array{q:string, sort:string, view:string, page:int, ids:list<string>, filters:array<string, list<string>>} */
    public static function default_state(): array {
        return array('q' => '', 'sort' => 'explore', 'view' => 'grid', 'page' => 1, 'ids' => array(), 'filters' => array_fill_keys(array_keys(self::groups()), array()));
    }

    /** State from the URL (no filter is on by default). */
    public static function requested_state(): array {
        $state = self::default_state();
        // phpcs:disable WordPress.Security.NonceVerification.Recommended
        $get = wp_unslash($_GET);
        // phpcs:enable
        // Deeplink forms of the production listing that other pages still use.
        if (isset($get['profile']) && is_string($get['profile']) && ! isset($get['interop'])) {
            $get['interop'] = array($get['profile']);
        }
        if (isset($get['eudi']) && $get['eudi'] === '1') {
            $get['eudi'] = 'national';
        }
        if (isset($get['country']) && is_string($get['country'])) {
            $get['country'] = strtoupper($get['country']);
        }
        $state['q']    = isset($get['q']) && is_string($get['q']) ? trim($get['q']) : '';
        $sort          = isset($get['sort']) && is_string($get['sort']) ? $get['sort'] : '';
        $state['sort'] = isset(self::SORTS[ $sort ]) ? $sort : 'explore';
        $state['view'] = (isset($get['view']) && $get['view'] === 'list') ? 'list' : 'grid';
        $page          = isset($get[ self::PAGE_PARAM ]) && is_string($get[ self::PAGE_PARAM ]) ? (int) $get[ self::PAGE_PARAM ] : 1;
        $state['page'] = $page > 0 ? $page : 1;
        $ids           = isset($get['wallets']) && is_string($get['wallets']) ? $get['wallets'] : '';
        $state['ids']  = array_values(array_unique(array_filter(array_map('trim', explode(',', $ids)), 'strlen')));
        foreach (array_keys(self::groups()) as $group) {
            if (! isset($get[ $group ])) {
                continue;
            }
            $raw = is_array($get[ $group ]) ? $get[ $group ] : explode(',', (string) $get[ $group ]);
            $state['filters'][ $group ] = array_values(array_unique(array_filter(array_map(static function ($value) {
                return is_string($value) ? trim($value) : '';
            }, $raw), static function ($value) {
                return $value !== '' && $value !== 'none';
            })));
        }
        return $state;
    }

    public static function query_args(array $state): array {
        $args = array();
        if ($state['q'] !== '') {
            $args['q'] = $state['q'];
        }
        foreach ($state['filters'] as $group => $values) {
            if ($values) {
                $args[ $group ] = implode(',', $values);
            }
        }
        if ($state['ids']) {
            $args['wallets'] = implode(',', $state['ids']);
        }
        if ($state['sort'] !== 'explore') {
            $args['sort'] = $state['sort'];
        }
        if ($state['view'] === 'list') {
            $args['view'] = 'list';
        }
        if ($state['page'] > 1) {
            $args[ self::PAGE_PARAM ] = $state['page'];
        }
        return $args;
    }

    public static function url_for(string $base, array $state): string {
        $args = self::query_args($state);
        return $args ? $base . '?' . str_replace('%2C', ',', http_build_query($args)) : $base;
    }

    public static function active_count(array $state): int {
        $count = $state['ids'] ? 1 : 0;
        foreach ($state['filters'] as $values) {
            $count += count($values);
        }
        return $count;
    }

    private static function matches_search(array $wallet, string $q): bool {
        if ($q === '') {
            return true;
        }
        $haystack = implode(' ', array_merge(
            array((string) $wallet['name'], (string) ($wallet['description'] ?? ''), self::provider_name($wallet), (string) ($wallet['orgId'] ?? '')),
            self::strings($wallet['capabilities'] ?? array()),
            self::strings($wallet['interoperabilityProfiles'] ?? array()),
            self::strings($wallet['vcFormat'] ?? array()),
            self::issuance_protocols($wallet),
            self::presentation_protocols($wallet),
            self::strings($wallet['eudiRegistry']['alternativeNames'] ?? array())
        ));
        return mb_stripos($haystack, $q) !== false;
    }

    public static function matches(array $wallet, array $state, string $skip = ''): bool {
        if ($state['ids'] && ! in_array((string) $wallet['id'], $state['ids'], true)) {
            return false;
        }
        if (! self::matches_search($wallet, $state['q'])) {
            return false;
        }
        foreach ($state['filters'] as $group => $selected) {
            if (! $selected || $group === $skip) {
                continue;
            }
            $own = self::group_values($wallet, $group);
            if ((self::GROUPS[ $group ]['kind'] ?? 'list') === 'flags') {
                if (array_diff($selected, $own)) {
                    return false;
                }
            } elseif (! array_intersect($selected, $own)) {
                return false;
            }
        }
        return true;
    }

    public static function filter_items(array $items, array $state): array {
        return array_values(array_filter($items, static function ($item) use ($state) {
            return self::matches($item, $state);
        }));
    }

    /**
     * Options per group with counts that follow the other groups. An option with no result is hidden unless it is
     * selected; hidden options stay in the markup so the browser can show them again.
     *
     * @return array<string, list<array{value:string,label:string,count:int,hidden:bool}>>
     */
    public static function facets(array $items, array $state): array {
        $out = array();
        foreach (array_keys(self::groups()) as $group) {
            $all    = array();
            $counts = array();
            foreach ($items as $item) {
                $values = self::group_values($item, $group);
                foreach ($values as $value) {
                    $all[ $value ] = true;
                }
                if (! self::matches($item, $state, $group)) {
                    continue;
                }
                foreach ($values as $value) {
                    $counts[ $value ] = ($counts[ $value ] ?? 0) + 1;
                }
            }
            // No register data at all (catalog not yet enriched): leave the options out.
            if ($group === 'eudiregistry' && ! $all) {
                continue;
            }
            if (isset(self::OPTION_LABELS[ $group ]) && $group !== 'license') {
                $all = array_fill_keys(array_keys(self::OPTION_LABELS[ $group ]), true);
            }
            $options = array();
            foreach (array_keys($all) as $value) {
                $count     = (int) ($counts[ $value ] ?? 0);
                $selected  = in_array((string) $value, $state['filters'][ $group ], true);
                $quick     = ! empty(self::GROUPS[ $group ]['quick']);
                $options[] = array(
                    'value'  => (string) $value,
                    'label'  => self::option_label($group, (string) $value),
                    'count'  => $count,
                    // Quick filters stay visible at count 0 (Paper / classic listing).
                    'hidden' => $count === 0 && ! $selected && ! $quick,
                );
            }
            if (! isset(self::OPTION_LABELS[ $group ])) {
                usort($options, static function ($a, $b) {
                    return strcasecmp($a['label'], $b['label']);
                });
            }
            if ($options) {
                $out[ $group ] = $options;
            }
        }
        return $out;
    }

    // ---------- Sorting ----------

    /** Explore band: 0 = Official first; with the tier UI off every record is band 1. */
    private static function explore_band(array $wallet): int {
        if (! self::tier_ui_enabled()) {
            return 1;
        }
        return self::is_pro($wallet) ? 0 : 1;
    }

    private static function explore_score(array $wallet): int {
        $seed = gmdate('Y-m-d') . '|' . (string) $wallet['id'];
        $hash = 2166136261;
        $len  = strlen($seed);
        for ($i = 0; $i < $len; $i++) {
            $hash ^= ord($seed[ $i ]);
            $hash  = ($hash * 16777619) & 0xFFFFFFFF;
        }
        return $hash;
    }

    public static function sort_items(array $items, array $state): array {
        return self::sorted($items, $state['sort'], $state['q'] === '' && self::active_count($state) === 0);
    }

    private static function sorted(array $items, string $sort, bool $defer): array {
        usort($items, static function ($a, $b) use ($sort, $defer) {
            $name = strcasecmp((string) $a['name'], (string) $b['name']);
            if ($sort === 'rating') {
                $diff = self::likes((string) $b['id']) - self::likes((string) $a['id']);
                return $diff !== 0 ? $diff : $name;
            }
            if ($sort === 'az') {
                return $name;
            }
            if ($sort === 'lastUpdated') {
                $diff = self::updated_ts($b) - self::updated_ts($a);
                return $diff !== 0 ? $diff : $name;
            }
            if ($defer) {
                $logo = (self::logo($a) !== '' ? 0 : 1) - (self::logo($b) !== '' ? 0 : 1);
                if ($logo !== 0) {
                    return $logo;
                }
            }
            $band = self::explore_band($a) - self::explore_band($b);
            if ($band !== 0) {
                return $band;
            }
            $score = self::explore_score($a) <=> self::explore_score($b);
            return $score !== 0 ? $score : $name;
        });
        return $items;
    }

    public static function metrics(array $items): array {
        $countries = array();
        foreach ($items as $item) {
            if (self::country_code($item) !== '') {
                $countries[ self::country_code($item) ] = true;
            }
        }
        return array(
            'total'     => count($items),
            'eudi'      => count(array_filter($items, array(__CLASS__, 'is_national_eudi_wallet'))),
            'added'     => count(array_filter($items, array(__CLASS__, 'added_recently'))),
            'countries' => count($countries),
            'updated'   => count(array_filter($items, array(__CLASS__, 'updated_recently'))),
        );
    }

    /**
     * Filter index for the browser: option counts of the phone panel and the instant desktop update are computed from
     * it with the same rules as the server.
     *
     * @return array{kinds:array<string,string>,q:string,ids:bool,pageSize:int,items:list<array<string,mixed>>}
     */
    public static function client_index(array $items, array $state): array {
        $base            = $state;
        $base['filters'] = array_fill_keys(array_keys(self::groups()), array());
        $kept            = array_values(array_filter($items, static function ($item) use ($base) {
            return self::matches($item, $base);
        }));
        $ranks = array();
        foreach (array_keys(self::SORTS) as $sort) {
            foreach (self::sorted($kept, $sort, false) as $pos => $item) {
                $ranks[ (string) $item['id'] ][ $sort ] = $pos;
            }
        }
        $rows = array();
        foreach ($kept as $item) {
            $id     = (string) $item['id'];
            $values = array();
            foreach (array_keys(self::groups()) as $group) {
                $values[ $group ] = self::group_values($item, $group);
            }
            $values['_'] = array(
                'id'   => $id,
                'logo' => self::logo($item) !== '',
                'add'  => self::added_recently($item),
                'upd'  => self::updated_recently($item),
                'rank' => $ranks[ $id ],
            );
            $rows[]      = $values;
        }
        return array(
            'kinds'    => array_map(static function ($def) {
                return $def['kind'];
            }, self::groups()),
            'q'        => $state['q'],
            'ids'      => (bool) $state['ids'],
            'pageSize' => self::PAGE_SIZE,
            'items'    => $rows,
        );
    }
}
