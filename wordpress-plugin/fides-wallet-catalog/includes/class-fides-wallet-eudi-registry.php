<?php
/**
 * European Commission EUDI Wallet register data ("eudiRegistry" in the aggregated catalog): badge rules, labels and
 * the "EUDI Registry" section of the record page. Overview, filter and record page all use this class.
 * The data is EC data only; the iGrant landscape overlay stays in its own section.
 *
 * @package fides-wallet-catalog
 */

if (! defined('ABSPATH')) {
    exit;
}

final class Fides_Wallet_EUDI_Registry {

    private const CHEVRON = '<svg class="fides-cx-eudireg__chevron" aria-hidden="true" focusable="false" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>';

    /**
     * Stored freshness is not enough. A cached aggregate can keep saying current after the crawler stops.
     * NextUpdate is used when the source published one. Otherwise the last successful check may be at most 48 hours old:
     * the crawl runs daily, and the WordPress cache can lag by up to 6 hours.
     */
    public static function freshness(array $data): string {
        $stored = (string) ($data['freshness'] ?? '');
        if ($stored !== 'current') {
            return $stored !== '' ? $stored : 'unknown';
        }
        $now = time();
        foreach ((array) ($data['sources'] ?? array()) as $source) {
            if (! is_array($source) || empty($source['nextUpdate'])) {
                continue;
            }
            $next = strtotime((string) $source['nextUpdate']);
            if ($next && $next < $now) {
                return 'stale';
            }
        }
        $verified = ! empty($data['lastVerifiedAt']) ? strtotime((string) $data['lastVerifiedAt']) : false;
        if (! $verified || $verified < $now - 48 * HOUR_IN_SECONDS) {
            return 'stale';
        }
        return 'current';
    }

    /** @return array<string, mixed>|null */
    public static function data(array $wallet): ?array {
        $data = $wallet['eudiRegistry'] ?? null;
        return is_array($data) && ! empty($data['solutionId']) ? $data : null;
    }

    /**
     * Listing badge used by the catalog filter: "certified", "candidate" or ''.
     * Certified needs an active version from the certified register; an "active" status on the candidate
     * register never counts as certification. Stale data does not change this filter value.
     */
    public static function badge(array $wallet): string {
        $data = self::data($wallet);
        if ($data === null) {
            return '';
        }
        $listing = (string) ($data['listingStatus'] ?? '');
        if ($listing !== 'certified' && $listing !== 'candidate') {
            return '';
        }
        foreach (self::versions($data) as $version) {
            if (($version['register'] ?? '') === $listing && ($version['statusCode'] ?? '') === 'active') {
                return $listing;
            }
        }
        return '';
    }

    /**
     * Status shown on the record and the card. Suspension and withdrawal win over a stale check.
     * A stale check hides an unqualified current candidate or certified badge.
     */
    public static function display_status(array $wallet): string {
        $data = self::data($wallet);
        if ($data === null) {
            return '';
        }
        $version = self::primary_version($data);
        $code    = (string) ($version['statusCode'] ?? '');
        if ($code === 'suspended' || $code === 'withdrawn') {
            return $code;
        }
        if (self::freshness($data) !== 'current') {
            return 'stale';
        }
        $badge = self::badge($wallet);
        if ($badge !== '') {
            return $badge;
        }
        return $code !== '' ? $code : '';
    }

    public static function badge_label(string $badge): string {
        $d = 'fides-wallet-catalog';
        $labels = array(
            'certified' => __('EUDI Certified', $d),
            'candidate' => __('EUDI Candidate', $d),
            'suspended' => __('Suspended', $d),
            'withdrawn' => __('Withdrawn', $d),
            'stale'     => __('Update delayed', $d),
        );
        return $labels[ $badge ] ?? '';
    }

    public static function badge_html(array $wallet): string {
        $badge = self::display_status($wallet);
        $label = self::badge_label($badge);
        return $label === '' ? ''
            : '<span class="fides-cx-eudireg-badge fides-cx-eudireg-badge--' . esc_attr($badge) . '">' . esc_html($label) . '</span>';
    }

    /** Consolidated text of Regulation (EU) No 910/2014 (version of 18 October 2024), opened at Article 5a. */
    const EIDAS_ARTICLE_5A = 'https://eur-lex.europa.eu/legal-content/EN/TXT/HTML/?uri=CELEX:02014R0910-20241018#art_5a';

    /**
     * Official description as published on the eIDAS Dashboard and the provisions of Article 5a it rests on.
     * Every reference was checked against the consolidated text. One differs from the Dashboard: additional national
     * functionality is provided for in Article 5a(7), while the Dashboard cites 5a(21), which is about accessibility.
     *
     * @return array<string, array{0:string,1:list<string>}>
     */
    public static function functionality_details(): array {
        $d = 'fides-wallet-catalog';
        return array(
            'issuance'                             => array(__('Issuance of PID, (Q)EAA, certificates to the wallet', $d), array('5a(5)(a)(i)')),
            'rp_request_validation'                => array(__('Relying-party request and validation', $d), array('5a(5)(a)(ii)')),
            'presentation_selective_disclosure'    => array(__('Presentation and selective disclosure, online and offline', $d), array('5a(5)(a)(iii)')),
            'data_model'                           => array(__('PID and EAA data model', $d), array('5a(4)(a)')),
            'rp_authentication'                    => array(__('Relying-party authentication and identification', $d), array('5a(5)(a)(vii)', '5a(5)(c)')),
            'wallet_authenticity'                  => array(__('Wallet authenticity and validity verification', $d), array('5a(5)(a)(viii)', '5a(8)(a)')),
            'ms_validation'                        => array(__('Member-State validation mechanisms', $d), array('5a(8)')),
            'disclosure_policy'                    => array(__('Embedded disclosure policy signalling', $d), array('5a(5)(e)')),
            'qes_qeseal'                           => array(__('QES and QESeal creation', $d), array('5a(5)(a)(xi)', '5a(4)(e)')),
            'loa_high'                             => array(__('LoA-high identity proofing, eID means management, authentication', $d), array('5a(5)(d)')),
            'onboarding_security'                  => array(__('Onboarding, security-relevant part', $d), array('5a(5)(a)(v)', '5a(24)')),
            'separation_security'                  => array(__('Logical separation, security boundary', $d), array('5a(14)')),
            'separation_data_protection'           => array(__('Logical separation, data-protection residue', $d), array('5a(14)')),
            'transaction_log'                      => array(__('Transaction log and dashboard', $d), array('5a(4)(d)(i)')),
            'erasure_request'                      => array(__('Erasure request', $d), array('5a(5)(a)(ix)', '5a(4)(d)(ii)')),
            'report_rp_to_dpa'                     => array(__('Report relying party to DPA', $d), array('5a(5)(a)(x)', '5a(4)(d)(iii)')),
            'trust_mark'                           => array(__('Trust Mark display', $d), array('5a(5)(a)(iv)')),
            'pseudonyms'                           => array(__('Pseudonyms', $d), array('5a(4)(b)')),
            'wallet_to_wallet'                     => array(__('Wallet-to-wallet interaction', $d), array('5a(4)(c)', '5a(5)(a)(vi)')),
            'data_portability'                     => array(__('Data download and portability', $d), array('5a(4)(f)', '5a(4)(g)')),
            'national_functionality'               => array(__('Additional national functionality', $d), array('5a(7)')),
            'cybersecurity'                        => array(__('Cybersecurity', $d), array('5a(12)')),
            'data_protection'                      => array(__('Data protection', $d), array('5a(14)', '5a(16)', '5a(17)')),
        );
    }

    /** Short labels from the Paper matrix, keyed by the register functionality id. @return array<string, string> */
    public static function functionality_short_labels(): array {
        $d = 'fides-wallet-catalog';
        return array(
            'issuance'                          => __('Issue PID, attestations and certificates', $d),
            'rp_request_validation'             => __('Check relying party requests', $d),
            'presentation_selective_disclosure' => __('Share selected data online and offline', $d),
            'data_model'                        => __('PID and EAA data model', $d),
            'rp_authentication'                 => __('Identify and authenticate relying parties', $d),
            'wallet_authenticity'               => __('Verify wallet authenticity and validity', $d),
            'ms_validation'                     => __('Member State validation', $d),
            'disclosure_policy'                 => __('Signal disclosure policies', $d),
            'qes_qeseal'                        => __('Qualified signatures and seals', $d),
            'loa_high'                          => __('High-assurance identity checks and authentication', $d),
            'onboarding_security'               => __('Secure onboarding', $d),
            'separation_security'               => __('Separate security functions', $d),
            'separation_data_protection'        => __('Separate personal data', $d),
            'transaction_log'                   => __('Transaction log and dashboard', $d),
            'erasure_request'                   => __('Request data erasure', $d),
            'report_rp_to_dpa'                  => __('Report a relying party to the DPA', $d),
            'trust_mark'                        => __('Display the trust mark', $d),
            'pseudonyms'                        => __('Use pseudonyms', $d),
            'wallet_to_wallet'                  => __('Wallet-to-wallet exchange', $d),
            'data_portability'                  => __('Download and transfer data', $d),
            'national_functionality'            => __('National functionality', $d),
            'cybersecurity'                     => __('Cybersecurity', $d),
            'data_protection'                   => __('Data protection', $d),
        );
    }

    /** Certified before candidate, active before the rest, then the highest version. @return list<array<string, mixed>> */
    private static function versions(array $data): array {
        $versions = array_values(array_filter((array) ($data['versions'] ?? array()), 'is_array'));
        usort($versions, static function (array $a, array $b): int {
            $rank = static function (array $v): int {
                return (($v['register'] ?? '') === 'certified' ? 0 : 2) + (($v['statusCode'] ?? '') === 'active' ? 0 : 1);
            };
            $number = static function (array $v): string {
                return ltrim((string) ($v['version'] ?? ''), 'vV');
            };
            return ($rank($a) <=> $rank($b)) ?: version_compare($number($b), $number($a));
        });
        return $versions;
    }

    /** @return array<string, mixed> */
    private static function primary_version(array $data): array {
        $versions = self::versions($data);
        return $versions[0] ?? array();
    }

    private static function status_label(array $version): string {
        $d      = 'fides-wallet-catalog';
        $labels = array(
            'active'    => __('Active', $d),
            'suspended' => __('Suspended', $d),
            'withdrawn' => __('Withdrawn', $d),
        );
        $code = (string) ($version['statusCode'] ?? '');
        if (isset($labels[ $code ])) {
            return $labels[ $code ];
        }
        $uri = rtrim((string) ($version['upstreamStatus'] ?? ''), '/');
        $tail = (string) preg_replace('~^.*[/:]~', '', $uri);
        return $tail !== '' ? $tail : __('Not provided', $d);
    }

    private static function register_label(string $register): string {
        return $register === 'certified'
            ? __('Certified wallet list', 'fides-wallet-catalog')
            : __('Candidate list', 'fides-wallet-catalog');
    }

    private static function date_label(string $iso): string {
        $ts = $iso !== '' ? strtotime($iso) : false;
        return $ts ? date_i18n('j M Y', $ts, true) : '';
    }

    private static function link(string $url, string $text): string {
        $url = Fides_Wallet_Design::http_url($url);
        return $url === '' ? esc_html($text)
            : '<a href="' . esc_url($url) . '" target="_blank" rel="noopener">' . esc_html($text) . '<span aria-hidden="true"> ↗</span><span class="fides-ds-visually-hidden"> ' . esc_html__('(opens in a new tab)', 'fides-wallet-catalog') . '</span></a>';
    }

    private static function meaningful(string $value): bool {
        $value = trim($value);
        return $value !== '' && ! preg_match('/^to be added later\.?$/i', $value);
    }

    /** @return array{yes:int,total:int} */
    private static function counts(array $version, string $field): array {
        $list = self::functionality_rows($version);
        $yes  = 0;
        foreach ($list as $row) {
            if (($row[ $field ] ?? null) === true) {
                $yes++;
            }
        }
        return array('yes' => $yes, 'total' => count($list));
    }

    /**
     * All known functionalities, in the official order. Missing register values stay unknown.
     *
     * @return list<array{id:string,supported:mixed,certified:mixed}>
     */
    private static function functionality_rows(array $version): array {
        $by_id = array();
        foreach ((array) ($version['functionalities'] ?? array()) as $item) {
            if (is_array($item) && isset($item['id'])) {
                $by_id[ (string) $item['id'] ] = $item;
            }
        }
        $rows = array();
        foreach (array_keys(self::functionality_short_labels()) as $id) {
            $item   = $by_id[ $id ] ?? array();
            $rows[] = array(
                'id'        => $id,
                'supported' => array_key_exists('supported', $item) ? $item['supported'] : null,
                'certified' => array_key_exists('certified', $item) ? $item['certified'] : null,
            );
            unset($by_id[ $id ]);
        }
        foreach ($by_id as $id => $item) {
            $rows[] = array(
                'id'        => (string) $id,
                'supported' => array_key_exists('supported', $item) ? $item['supported'] : null,
                'certified' => array_key_exists('certified', $item) ? $item['certified'] : null,
            );
        }
        return $rows;
    }

    /**
     * Same 18px status marks as Interop Profiles. Copied here so the wallet page
     * does not depend on that plugin at runtime.
     * Yes and No use the colours named for this registry matrix. Not provided
     * keeps the existing neutral Interop colours.
     */
    private static function mark_icon(string $status): string {
        $icons = array(
            'yes'     => array('#DDF5EA', '#117550', 'M4.7 9.2L7.6 12L13.3 6'),
            'no'      => array('#E9EFF6', '#415979', 'M5.2 9H12.8'),
            'unknown' => array('#F3F5F8', '#475F79', 'M6.5 6.7a2.5 2.5 0 1 1 4.1 1.8Q9 9.4 9 10.5M9 13h.01'),
        );
        list($fill, $stroke, $path) = $icons[ $status ];
        return '<svg class="fides-cx-eudireg__icon" width="18" height="18" viewBox="0 0 18 18" aria-hidden="true" focusable="false">'
            . '<circle cx="9" cy="9" r="9" fill="' . $fill . '"/>'
            . '<path d="' . $path . '" fill="none" stroke="' . $stroke . '" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>'
            . '</svg>';
    }

    private static function mark($value, string $kind): string {
        $d = 'fides-wallet-catalog';
        if ($value === true) {
            $status = 'yes';
            $text   = __('Yes', $d);
        } elseif ($value === false) {
            $status = 'no';
            $text   = __('No', $d);
        } else {
            $status = 'unknown';
            $text   = __('Not provided', $d);
        }
        return '<span class="fides-cx-mark fides-cx-mark--' . $status . '">' . self::mark_icon($status)
            . '<span class="fides-cx-eudireg__marktext">' . esc_html($text) . '</span>'
            . '<span class="fides-ds-visually-hidden"> ' . esc_html($kind . ': ' . $text) . '</span></span>';
    }

    private static function list_value(?array $version): string {
        if ($version === null || (string) ($version['version'] ?? '') === '') {
            return __('Not listed', 'fides-wallet-catalog');
        }
        return self::status_label($version) . ' · ' . sprintf(
            /* translators: %s: wallet version number. */
            __('Version %s', 'fides-wallet-catalog'),
            (string) $version['version']
        );
    }

    /** @return array<string, mixed>|null */
    private static function version_on(array $data, string $register, string $number): ?array {
        foreach (self::versions($data) as $version) {
            if (($version['register'] ?? '') === $register && (string) ($version['version'] ?? '') === $number) {
                return $version;
            }
        }
        return null;
    }

    private static function note_html(string $notes): string {
        if (! self::meaningful($notes)) {
            return '';
        }
        $html = esc_html($notes);
        return (string) preg_replace_callback('~https://[^\s<]+~', static function (array $match): string {
            $url = Fides_Wallet_Design::http_url(html_entity_decode($match[0], ENT_QUOTES, 'UTF-8'));
            return $url === '' ? $match[0] : self::link($url, $url);
        }, $html);
    }

    private static function provider_key(array $provider): string {
        $id = trim((string) ($provider['registrationIdentifier'] ?? ''));
        if ($id !== '') {
            return 'id:' . strtolower($id);
        }
        return 'name:' . strtolower(trim((string) ($provider['name'] ?? '')));
    }

    private static function provider_status(array $provider, string $field, string $label): string {
        $d = 'fides-wallet-catalog';
        // Absent means the provider list was never verified: that is unknown, not "not listed".
        $value = array_key_exists($field, $provider) ? (bool) $provider[ $field ] : null;
        $text  = $value === null ? __('Not provided', $d) : ($value ? __('Listed', $d) : __('Not listed', $d));
        $icon  = $value === null ? 'unknown' : ($value ? 'yes' : 'no');
        return '<div class="fides-cx-eudireg__row"><dt>' . esc_html($label) . '</dt><dd>' . self::mark_icon($icon) . '<span>' . esc_html($text) . '</span></dd></div>';
    }

    private static function provider_html(array $provider, string $role): string {
        $d    = 'fides-wallet-catalog';
        $name = trim((string) ($provider['name'] ?? ''));
        if ($name === '') {
            return '';
        }
        $website = Fides_Wallet_Design::http_url((string) ($provider['websiteUrl'] ?? ''));
        $org     = ! empty($provider['organizationId']) ? Fides_Wallet_Design::organization_url_by_id((string) $provider['organizationId']) : '';
        if ($org !== '') {
            $title = '<a href="' . esc_url($org) . '">' . esc_html($name) . '</a>';
        } elseif ($website !== '') {
            $title = self::link($website, $name);
        } else {
            $title = esc_html($name);
        }
        $html = '<div class="fides-cx-eudireg__providerblock"><p class="fides-cx-eudireg__label">' . esc_html($role) . '</p>'
            . '<p class="fides-cx-eudireg__provider" data-no-translation>' . $title . '</p>';
        $reg = trim((string) ($provider['registrationIdentifier'] ?? ''));
        if ($reg !== '') {
            $html .= '<p class="fides-cx-eudireg__id" data-no-translation>' . esc_html($reg) . '</p>';
        }
        $trade = trim((string) ($provider['tradeName'] ?? ''));
        if (self::meaningful($trade) && strcasecmp($trade, $name) !== 0) {
            $html .= '<p class="fides-cx-eudireg__trade">' . esc_html__('Trade name', $d) . ' · <span data-no-translation>' . esc_html($trade) . '</span></p>';
        }
        if ($org !== '' && $website !== '') {
            $html .= '<p class="fides-cx-eudireg__trade">' . self::link($website, __('Official website', $d)) . '</p>';
        }
        return $html . '<dl class="fides-cx-eudireg__statuses">'
            . self::provider_status($provider, 'inCandidateProviderList', __('Candidate provider list', $d))
            . self::provider_status($provider, 'inTrustedProviderList', __('Trusted provider list', $d))
            . '</dl></div>';
    }

    private static function providers_html(array $version): string {
        $d      = 'fides-wallet-catalog';
        $wallet = isset($version['walletProvider']) && is_array($version['walletProvider']) ? $version['walletProvider'] : array();
        $pids   = array_values(array_filter((array) ($version['pidProviders'] ?? array()), 'is_array'));
        $role   = __('Wallet provider', $d);
        if ($wallet && self::provider_key($wallet) !== 'name:') {
            foreach ($pids as $index => $pid) {
                // One block only when it is the same organisation with the same statuses.
                if (self::provider_key($pid) === self::provider_key($wallet)
                    && ($pid['inCandidateProviderList'] ?? null) === ($wallet['inCandidateProviderList'] ?? null)
                    && ($pid['inTrustedProviderList'] ?? null) === ($wallet['inTrustedProviderList'] ?? null)) {
                    $role = __('Wallet provider and PID provider', $d);
                    unset($pids[ $index ]);
                    break;
                }
            }
        }
        $html = $wallet ? self::provider_html($wallet, $role) : '';
        foreach ($pids as $pid) {
            $html .= self::provider_html($pid, __('PID provider', $d));
        }
        return $html;
    }

    private static function fact(string $label, string $value_html): string {
        if ($value_html === '') {
            return '';
        }
        return '<div class="fides-cx-eudireg__fact"><dt>' . esc_html($label) . '</dt><dd>' . $value_html . '</dd></div>';
    }

    private static function explanation(array $data, array $version, string $display): array {
        $d       = 'fides-wallet-catalog';
        $number  = (string) ($version['version'] ?? '');
        $listing = (string) ($data['listingStatus'] ?? '');
        if ($display === 'suspended') {
            return array(
                __('Certification suspended', $d),
                __('Certification for this version is suspended. Check the register before relying on it.', $d),
            );
        }
        if ($display === 'withdrawn') {
            return array(
                __('Certification withdrawn', $d),
                __('Certification for this version has been withdrawn.', $d),
            );
        }
        if ($display === 'stale') {
            return array(
                __('Registry data may be out of date', $d),
                __('The latest check failed. The information below reflects the last successful check.', $d),
            );
        }
        if ($display === 'certified') {
            $scope = self::counts($version, 'certified');
            $text  = __('This version appears on the certified wallet list with an active certification.', $d);
            if ($number !== '') {
                /* translators: 1: version, 2: certified functionality count, 3: functionality count. */
                $text .= ' ' . sprintf(__('Certification applies to version %1$s. %2$d of %3$d functionalities are marked certified for this version.', $d), $number, $scope['yes'], $scope['total']);
            }
            return array(__('Certification confirmed', $d), $text);
        }
        if ($listing === 'not_listed') {
            return array(
                __('No longer on the official lists', $d),
                __('This solution was registered before and is no longer on the candidate or certified wallet list.', $d),
            );
        }
        return array(
            __('What does candidate status mean?', $d),
            __('The European Commission lists this version as a candidate. An active listing does not confirm eIDAS certification.', $d),
        );
    }

    private static function warning_html(array $data, string $display): string {
        $d    = 'fides-wallet-catalog';
        $html = '';
        if ($display === 'suspended' || $display === 'withdrawn') {
            $text = $display === 'suspended'
                ? __('Certification for this version is suspended. Check the register before relying on it.', $d)
                : __('Certification for this version has been withdrawn.', $d);
            $html .= '<p class="fides-cx-eudireg__warn fides-cx-eudireg__warn--' . esc_attr($display) . '" role="status">' . esc_html($text) . '</p>';
        }
        if (self::freshness($data) === 'current') {
            return $html;
        }
        $checked = self::date_label((string) ($data['lastVerifiedAt'] ?? ''));
        /* translators: %s: date of the last successful check. */
        $stale = $checked !== ''
            ? sprintf(__('Registry data may be out of date. The latest check failed. The information below reflects the last successful check on %s.', $d), $checked)
            : __('Registry data may be out of date. The latest check failed. The information below reflects the last successful check.', $d);
        $html .= '<p class="fides-cx-eudireg__warn fides-cx-eudireg__warn--stale" role="status">' . esc_html($stale) . '</p>';
        return $html;
    }

    private static function functionalities_html(array $version, string $panel_id): string {
        $d       = 'fides-wallet-catalog';
        $short   = self::functionality_short_labels();
        $details = self::functionality_details();
        $rows    = self::functionality_rows($version);
        $sup     = self::counts($version, 'supported');
        $cert    = self::counts($version, 'certified');
        /* translators: 1: supported count, 2: functionality count, 3: certified count. */
        $summary = sprintf(__('%1$d of %2$d supported · %3$d certified', $d), $sup['yes'], $sup['total'], $cert['yes']);

        $body      = '';
        $templates = '';
        foreach ($rows as $row) {
            $id     = $row['id'];
            $label  = $short[ $id ] ?? $id;
            $button = '';
            if (isset($details[ $id ])) {
                $key    = 'eudi-info-' . sanitize_key($id);
                /* translators: %s: wallet functionality. */
                $button     = self::info_button($key, sprintf(__('Official description: %s', $d), $label));
                $templates .= self::functionality_popup($key, $label, $details[ $id ], $id);
            }
            $body .= '<tr><th scope="row"><span class="fides-cx-eudireg__fn"><span class="fides-cx-eudireg__fnname">' . esc_html($label) . '</span>' . $button . '</span></th>'
                . '<td>' . self::mark($row['supported'], __('Supported', $d)) . '</td>'
                . '<td>' . self::mark($row['certified'], __('Certified', $d)) . '</td></tr>';
        }

        return '<details class="fides-cx-eudireg__fold">'
            . '<summary aria-expanded="false"><span><span class="fides-cx-eudireg__foldtitle">' . esc_html__('Wallet functionalities', $d) . '</span>'
            . '<span class="fides-cx-eudireg__foldmeta">' . esc_html($summary) . '</span></span>' . self::CHEVRON . '</summary>'
            . '<div class="fides-cx-eudireg__panel" id="' . esc_attr($panel_id) . '">'
            . '<ul class="fides-cx-eudireg__legend"><li>' . self::mark(true, __('Supported', $d)) . '</li><li>' . self::mark(false, __('Supported', $d)) . '</li><li>' . self::mark(null, __('Supported', $d)) . '</li></ul>'
            . '<table class="fides-cx-eudireg__matrix"><thead><tr><th scope="col">' . esc_html__('Functionality', $d) . '</th><th scope="col">' . esc_html__('Supported', $d) . '</th><th scope="col">' . esc_html__('Certified', $d) . '</th></tr></thead><tbody>'
            . $body . '</tbody></table>' . $templates
            . '</div></details>';
    }

    private static function info_button(string $key, string $label): string {
        return '<button type="button" class="fides-cx-eudireg__info" data-eudi-info="' . esc_attr($key) . '" aria-haspopup="dialog" aria-expanded="false" aria-label="' . esc_attr($label) . '">'
            . '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" focusable="false"><circle cx="8" cy="8" r="6.6"/><path d="M8 7.5v4M8 4.7v.25"/></svg></button>';
    }

    /** Content of one popup. It stays in a template until the button is used. */
    private static function popup(string $key, string $title, string $body_html): string {
        return '<template id="' . esc_attr($key) . '" data-eudi-title="' . esc_attr($title) . '">' . $body_html . '</template>';
    }

    private static function functionality_popup(string $key, string $title, array $detail, string $id): string {
        $d     = 'fides-wallet-catalog';
        $links = '';
        foreach ($detail[1] as $reference) {
            /* translators: %s: article number of the eIDAS Regulation. */
            $links .= '<li>' . self::link(self::EIDAS_ARTICLE_5A, sprintf(__('eIDAS · Article %s', $d), $reference)) . '</li>';
        }
        $note = $id === 'national_functionality'
            ? '<p class="fides-cx-eudireg__popnote">' . esc_html__('The eIDAS Dashboard cites Article 5a(21) here. Additional national functionalities are provided for in Article 5a(7).', $d) . '</p>'
            : '';
        return self::popup(
            $key,
            $title,
            '<div class="fides-cx-eudireg__popblock"><p class="fides-cx-eudireg__poplabel">' . esc_html__('Official description', $d) . '</p><p>' . esc_html($detail[0]) . '</p></div>'
            . '<div class="fides-cx-eudireg__popblock"><p class="fides-cx-eudireg__poplabel">' . esc_html__('Legal reference', $d) . '</p><ul class="fides-cx-eudireg__refs">' . $links . '</ul>' . $note . '</div>'
        );
    }

    /** One value per line, for names and versions that come in more than one. */
    private static function value_list(array $values): string {
        $values = array_values(array_unique(array_filter(array_map('strval', $values), array(__CLASS__, 'meaningful_value'))));
        return implode('', array_map(static function (string $value): string {
            return '<span class="fides-cx-eudireg__value" data-no-translation>' . esc_html($value) . '</span>';
        }, $values));
    }

    public static function meaningful_value(string $value): bool {
        return self::meaningful($value);
    }

    /** Verification state of one source list, so a delayed or failed check never shows as verified. */
    private static function source_state(array $source): string {
        if (empty($source['signatureVerified']) || (isset($source['chainVerified']) && ! $source['chainVerified'])
            || (isset($source['revocation']) && $source['revocation'] !== 'good')) {
            return 'unverified';
        }
        $check = array('freshness' => $source['freshness'] ?? 'current', 'lastVerifiedAt' => $source['lastVerifiedAt'] ?? '', 'sources' => array($source));
        return self::freshness($check) === 'current' ? 'verified' : 'delayed';
    }

    private static function sources_html(array $data): string {
        $d         = 'fides-wallet-catalog';
        $rows      = '';
        $templates = '';
        foreach ((array) ($data['sources'] ?? array()) as $source) {
            if (! is_array($source)) {
                continue;
            }
            $register = (string) ($source['register'] ?? '');
            $label    = $register === 'certified' ? __('Certified wallets', $d) : __('Candidate wallets', $d);
            $url      = Fides_Wallet_Design::http_url((string) ($source['url'] ?? ''));
            $state    = self::source_state($source);
            $status   = array(
                'verified'   => array('yes', __('Verified', $d), __('Signature verified', $d)),
                'delayed'    => array('unknown', __('Update delayed', $d), __('Signature verified at the last successful check', $d)),
                'unverified' => array('unknown', __('Not verified', $d), __('Signature not verified', $d)),
            )[ $state ];
            $key = 'eudi-source-' . sanitize_key($register);

            $meta = '';
            foreach (array(
                __('List number', $d)  => (string) ($source['sequenceNumber'] ?? ''),
                __('Issued', $d)       => self::date_label((string) ($source['issuedAt'] ?? '')),
                __('Last checked', $d) => self::date_label((string) ($source['lastVerifiedAt'] ?? '')),
                __('Next update', $d)  => self::date_label((string) ($source['nextUpdate'] ?? '')),
                __('Certificate chain', $d) => ! empty($source['chainVerified']) ? __('Verified', $d) : '',
                __('Revocation check', $d)  => ($source['revocation'] ?? '') === 'good' ? __('Good (OCSP)', $d) : '',
            ) as $term => $value) {
                if ($value !== '') {
                    $meta .= '<div><dt>' . esc_html($term) . '</dt><dd>' . esc_html($value) . '</dd></div>';
                }
            }
            $anchor = ($source['anchoring'] ?? '') === 'awl' ? __('EU Anchor Wallet List', $d)
                : (($source['anchoring'] ?? '') !== '' ? __('Pinned European Commission certificate', $d) : '');
            $popup  = '<p class="fides-cx-eudireg__popstate fides-cx-eudireg__popstate--' . esc_attr($state) . '">' . self::mark_icon($status[0]) . '<span>' . esc_html($status[2]) . '</span></p>'
                . ($meta !== '' ? '<dl class="fides-cx-eudireg__popmeta">' . $meta . '</dl>' : '')
                . ($anchor !== '' ? '<div class="fides-cx-eudireg__popblock"><p class="fides-cx-eudireg__poplabel">' . esc_html__('Trust anchor', $d) . '</p><p>' . esc_html($anchor) . '</p></div>' : '')
                . ($url !== '' ? '<p class="fides-cx-eudireg__popfile">' . self::link($url, __('Open source file (JSON)', $d)) . '</p>' : '');
            $templates .= self::popup($key, $label, $popup);

            /* translators: %s: source list name. */
            $json = $url === '' ? '' : '<a class="fides-cx-eudireg__json" href="' . esc_url($url) . '" target="_blank" rel="noopener" aria-label="' . esc_attr(sprintf(__('%s source file, JSON (opens in a new tab)', $d), $label)) . '">JSON<span aria-hidden="true"> ↗</span></a>';
            $rows .= '<li><span class="fides-cx-eudireg__sourcename">' . esc_html($label) . '</span>'
                . '<span class="fides-cx-eudireg__sourcestate">' . self::mark_icon($status[0]) . '<span>' . esc_html($status[1]) . '</span>'
                /* translators: %s: source list name. */
                . self::info_button($key, sprintf(__('Verification details: %s', $d), $label)) . '</span>' . $json . '</li>';
        }
        return $rows === '' ? '' : '<div class="fides-cx-eudireg__sources"><h3>' . esc_html__('Sources & verification', $d) . '</h3><ul>' . $rows . '</ul>' . $templates . '</div>';
    }

    private static function registration_html(array $data, array $version): string {
        $d      = 'fides-wallet-catalog';
        $facts  = '';
        $text   = static function (string $value): string {
            return '<span data-no-translation>' . esc_html($value) . '</span>';
        };
        $name = trim((string) ($data['officialName'] ?? ''));
        if (self::meaningful($name)) {
            $facts .= self::fact(__('Official name', $d), $text($name));
        }
        $alts = (array) ($data['alternativeNames'] ?? array());
        $list = self::value_list($alts);
        if ($list !== '') {
            $facts .= self::fact(_n('Alternative name', 'Alternative names', substr_count($list, '__value'), $d), $list);
        }
        $solution = trim((string) ($data['solutionId'] ?? ''));
        if ($solution !== '') {
            $facts .= self::fact(__('Solution identifier', $d), '<span class="fides-cx-eudireg__id" data-no-translation>' . esc_html($solution) . '</span>');
        }
        $number = trim((string) ($version['version'] ?? ''));
        if ($number !== '') {
            $facts .= self::fact(__('Registered version', $d), $text($number));
        }
        $list = self::value_list((array) ($version['alternativeNames'] ?? array()));
        if ($list !== '') {
            $facts .= self::fact(_n('Version name', 'Version names', substr_count($list, '__value'), $d), $list);
        }
        if ($number !== '') {
            $register = ($version['register'] ?? '') === 'certified' ? __('Certified', $d) : __('Candidate', $d);
            $facts   .= self::fact(__('Register status', $d), esc_html($register . ' · ' . self::status_label($version)));
        }

        $note      = self::note_html((string) ($version['notes'] ?? ''));
        $note_html = $note === '' ? '' : '<div class="fides-cx-eudireg__note"><p class="fides-cx-eudireg__label">' . esc_html__('Register note', $d) . '</p><p>' . $note . '</p></div>';

        $registration = $facts === '' && $note_html === '' ? '' : '<div class="fides-cx-eudireg__registration"><h3>' . esc_html__('Wallet registration', $d) . '</h3>'
            . ($facts !== '' ? '<dl class="fides-cx-eudireg__facts">' . $facts . '</dl>' : '') . $note_html . '</div>';
        $providers = self::providers_html($version);
        if ($providers !== '') {
            $providers = '<div class="fides-cx-eudireg__providers"><h3>' . esc_html__('Providers', $d) . '</h3>' . $providers . '</div>';
        }
        $columns = $registration . $providers;
        $inner   = ($columns !== '' ? '<div class="fides-cx-eudireg__columns">' . $columns . '</div>' : '') . self::sources_html($data);
        if ($inner === '') {
            return '';
        }
        return '<details class="fides-cx-eudireg__fold"><summary aria-expanded="false"><span class="fides-cx-eudireg__foldtitle">' . esc_html__('Registration details', $d) . '</span>' . self::CHEVRON . '</summary><div class="fides-cx-eudireg__panel">' . $inner . '</div></details>';
    }

    private static function other_versions_html(array $data, array $primary): string {
        $d     = 'fides-wallet-catalog';
        $items = '';
        foreach (self::versions($data) as $version) {
            if ($version === $primary) {
                continue;
            }
            $number = (string) ($version['version'] ?? '');
            $label  = sprintf(
                /* translators: 1: version, 2: list name, 3: status. */
                __('Version %1$s (%2$s: %3$s)', $d),
                $number,
                self::register_label((string) ($version['register'] ?? '')),
                self::status_label($version)
            );
            $items .= '<li>' . esc_html($label) . '</li>';
        }
        if ($items === '') {
            return '';
        }
        return '<div class="fides-cx-eudireg__versions"><p class="fides-cx-eudireg__label">' . esc_html__('Other registered versions', $d) . '</p><ul>' . $items . '</ul><p>' . esc_html__('The summary, functionalities and registration details above apply only to the version named there.', $d) . '</p></div>';
    }

    public static function section_title(): string {
        return __('EUDI Registry', 'fides-wallet-catalog');
    }

    public static function section_html(array $wallet): string {
        $data = self::data($wallet);
        if ($data === null) {
            return '';
        }
        $d        = 'fides-wallet-catalog';
        $version  = self::primary_version($data);
        $display  = self::display_status($wallet);
        $number   = (string) ($version['version'] ?? '');
        $candidate = $number !== '' ? self::version_on($data, 'candidate', $number) : null;
        if ($candidate === null && ($version['register'] ?? '') === 'candidate') {
            $candidate = $version;
        }
        $certified = $number !== '' ? self::version_on($data, 'certified', $number) : null;
        $check     = (string) ($data['certifiedListCheck'] ?? 'unknown');
        if ($certified !== null) {
            $certified_text = self::list_value($certified);
        } elseif ($check === 'listed') {
            $certified_text = __('Listed', $d);
        } elseif ($check === 'not_listed') {
            $certified_text = __('Not listed', $d);
        } else {
            $certified_text = __('Not provided', $d);
        }

        list($explain_title, $explain_text) = self::explanation($data, $version, $display);
        $checked = self::date_label((string) ($data['lastVerifiedAt'] ?? ''));
        $source  = '<p class="fides-cx-eudireg__source">' . self::link((string) ($data['dashboardUrl'] ?? ''), __('European Commission', $d));
        if ($checked !== '') {
            /* translators: %s: date of the last successful check. */
            $source .= ' <span class="fides-cx-eudireg__checked">' . esc_html(sprintf(__('Checked %s', $d), $checked)) . '</span>';
        }
        $source .= '</p>';

        $badge = self::badge_html($wallet);
        $html  = '<section class="fides-cx-section fides-cx-section--eudireg" id="eudi-wallet" aria-labelledby="eudi-wallet-title">'
            . '<div class="fides-cx-eudireg">'
            . '<div class="fides-cx-eudireg__heading"><h2 class="fides-cx-h2" id="eudi-wallet-title">' . esc_html(self::section_title()) . '</h2>'
            . ($badge !== '' ? $badge : '') . '</div>'
            . self::warning_html($data, $display)
            . '<div class="fides-cx-eudireg__summary">'
            . '<dl class="fides-cx-eudireg__lists">'
            . '<div><dt>' . esc_html__('Candidate list', $d) . '</dt><dd>' . esc_html(self::list_value($candidate)) . '</dd></div>'
            . '<div><dt>' . esc_html__('Certified wallet list', $d) . '</dt><dd>' . esc_html($certified_text) . '</dd></div>'
            . '</dl>'
            . '<div class="fides-cx-eudireg__explain"><h3>' . esc_html($explain_title) . '</h3><p>' . esc_html($explain_text) . '</p>' . $source . '</div>'
            . '</div>';
        if ($number !== '' && count(self::versions($data)) > 1) {
            /* translators: %s: version number. */
            $html .= '<p class="fides-cx-eudireg__versionnote">' . esc_html(sprintf(__('Information for version %s.', $d), $number)) . '</p>';
        }
        $html .= self::functionalities_html($version, 'eudi-wallet-functionalities');
        $html .= self::registration_html($data, $version);
        $html .= self::other_versions_html($data, $version);
        return $html . '<noscript><style>.fides-cx-eudireg__info{display:none !important}</style></noscript></div></section>';
    }
}
