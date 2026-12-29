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

    /** Official labels as published on the eIDAS Dashboard (Article 5a functionalities). @return array<string, string> */
    public static function functionality_labels(): array {
        $d = 'fides-wallet-catalog';
        return array(
            'issuance'                            => __('Issuance of PID, (Q)EAA, certificates to the wallet (5a(5)(a)(i))', $d),
            'rp_request_validation'               => __('Relying-party request and validation (5a(5)(a)(ii))', $d),
            'presentation_selective_disclosure'   => __('Presentation and selective disclosure, online and offline (5a(5)(a)(iii))', $d),
            'data_model'                          => __('PID and EAA data model (5a(4)(a))', $d),
            'rp_authentication'                   => __('Relying-party authentication and identification (5a(5)(a)(vii), (c))', $d),
            'wallet_authenticity'                 => __('Wallet authenticity and validity verification (5a(5)(a)(viii), 5a(8)(a))', $d),
            'ms_validation'                       => __('Member-State validation mechanisms (5a(8))', $d),
            'disclosure_policy'                   => __('Embedded disclosure policy signalling (5a(5)(e))', $d),
            'qes_qeseal'                          => __('QES and QESeal creation (5a(5)(a)(xi), 5a(4)(e))', $d),
            'loa_high'                            => __('LoA-high identity proofing, eID means management, authentication (5a(5)(d))', $d),
            'onboarding_security'                 => __('Onboarding, security-relevant part (5a(5)(a)(v), 5a(24))', $d),
            'separation_security'                 => __('Logical separation, security boundary (5a(14))', $d),
            'separation_data_protection'          => __('Logical separation, data-protection residue (5a(14))', $d),
            'transaction_log'                     => __('Transaction log and dashboard (5a(4)(d)(i))', $d),
            'erasure_request'                     => __('Erasure request (5a(5)(a)(ix), 5a(4)(d)(ii))', $d),
            'report_rp_to_dpa'                    => __('Report relying party to DPA (5a(5)(a)(x), 5a(4)(d)(iii))', $d),
            'trust_mark'                          => __('Trust Mark display (5a(5)(a)(iv))', $d),
            'pseudonyms'                          => __('Pseudonyms (5a(4)(b))', $d),
            'wallet_to_wallet'                    => __('Wallet-to-wallet interaction (5a(4)(c), 5a(5)(a)(vi))', $d),
            'data_portability'                    => __('Data download and portability (5a(4)(f), (g))', $d),
            'national_functionality'              => __('Additional national functionality (5a(21))', $d),
            'cybersecurity'                       => __('Cybersecurity (5a(12))', $d),
            'data_protection'                     => __('Data protection (5a(14), (16), (17))', $d),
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

    private static function provider_html(array $provider): string {
        $d    = 'fides-wallet-catalog';
        $name = trim((string) ($provider['name'] ?? ''));
        if ($name === '') {
            return '';
        }
        $website = Fides_Wallet_Design::http_url((string) ($provider['websiteUrl'] ?? ''));
        $org     = ! empty($provider['organizationId']) ? Fides_Wallet_Design::organization_url_by_id((string) $provider['organizationId']) : '';
        if ($website !== '') {
            $title = '<a href="' . esc_url($website) . '" target="_blank" rel="noopener">' . esc_html($name) . '<span aria-hidden="true"> ↗</span><span class="fides-ds-visually-hidden"> ' . esc_html__('(opens in a new tab)', $d) . '</span></a>';
        } elseif ($org !== '') {
            $title = '<a href="' . esc_url($org) . '">' . esc_html($name) . '</a>';
        } else {
            $title = esc_html($name);
        }
        $bits = array();
        $reg  = trim((string) ($provider['registrationIdentifier'] ?? ''));
        if ($reg !== '') {
            $bits[] = $reg;
        }
        if (array_key_exists('inCandidateProviderList', $provider)) {
            $bits[] = $provider['inCandidateProviderList']
                ? __('Candidate provider list — Listed', $d)
                : __('Candidate provider list — Not listed', $d);
        }
        if (array_key_exists('inTrustedProviderList', $provider)) {
            $bits[] = $provider['inTrustedProviderList']
                ? __('Trusted provider list — Listed', $d)
                : __('Trusted provider list — Not listed', $d);
        }
        $html = '<p class="fides-cx-eudireg__provider" data-no-translation>' . $title . '</p>';
        if ($bits) {
            $html .= '<p class="fides-cx-eudireg__sub">' . esc_html(implode(' · ', $bits)) . '</p>';
        }
        $trade = trim((string) ($provider['tradeName'] ?? ''));
        if (self::meaningful($trade) && strcasecmp($trade, $name) !== 0) {
            $html .= '<p class="fides-cx-eudireg__sub" data-no-translation>' . esc_html($trade) . '</p>';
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
        $d     = 'fides-wallet-catalog';
        $short = self::functionality_short_labels();
        $full  = self::functionality_labels();
        $rows  = self::functionality_rows($version);
        $sup   = self::counts($version, 'supported');
        $cert  = self::counts($version, 'certified');
        /* translators: 1: supported count, 2: functionality count, 3: certified count. */
        $summary = sprintf(__('%1$d of %2$d supported · %3$d certified', $d), $sup['yes'], $sup['total'], $cert['yes']);

        $body = '';
        $official = '';
        foreach ($rows as $row) {
            $id    = $row['id'];
            $label = $short[ $id ] ?? ($full[ $id ] ?? $id);
            $body .= '<tr><th scope="row">' . esc_html($label) . '</th>'
                . '<td>' . self::mark($row['supported'], __('Supported', $d)) . '</td>'
                . '<td>' . self::mark($row['certified'], __('Certified', $d)) . '</td></tr>';
            if (isset($full[ $id ])) {
                $official .= '<li><strong>' . esc_html($label) . '</strong> ' . esc_html($full[ $id ]) . '</li>';
            }
        }

        return '<details class="fides-cx-eudireg__fold">'
            . '<summary aria-expanded="false"><span><span class="fides-cx-eudireg__foldtitle">' . esc_html__('Wallet functionalities', $d) . '</span>'
            . '<span class="fides-cx-eudireg__foldmeta">' . esc_html($summary) . '</span></span>' . self::CHEVRON . '</summary>'
            . '<div class="fides-cx-eudireg__panel" id="' . esc_attr($panel_id) . '">'
            . '<ul class="fides-cx-eudireg__legend"><li>' . self::mark(true, __('Supported', $d)) . '</li><li>' . self::mark(false, __('Supported', $d)) . '</li><li>' . self::mark(null, __('Supported', $d)) . '</li></ul>'
            . '<table class="fides-cx-eudireg__matrix"><thead><tr><th scope="col">' . esc_html__('Functionality', $d) . '</th><th scope="col">' . esc_html__('Supported', $d) . '</th><th scope="col">' . esc_html__('Certified', $d) . '</th></tr></thead><tbody>'
            . $body . '</tbody></table>'
            . '<details class="fides-cx-eudireg__official"><summary>' . esc_html__('Official descriptions and legal references', $d) . '</summary><ul>' . $official . '</ul></details>'
            . '</div></details>';
    }

    private static function registration_html(array $data, array $version): string {
        $d     = 'fides-wallet-catalog';
        $facts = '';
        $name  = trim((string) ($data['officialName'] ?? ''));
        if (self::meaningful($name)) {
            $facts .= self::fact(__('Official name', $d), '<span data-no-translation>' . esc_html($name) . '</span>');
        }
        $alts = array_values(array_filter(array_map('strval', (array) ($data['alternativeNames'] ?? array())), static function (string $value): bool {
            return self::meaningful($value);
        }));
        if ($alts) {
            $facts .= self::fact(__('Alternative names', $d), '<span data-no-translation>' . esc_html(implode(', ', $alts)) . '</span>');
        }
        $solution = trim((string) ($data['solutionId'] ?? ''));
        if ($solution !== '') {
            $facts .= self::fact(__('Solution identifier', $d), '<span data-no-translation>' . esc_html($solution) . '</span>');
        }
        $number = trim((string) ($version['version'] ?? ''));
        if ($number !== '') {
            $facts .= self::fact(__('Registered version', $d), '<span data-no-translation>' . esc_html($number) . '</span>');
        }
        $version_names = array_values(array_filter(array_map('strval', (array) ($version['alternativeNames'] ?? array())), static function (string $value): bool {
            return self::meaningful($value);
        }));
        if ($version_names) {
            $facts .= self::fact(__('Version name', $d), '<span data-no-translation>' . esc_html(implode(', ', $version_names)) . '</span>');
        }
        if ($number !== '') {
            $facts .= self::fact(__('Official register status', $d), esc_html(self::register_label((string) ($version['register'] ?? '')) . ': ' . self::status_label($version)));
        }

        $wallet_provider = isset($version['walletProvider']) && is_array($version['walletProvider']) ? $version['walletProvider'] : array();
        $pid_providers   = array_values(array_filter((array) ($version['pidProviders'] ?? array()), 'is_array'));
        $providers       = '';
        if ($wallet_provider && count($pid_providers) === 1 && self::provider_key($wallet_provider) === self::provider_key($pid_providers[0]) && self::provider_key($wallet_provider) !== 'name:') {
            $providers .= '<div class="fides-cx-eudireg__providerblock"><p class="fides-cx-eudireg__label">' . esc_html__('Wallet provider and PID provider', $d) . '</p>' . self::provider_html($wallet_provider) . '</div>';
        } else {
            if ($wallet_provider && self::provider_html($wallet_provider) !== '') {
                $providers .= '<div class="fides-cx-eudireg__providerblock"><p class="fides-cx-eudireg__label">' . esc_html__('Wallet provider', $d) . '</p>' . self::provider_html($wallet_provider) . '</div>';
            }
            foreach ($pid_providers as $pid) {
                $block = self::provider_html($pid);
                if ($block !== '') {
                    $providers .= '<div class="fides-cx-eudireg__providerblock"><p class="fides-cx-eudireg__label">' . esc_html__('PID provider', $d) . '</p>' . $block . '</div>';
                }
            }
        }

        $note = self::note_html((string) ($version['notes'] ?? ''));
        $note_html = $note === '' ? '' : '<div class="fides-cx-eudireg__note"><p class="fides-cx-eudireg__label">' . esc_html__('Register note', $d) . '</p><p>' . $note . '</p></div>';

        $sources = '';
        foreach ((array) ($data['sources'] ?? array()) as $source) {
            if (! is_array($source)) {
                continue;
            }
            $register = (string) ($source['register'] ?? '');
            $label    = $register === 'certified' ? __('Certified wallets · JSON', $d) : __('Candidate wallets · JSON', $d);
            $meta     = array();
            if (isset($source['sequenceNumber']) && (string) $source['sequenceNumber'] !== '') {
                /* translators: %s: list sequence number. */
                $meta[] = sprintf(__('List %s', $d), (string) $source['sequenceNumber']);
            }
            $issued = self::date_label((string) ($source['issuedAt'] ?? ''));
            if ($issued !== '') {
                /* translators: %s: publication date. */
                $meta[] = sprintf(__('Issued %s', $d), $issued);
            }
            $checked = self::date_label((string) ($source['lastVerifiedAt'] ?? ''));
            if ($checked !== '') {
                /* translators: %s: verification date. */
                $meta[] = sprintf(__('Checked %s', $d), $checked);
            }
            if (array_key_exists('signatureVerified', $source)) {
                $meta[] = ! empty($source['signatureVerified']) ? __('Signature verified', $d) : __('Signature not verified', $d);
            }
            if (($source['anchoring'] ?? '') === 'awl') {
                $meta[] = __('Anchored in the EU Anchor Wallet List', $d);
            } elseif (($source['anchoring'] ?? '') !== '') {
                $meta[] = __('Signed with a pinned European Commission certificate', $d);
            }
            $sources .= '<li>' . self::link((string) ($source['url'] ?? ''), $label)
                . ($meta ? '<span class="fides-cx-eudireg__sub">' . esc_html(implode(' · ', $meta)) . '</span>' : '') . '</li>';
        }
        $source_html = $sources === '' ? '' : '<div class="fides-cx-eudireg__sources"><h3>' . esc_html__('European Commission source files', $d) . '</h3><ul>' . $sources . '</ul></div>';

        $inner = '';
        if ($facts !== '') {
            $inner .= '<dl class="fides-cx-eudireg__facts">' . $facts . '</dl>';
        }
        $inner .= $providers . $note_html . $source_html;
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
        return $html . '</div></section>';
    }
}
