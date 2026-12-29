<?php
/**
 * Plugin Name: FIDES Wallet Catalog
 * Plugin URI: https://fides.community
 * Description: Displays the FIDES Wallet Catalog with search and filter functionality. When the master fides_catalog_ssr_enabled flag (provided by FIDES Community Tools Tiles ≥ 1.6.0) is enabled, the plugin also emits a server-rendered listing fallback, per-deeplink SEO meta tags and a SoftwareApplication JSON-LD payload so wallet detail URLs become indexable by search engines.
 * Version: 2.17.6
 * Author: FIDES Labs BV
 * Author URI: https://fides.community
 * License: Apache-2.0
 * License URI: https://www.apache.org/licenses/LICENSE-2.0
 * 
 * © 2026 FIDES Labs BV
 * Developed and maintained by FIDES Labs BV
 */

if (!defined('ABSPATH')) {
    exit;
}

define('FIDES_WALLET_CATALOG_VERSION', '2.17.6');
define('FIDES_WALLET_CATALOG_PATH', plugin_dir_path(__FILE__));
define('FIDES_WALLET_CATALOG_URL', plugin_dir_url(__FILE__));
/** Bump this when share rewrite rules change so existing sites flush once. */
define('FIDES_WALLET_CATALOG_SHARE_REWRITE_VERSION', '2.12.0');

require_once plugin_dir_path(__FILE__) . 'includes/wallet-share-url.php';
require_once plugin_dir_path(__FILE__) . 'includes/class-fides-wallet-catalog-ssr.php';
require_once plugin_dir_path(__FILE__) . 'includes/class-fides-wallet-catalog-v2-normalizer.php';
require_once plugin_dir_path(__FILE__) . 'includes/class-fides-wallet-catalog-submission-adapter.php';
require_once plugin_dir_path(__FILE__) . 'includes/class-fides-wallet-catalog-submission-forms.php';
// Design pilot ("cx" shell): data/rules, the server-rendered overview and the [fides_wallet_detail] record page.
require_once plugin_dir_path(__FILE__) . 'includes/class-fides-wallet-eudi-registry.php';
require_once plugin_dir_path(__FILE__) . 'includes/class-fides-wallet-design.php';
require_once plugin_dir_path(__FILE__) . 'includes/class-fides-wallet-overview.php';
require_once plugin_dir_path(__FILE__) . 'includes/class-fides-wallet-detail-page.php';
Fides_Wallet_Catalog_SSR::bootstrap();
Fides_Wallet_Catalog_Submission_Adapter::bootstrap();
Fides_Wallet_Catalog_Submission_Forms::bootstrap();
Fides_Wallet_Design::bootstrap();
Fides_Wallet_Detail_Page::bootstrap();
add_action('init', static function (): void {
    load_plugin_textdomain('fides-wallet-catalog', false, dirname(plugin_basename(__FILE__)) . '/languages');
});

class FIDES_Wallet_Catalog {
    
    private static $instance = null;
    private const VERSION = FIDES_WALLET_CATALOG_VERSION;
    /** @var string Site path for the wallet update submission form page. */
    const DEFAULT_UPDATE_FORM_PATH = '/wallet-update/';
    private $plugin_url;
    private $plugin_path;
    
    public static function get_instance() {
        if (null === self::$instance) {
            self::$instance = new self();
        }
        return self::$instance;
    }
    
    private function __construct() {
        $this->plugin_url = plugin_dir_url(__FILE__);
        $this->plugin_path = plugin_dir_path(__FILE__);
        
        add_action('init', array($this, 'register_shortcode'));
        add_action('wp_enqueue_scripts', array($this, 'register_assets'));
        add_action('admin_menu', array($this, 'add_admin_menu'));
        add_action('admin_init', array($this, 'register_settings'));
    }
    
    /**
     * Register the shortcode
     */
    public function register_shortcode() {
        add_shortcode('fides_wallet_catalog', array($this, 'render_shortcode'));
    }
    
    /**
     * Register CSS and JS assets
     */
    public function register_assets() {
        $css_path = $this->plugin_path . 'assets/style.css';
        $js_path = $this->plugin_path . 'assets/wallet-catalog.js';
        $ui_lib_css_path = $this->plugin_path . 'assets/lib/fides-catalog-ui.css';
        $ui_lib_js_path = $this->plugin_path . 'assets/lib/fides-catalog-ui.js';
        $aggregated_path = $this->plugin_path . 'data/aggregated.json';
        $vocabulary_path = $this->plugin_path . 'assets/vocabulary.json';
        $pro_news_path = $this->plugin_path . 'data/pro-news.json';

        $css_version = file_exists($css_path) ? filemtime($css_path) : self::VERSION;
        $js_version = file_exists($js_path) ? filemtime($js_path) : self::VERSION;
        $ui_lib_css_version = file_exists($ui_lib_css_path) ? filemtime($ui_lib_css_path) : self::VERSION;
        $ui_lib_js_version = file_exists($ui_lib_js_path) ? filemtime($ui_lib_js_path) : self::VERSION;
        $aggregated_version = file_exists($aggregated_path) ? (string) filemtime($aggregated_path) : '';
        $vocabulary_version = file_exists($vocabulary_path) ? (string) filemtime($vocabulary_path) : '';
        $pro_news_version = file_exists($pro_news_path) ? (string) filemtime($pro_news_path) : '';

        // Assets are only loaded when the shortcode is used
        wp_register_style(
            'fides-wallet-catalog',
            $this->plugin_url . 'assets/style.css',
            array(),
            $css_version
        );
        wp_register_style(
            'fides-wallet-catalog-ui-lib',
            $this->plugin_url . 'assets/lib/fides-catalog-ui.css',
            array(),
            $ui_lib_css_version
        );
        wp_register_script(
            'fides-wallet-catalog-ui-lib',
            $this->plugin_url . 'assets/lib/fides-catalog-ui.js',
            array(),
            $ui_lib_js_version,
            true
        );
        
        wp_register_script(
            'fides-wallet-catalog',
            $this->plugin_url . 'assets/wallet-catalog.js',
            array('fides-wallet-catalog-ui-lib'),
            $js_version,
            true
        );
        
        $current_request_uri = isset($_SERVER['REQUEST_URI']) ? wp_unslash($_SERVER['REQUEST_URI']) : '';
        $current_host = isset($_SERVER['HTTP_HOST']) ? sanitize_text_field(wp_unslash($_SERVER['HTTP_HOST'])) : '';
        $current_url = $current_host !== ''
            ? ((is_ssl() ? 'https://' : 'http://') . $current_host . $current_request_uri)
            : home_url('/');
        $oid4vp_options = get_option('universal_openid4vp_options', array());
        $oid4vp_login_url = '';
        if (is_array($oid4vp_options) && ! empty($oid4vp_options['loginUrl'])) {
            $oid4vp_login_url = esc_url_raw((string) $oid4vp_options['loginUrl']);
        }
        $ratings_login_url = $oid4vp_login_url !== '' ? $oid4vp_login_url : wp_login_url($current_url);

        // Pass data to JavaScript
        wp_localize_script('fides-wallet-catalog', 'fidesWalletCatalog', array(
            'pluginUrl' => $this->plugin_url,
            'githubDataUrl' => 'https://raw.githubusercontent.com/FIDEScommunity/fides-wallet-catalog/main/data/aggregated.json',
            'cacheDataUrl' => rest_url('fides-catalog/v1/aggregated/wallet'),
            'aggregatedDataVersion' => $aggregated_version,
            'proNewsDataUrl' => 'https://raw.githubusercontent.com/FIDEScommunity/fides-organization-catalog/main/data/pro-news.json',
            'proNewsDataVersion' => $pro_news_version,
            'vocabularyUrl' => 'https://raw.githubusercontent.com/FIDEScommunity/fides-interop-profiles/main/data/vocabulary.json',
            'vocabularyFallbackUrl' => $this->plugin_url . 'assets/vocabulary.json',
            'vocabularyDataVersion' => $vocabulary_version,
            'organizationCatalogUrl' => get_option(
                'fides_wallet_catalog_organization_catalog_url',
                'https://fides.community/ecosystem-explorer/organization-catalog/'
            ),
            'useCaseCatalogUrl' => get_option(
                'fides_wallet_catalog_use_case_catalog_url',
                'https://fides.community/ecosystem-explorer/use-cases/'
            ),
            'useCaseAggregatedDataUrl' => get_option(
                'fides_wallet_catalog_use_case_aggregated_url',
                'https://raw.githubusercontent.com/FIDEScommunity/fides-use-case-catalog/main/data/aggregated.json'
            ),
            'bluePagesUrl' => get_option(
                'fides_wallet_catalog_blue_pages_url',
                'https://fides.community/community-tools/blue-pages'
            ),
            'ratingsApiBase' => rest_url('fides-catalog/v1'),
            'awardsApiBase' => rest_url('fides-catalog/v1'),
            'awardProgramKeys' => array('gdt-2026', 'fides-community-2026'),
            'ratingsNonce' => wp_create_nonce('wp_rest'),
            'ratingsIsLoggedIn' => is_user_logged_in(),
            'ratingsLoginUrl' => $ratings_login_url,
            'updateFormUrl' => $this->resolve_update_form_url(''),
            'editAccess' => class_exists('Fides_Catalog_Org_Tier')
                ? Fides_Catalog_Org_Tier::edit_access_for_user(get_current_user_id())
                : array(
                    'isLoggedIn'  => is_user_logged_in(),
                    'isAdmin'     => current_user_can('manage_options'),
                    'ownedOrgIds' => array(),
                    'proOrgIds'   => array(),
                ),
            'tierUiEnabled' => function_exists('fides_catalog_tier_ui_enabled') && fides_catalog_tier_ui_enabled(),
            'askFidesAvailable' => has_action('fides_assistant_enqueue_headless') !== false,
            'askFidesPlaceholder' => __('Ask anything about wallets…', 'fides-wallet-catalog'),
            'sharePath' => fides_wallet_catalog_share_path(),
            'personalListingPath' => fides_wallet_catalog_personal_listing_path(),
            'businessListingPath' => fides_wallet_catalog_business_listing_path(),
        ));
    }

    /**
     * Resolve the public wallet update form URL (shortcode attr, option, or default path).
     *
     * @param string $override Non-empty shortcode attribute value.
     */
    private function resolve_update_form_url($override = '') {
        $override = trim((string) $override);
        if ($override !== '') {
            return esc_url_raw($override);
        }
        return self::update_form_url();
    }

    /** Public wallet update form URL (option, else the default path). */
    public static function update_form_url(): string {
        $option = trim((string) get_option('fides_wallet_catalog_update_form_url', ''));
        if ($option !== '') {
            return esc_url_raw($option);
        }
        return home_url(self::DEFAULT_UPDATE_FORM_PATH);
    }
    
    /**
     * Render the shortcode
     */
    public function render_shortcode($atts, $content = '') {
        $atts = shortcode_atts(array(
            'type' => '', // Filter by type: personal, organizational, both
            'show_filters' => 'true',
            'show_search' => 'true',
            'columns' => '3',
            'theme' => 'fides', // fides, light, or dark
            'update_form_url' => '',
            // "pilot" renders the server-rendered design overview (cards linking to /wallet/{id}/).
            'design' => '',
            'title' => '',
            'intro' => '',
            'learn' => '',
            'add_url' => '',
            'update_url' => '',
            'cross_url' => '',
        ), $atts, 'fides_wallet_catalog');

        if ($atts['design'] === 'pilot'
            && in_array($atts['type'], array('personal', 'organizational'), true)
            && class_exists('Fides_Wallet_Design')
            && Fides_Wallet_Design::available()) {
            Fides_Wallet_Design::enqueue();
            if (has_action('fides_assistant_enqueue_headless') !== false) {
                do_action('fides_assistant_enqueue_headless');
            }
            return Fides_Wallet_Overview::render(array(
                'type' => (string) $atts['type'],
                'title' => (string) $atts['title'],
                'intro' => (string) $atts['intro'],
                'learn' => (string) $atts['learn'],
                'add_url' => (string) $atts['add_url'],
                'update_url' => (string) ($atts['update_url'] !== '' ? $atts['update_url'] : $atts['update_form_url']),
                'cross_url' => (string) $atts['cross_url'],
                'content' => (string) $content,
            ));
        }
        
        // Enqueue assets
        wp_enqueue_style('fides-wallet-catalog');
        wp_enqueue_style('fides-wallet-catalog-ui-lib');
        wp_enqueue_script('fides-wallet-catalog-ui-lib');
        if (has_action('fides_assistant_enqueue_headless') !== false) {
            do_action('fides_assistant_enqueue_headless');
        }
        wp_enqueue_script('fides-wallet-catalog');

        $update_form_url = $this->resolve_update_form_url((string) $atts['update_form_url']);
        wp_add_inline_script(
            'fides-wallet-catalog',
            'window.fidesWalletCatalog = window.fidesWalletCatalog || {}; window.fidesWalletCatalog.updateFormUrl = ' . wp_json_encode($update_form_url) . ';',
            'before'
        );
        
        // Data attributes for configuration
        $data_attrs = sprintf(
            'data-type="%s" data-show-filters="%s" data-show-search="%s" data-columns="%s" data-theme="%s"',
            esc_attr($atts['type']),
            esc_attr($atts['show_filters']),
            esc_attr($atts['show_search']),
            esc_attr($atts['columns']),
            esc_attr($atts['theme'])
        );
        
        // Build the initial HTML inside the root container. When the master
        // SSR switch is on, this returns: a hidden SSR fallback (visible to
        // crawlers in the raw HTML and to no-JS visitors via a <noscript>
        // <style> rule) plus the visible loading spinner that JS users see
        // until wallet-catalog.js mounts and replaces innerHTML.
        $initial_html = '';
        if (class_exists('Fides_Wallet_Catalog_SSR')) {
            $initial_html = Fides_Wallet_Catalog_SSR::build_initial_html($atts);
        }
        if ($initial_html === '') {
            $initial_html = '<div class="fides-loading">
                    <div class="fides-spinner"></div>
                    <p>Loading wallet catalog...</p>
                </div>';
        }

        return sprintf(
            '<div id="fides-wallet-catalog-root" class="fides-wallet-catalog" %s>%s</div>',
            $data_attrs,
            $initial_html
        );
    }
    
    /**
     * Register options (Settings → FIDES Wallet Catalog)
     */
    public function register_settings() {
        register_setting('fides_wallet_catalog_settings', 'fides_wallet_catalog_organization_catalog_url', array(
            'type' => 'string',
            'default' => 'https://fides.community/ecosystem-explorer/organization-catalog/',
            'sanitize_callback' => 'esc_url_raw',
        ));
        register_setting('fides_wallet_catalog_settings', 'fides_wallet_catalog_use_case_catalog_url', array(
            'type' => 'string',
            'default' => 'https://fides.community/ecosystem-explorer/use-cases/',
            'sanitize_callback' => 'esc_url_raw',
        ));
        register_setting('fides_wallet_catalog_settings', 'fides_wallet_catalog_use_case_aggregated_url', array(
            'type' => 'string',
            'default' => 'https://raw.githubusercontent.com/FIDEScommunity/fides-use-case-catalog/main/data/aggregated.json',
            'sanitize_callback' => 'esc_url_raw',
        ));
        register_setting('fides_wallet_catalog_settings', 'fides_wallet_catalog_blue_pages_url', array(
            'type' => 'string',
            'default' => 'https://fides.community/community-tools/blue-pages',
            'sanitize_callback' => 'esc_url_raw',
        ));
        register_setting('fides_wallet_catalog_settings', 'fides_wallet_catalog_update_form_url', array(
            'type' => 'string',
            'default' => '',
            'sanitize_callback' => 'esc_url_raw',
        ));
    }

    /**
     * Admin menu
     */
    public function add_admin_menu() {
        add_options_page(
            'FIDES Wallet Catalog',
            'FIDES Wallet Catalog',
            'manage_options',
            'fides-wallet-catalog',
            array($this, 'render_admin_page')
        );
    }
    
    /**
     * Admin page
     */
    public function render_admin_page() {
        ?>
        <div class="wrap">
            <h1>FIDES Wallet Catalog</h1>
            
            <p>This plugin displays the FIDES Wallet Catalog on your website. Data is automatically loaded from the <a href="https://github.com/FIDEScommunity/fides-wallet-catalog" target="_blank">FIDES GitHub repository</a>.</p>

            <form method="post" action="options.php">
                <?php settings_fields('fides_wallet_catalog_settings'); ?>
                <h2>Settings</h2>
                <table class="form-table" role="presentation">
                    <tr>
                        <th scope="row"><label for="fides_wallet_catalog_organization_catalog_url">Organization catalog URL</label></th>
                        <td>
                            <input type="url" id="fides_wallet_catalog_organization_catalog_url" name="fides_wallet_catalog_organization_catalog_url"
                                   value="<?php echo esc_attr(get_option('fides_wallet_catalog_organization_catalog_url', 'https://fides.community/ecosystem-explorer/organization-catalog/')); ?>"
                                   class="regular-text">
                            <p class="description">Page URL of the FIDES Organization Catalog. Used for <code>?org=org:…</code> deep links when opening a wallet modal (provider name). Use the same value as in the RP Catalog settings if both plugins are installed.</p>
                        </td>
                    </tr>
                    <tr>
                        <th scope="row"><label for="fides_wallet_catalog_use_case_catalog_url">Use case catalog URL</label></th>
                        <td>
                            <input type="url" id="fides_wallet_catalog_use_case_catalog_url" name="fides_wallet_catalog_use_case_catalog_url"
                                   value="<?php echo esc_attr(get_option('fides_wallet_catalog_use_case_catalog_url', 'https://fides.community/ecosystem-explorer/use-cases/')); ?>"
                                   class="regular-text">
                            <p class="description">Page with the use case catalog shortcode. Used for <code>?usecase=…</code> links in the Use cases accordion of the wallet modal.</p>
                        </td>
                    </tr>
                    <tr>
                        <th scope="row"><label for="fides_wallet_catalog_use_case_aggregated_url">Use case catalog data URL</label></th>
                        <td>
                            <input type="url" id="fides_wallet_catalog_use_case_aggregated_url" name="fides_wallet_catalog_use_case_aggregated_url"
                                   value="<?php echo esc_attr(get_option('fides_wallet_catalog_use_case_aggregated_url', 'https://raw.githubusercontent.com/FIDEScommunity/fides-use-case-catalog/main/data/aggregated.json')); ?>"
                                   class="regular-text">
                            <p class="description">Raw <code>aggregated.json</code> of the use case catalog. Used to reverse-link use cases that reference this wallet.</p>
                        </td>
                    </tr>
                    <tr>
                        <th scope="row"><label for="fides_wallet_catalog_blue_pages_url">Blue Pages URL</label></th>
                        <td>
                            <input type="url" id="fides_wallet_catalog_blue_pages_url" name="fides_wallet_catalog_blue_pages_url"
                                   value="<?php echo esc_attr(get_option('fides_wallet_catalog_blue_pages_url', 'https://fides.community/community-tools/blue-pages')); ?>"
                                   class="regular-text">
                            <p class="description">Base URL for Blue Pages DID lookups (trailing slash optional).</p>
                        </td>
                    </tr>
                    <tr>
                        <th scope="row"><label for="fides_wallet_catalog_update_form_url">Wallet update form page URL</label></th>
                        <td>
                            <input type="url" id="fides_wallet_catalog_update_form_url" name="fides_wallet_catalog_update_form_url"
                                   value="<?php echo esc_attr(get_option('fides_wallet_catalog_update_form_url', '')); ?>"
                                   class="regular-text"
                                   placeholder="<?php echo esc_attr(home_url(self::DEFAULT_UPDATE_FORM_PATH)); ?>">
                            <p class="description">Page with <code>[fides_wallet_update_form]</code>. Used for the &quot;Suggest an update&quot; pencil in the wallet modal (logged-in users only).</p>
                        </td>
                    </tr>
                    <tr>
                        <th scope="row"><label for="<?php echo esc_attr(Fides_Wallet_Catalog_SSR::OPTION_PERSONAL_URL); ?>">Personal wallets page path</label></th>
                        <td>
                            <input type="text" id="<?php echo esc_attr(Fides_Wallet_Catalog_SSR::OPTION_PERSONAL_URL); ?>" name="<?php echo esc_attr(Fides_Wallet_Catalog_SSR::OPTION_PERSONAL_URL); ?>"
                                   value="<?php echo esc_attr(get_option(Fides_Wallet_Catalog_SSR::OPTION_PERSONAL_URL, Fides_Wallet_Catalog_SSR::DEFAULT_PERSONAL_PATH)); ?>"
                                   class="regular-text">
                            <p class="description">Absolute path of the page hosting <code>[fides_wallet_catalog type="personal"]</code>. Used by the SSR / SEO core to build canonical deeplink URLs and the sitemap. Default: <code><?php echo esc_html(Fides_Wallet_Catalog_SSR::DEFAULT_PERSONAL_PATH); ?></code></p>
                        </td>
                    </tr>
                    <tr>
                        <th scope="row"><label for="<?php echo esc_attr(Fides_Wallet_Catalog_SSR::OPTION_BUSINESS_URL); ?>">Business wallets page path</label></th>
                        <td>
                            <input type="text" id="<?php echo esc_attr(Fides_Wallet_Catalog_SSR::OPTION_BUSINESS_URL); ?>" name="<?php echo esc_attr(Fides_Wallet_Catalog_SSR::OPTION_BUSINESS_URL); ?>"
                                   value="<?php echo esc_attr(get_option(Fides_Wallet_Catalog_SSR::OPTION_BUSINESS_URL, Fides_Wallet_Catalog_SSR::DEFAULT_BUSINESS_PATH)); ?>"
                                   class="regular-text">
                            <p class="description">Absolute path of the page hosting <code>[fides_wallet_catalog type="organizational"]</code>. Default: <code><?php echo esc_html(Fides_Wallet_Catalog_SSR::DEFAULT_BUSINESS_PATH); ?></code></p>
                        </td>
                    </tr>
                </table>
                <?php submit_button(); ?>
            </form>

            <hr>

            <h2>Shortcode Usage</h2>
                <p>Use the following shortcode to display the wallet catalog:</p>
                <code>[fides_wallet_catalog]</code>
                
                <h3>Options</h3>
                <table class="widefat" style="max-width: 800px;">
                    <thead>
                        <tr>
                            <th>Attribute</th>
                            <th>Values</th>
                            <th>Description</th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr>
                            <td><code>type</code></td>
                            <td>personal, organizational, both</td>
                            <td>Filter by wallet type</td>
                        </tr>
                        <tr>
                            <td><code>show_filters</code></td>
                            <td>true, false</td>
                            <td>Show/hide filters</td>
                        </tr>
                        <tr>
                            <td><code>show_search</code></td>
                            <td>true, false</td>
                            <td>Show/hide search bar</td>
                        </tr>
                        <tr>
                            <td><code>columns</code></td>
                            <td>1, 2, 3, 4</td>
                            <td>Number of columns</td>
                        </tr>
                        <tr>
                            <td><code>theme</code></td>
                            <td>fides, light, dark</td>
                            <td>Color theme (fides = FIDES brand colors)</td>
                        </tr>
                        <tr>
                            <td><code>update_form_url</code></td>
                            <td>URL</td>
                            <td>Override wallet update form page URL for modal edit links</td>
                        </tr>
                    </tbody>
                </table>
                
                <h3>Examples</h3>
                <p><code>[fides_wallet_catalog]</code> - Default with FIDES theme</p>
                <p><code>[fides_wallet_catalog type="personal" columns="2"]</code> - Personal wallets only, 2 columns</p>
                <p><code>[fides_wallet_catalog theme="dark"]</code> - Dark theme variant</p>
        </div>
        <?php
    }
}

/**
 * @param array<int, string> $vars
 * @return array<int, string>
 */
function fides_wallet_catalog_share_query_vars(array $vars): array {
    $vars[] = 'wallet';
    $vars[] = 'fides_wallet_share';
    return $vars;
}

function fides_wallet_catalog_page_id_from_path(string $path): int {
    $path = trim($path, '/');
    if ($path === '') {
        return 0;
    }
    $page = get_page_by_path($path);
    if ($page instanceof WP_Post) {
        return (int) $page->ID;
    }
    $segments = explode('/', $path);
    $leaf = end($segments);
    if (is_string($leaf) && $leaf !== '') {
        $page = get_page_by_path($leaf);
        if ($page instanceof WP_Post) {
            return (int) $page->ID;
        }
    }
    return 0;
}

function fides_wallet_catalog_share_page_id_for_item($item): int {
    // Design pilot: one record page serves /wallet/{id}/ for personal and business wallets.
    if (class_exists('Fides_Wallet_Design') && Fides_Wallet_Design::pilot_detail_page_id() > 0) {
        return Fides_Wallet_Design::pilot_detail_page_id();
    }
    $wallet_type = (is_array($item) && isset($item['type'])) ? (string) $item['type'] : '';
    $candidates = $wallet_type === 'organizational'
        ? array(
            fides_wallet_catalog_business_listing_path(),
            '/ecosystem-explorer/business-wallets/',
            '/ecosystem-explorer/organizational-wallets/',
        )
        : array(
            fides_wallet_catalog_personal_listing_path(),
            '/ecosystem-explorer/personal-wallets/',
            '/community-tools/personal-wallets/',
        );
    foreach ($candidates as $path) {
        $page_id = fides_wallet_catalog_page_id_from_path($path);
        if ($page_id > 0) {
            return $page_id;
        }
    }
    return fides_wallet_catalog_any_listing_page_id();
}

function fides_wallet_catalog_any_listing_page_id(): int {
    $personal = fides_wallet_catalog_page_id_from_path(fides_wallet_catalog_personal_listing_path());
    if ($personal > 0) {
        return $personal;
    }
    return fides_wallet_catalog_page_id_from_path(fides_wallet_catalog_business_listing_path());
}

function fides_wallet_catalog_register_share_rewrites(): void {
    $pilot = class_exists('Fides_Wallet_Design') ? Fides_Wallet_Design::pilot_detail_page_id() : 0;
    if ($pilot < 1 && fides_wallet_catalog_any_listing_page_id() < 1) {
        return;
    }
    $share = trim(fides_wallet_catalog_share_path(), '/');
    if ($share === '') {
        return;
    }
    add_rewrite_rule(
        '^' . preg_quote($share, '/') . '/([^/]+)/?$',
        'index.php?fides_wallet_share=1&wallet=$matches[1]',
        'top'
    );
}

function fides_wallet_catalog_maybe_flush_share_rewrites(): void {
    if (get_option('fides_wallet_catalog_share_rewrite') === FIDES_WALLET_CATALOG_SHARE_REWRITE_VERSION) {
        return;
    }
    $has_pilot = class_exists('Fides_Wallet_Design') && Fides_Wallet_Design::pilot_detail_page_id() > 0;
    if (! $has_pilot && fides_wallet_catalog_any_listing_page_id() < 1) {
        return;
    }
    fides_wallet_catalog_register_share_rewrites();
    flush_rewrite_rules(false);
    update_option('fides_wallet_catalog_share_rewrite', FIDES_WALLET_CATALOG_SHARE_REWRITE_VERSION);
}

/**
 * Map /wallet/{id}/ onto the personal or business listing page so the
 * matching shortcode dataset is loaded.
 *
 * @param array<string, mixed> $query_vars
 * @return array<string, mixed>
 */
function fides_wallet_catalog_map_share_request(array $query_vars): array {
    if (empty($query_vars['fides_wallet_share']) || empty($query_vars['wallet'])) {
        return $query_vars;
    }
    $id = sanitize_text_field((string) $query_vars['wallet']);
    $item = null;
    if ($id !== '' && class_exists('Fides_Catalog_Source')) {
        $source = Fides_Catalog_Source::for('wallet');
        if ($source) {
            $found = $source->find_by_id($id);
            if (is_array($found)) {
                $item = $found;
            }
        }
    }
    $page_id = fides_wallet_catalog_share_page_id_for_item($item);
    if ($page_id > 0) {
        $query_vars['page_id'] = $page_id;
        unset($query_vars['pagename'], $query_vars['name']);
    }
    unset($query_vars['fides_wallet_share']);
    return $query_vars;
}

/**
 * LinkedIn ignores ?wallet= on the listing page. Send those listing URLs to
 * the unique path. Update/submit forms also use ?wallet= and must not redirect.
 */
function fides_wallet_catalog_redirect_query_share_urls(): void {
    if (is_admin() || wp_doing_ajax() || (function_exists('wp_is_json_request') && wp_is_json_request())) {
        return;
    }
    if (isset($_SERVER['REQUEST_METHOD']) && strtoupper((string) $_SERVER['REQUEST_METHOD']) !== 'GET') {
        return;
    }
    // phpcs:ignore WordPress.Security.NonceVerification.Recommended
    if (empty($_GET['wallet'])) {
        return;
    }
    $request_uri = isset($_SERVER['REQUEST_URI']) ? wp_unslash((string) $_SERVER['REQUEST_URI']) : '';
    $path = wp_parse_url($request_uri, PHP_URL_PATH);
    if (! fides_wallet_catalog_is_listing_request_path(is_string($path) ? $path : '')) {
        return;
    }
    $share = fides_wallet_catalog_share_path();
    if (is_string($path) && str_starts_with(trailingslashit($path), $share)) {
        return;
    }
    // phpcs:ignore WordPress.Security.NonceVerification.Recommended
    $id = sanitize_text_field(wp_unslash((string) $_GET['wallet']));
    if ($id === '' || strpos($id, '/') !== false) {
        return;
    }
    wp_safe_redirect(home_url($share . rawurlencode($id) . '/'), 301);
    exit;
}

add_action('init', 'fides_wallet_catalog_register_share_rewrites', 6);
add_action('init', 'fides_wallet_catalog_maybe_flush_share_rewrites', 20);
add_filter('query_vars', 'fides_wallet_catalog_share_query_vars');
add_filter('request', 'fides_wallet_catalog_map_share_request');
add_action('template_redirect', 'fides_wallet_catalog_redirect_query_share_urls', 1);

// Initialize plugin
FIDES_Wallet_Catalog::get_instance();

/**
 * The theme paints the body blue for its header. On wallet pages the content area is white, as on the other
 * catalog pages; the spacer behind the transparent header stays blue.
 */
function fides_wallet_catalog_is_wallet_view(string $content): bool {
    return (class_exists('Fides_Wallet_Design') && Fides_Wallet_Design::is_pilot_content($content))
        || has_shortcode($content, 'fides_wallet_submit_form')
        || has_shortcode($content, 'fides_wallet_update_form')
        || has_shortcode($content, 'fides_wallet_catalog_update_form');
}

add_filter('body_class', static function (array $classes): array {
    $post = is_singular() ? get_post() : null;
    if ($post instanceof WP_Post && fides_wallet_catalog_is_wallet_view((string) $post->post_content)) {
        $classes[] = 'fides-wallet-view';
    }
    return $classes;
});

add_action('wp_head', static function (): void {
    $post = is_singular() ? get_post() : null;
    if (! $post instanceof WP_Post || ! fides_wallet_catalog_is_wallet_view((string) $post->post_content)) {
        return;
    }
    echo '<style id="fides-wallet-view">'
        . 'body.fides-wallet-view main#main{display:flow-root;background:var(--theme-palette-color-5,#fff)}'
        . 'body.fides-wallet-view main#main .entry-content>.wp-block-stackable-spacer:first-child{margin-top:0;margin-bottom:0;'
        . 'background:var(--theme-palette-color-1,#0a6ef3);box-shadow:0 0 0 100vmax var(--theme-palette-color-1,#0a6ef3);clip-path:inset(0 -100vmax)}'
        // The theme limits page content to its content width; the wallet views use the 1440px frame of the design.
        . 'body.fides-wallet-view .entry-content>:is(.fides-ds.fides-cx,.fides-wallet-submission-root,.fides-wallet-form-intro)'
        . '{max-width:none!important;width:auto!important;margin-inline:0!important}'
        . "</style>\n";
}, 100);
