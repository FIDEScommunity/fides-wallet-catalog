<?php
/**
 * European Commission EUDI Wallet register data ("eudiRegistry" in the aggregated catalog): badge rules, labels and
 * the "European Digital Identity Wallet" section of the record page. Overview, filter and record page all use this
 * class. The data is EC data only; the iGrant landscape overlay stays in its own section.
 *
 * @package fides-wallet-catalog
 */

if (! defined('ABSPATH')) {
    exit;
}

final class Fides_Wallet_EUDI_Registry {

    /** @return array<string, mixed>|null */
    public static function data(array $wallet): ?array {
        $data = $wallet['eudiRegistry'] ?? null;
        return is_array($data) && ! empty($data['solutionId']) ? $data : null;
    }

    /**
     * "certified", "candidate" or ''. Certified needs an active version from the certified register; an "active"
     * status on the candidate register never counts as certification.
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

    public static function badge_label(string $badge): string {
        if ($badge === 'certified') {
            return __('EUDI Certified', 'fides-wallet-catalog');
        }
        return $badge === 'candidate' ? __('EUDI Candidate', 'fides-wallet-catalog') : '';
    }

    public static function badge_html(array $wallet): string {
        $badge = self::badge($wallet);
        return $badge === '' ? ''
            : '<span class="fides-cx-eudireg-badge fides-cx-eudireg-badge--' . esc_attr($badge) . '">' . esc_html(self::badge_label($badge)) . '</span>';
    }

    /** Labels as published on the eIDAS Dashboard (Article 5a functionalities). @return array<string, string> */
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

    /** Certified before candidate (a suspended certification stays in view), active before the rest, then the highest version. @return list<array<string, mixed>> */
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
        return (string) preg_replace('~^.*[/:]~', '', $uri);
    }

    /** Status on the list named by listingStatus: active wins, then suspended, withdrawn, else the first status found. */
    private static function listing_state(array $data): string {
        $listing = (string) ($data['listingStatus'] ?? '');
        $codes   = array();
        foreach (self::versions($data) as $version) {
            if (($version['register'] ?? '') === $listing) {
                $codes[] = (string) ($version['statusCode'] ?? '');
            }
        }
        foreach (array('active', 'suspended', 'withdrawn') as $code) {
            if (in_array($code, $codes, true)) {
                return $code;
            }
        }
        return $codes[0] ?? '';
    }

    private static function register_label(string $register): string {
        return $register === 'certified'
            ? __('Certified wallet list', 'fides-wallet-catalog')
            : __('Candidate wallet list', 'fides-wallet-catalog');
    }

    private static function date_label(string $iso): string {
        $ts = $iso !== '' ? strtotime($iso) : false;
        return $ts ? date_i18n('j F Y', $ts, true) : __('Not reported', 'fides-wallet-catalog');
    }

    private static function row(string $label, string $value_html): string {
        return '<div class="fides-cx-spec__row"><dt>' . esc_html($label) . '</dt><dd>' . $value_html . '</dd></div>';
    }

    private static function link(string $url, string $text): string {
        $url = Fides_Wallet_Design::http_url($url);
        return $url === '' ? esc_html($text)
            : '<a href="' . esc_url($url) . '" target="_blank" rel="noopener">' . esc_html($text) . '<span aria-hidden="true"> ↗</span><span class="fides-ds-visually-hidden"> ' . esc_html__('(opens in a new tab)', 'fides-wallet-catalog') . '</span></a>';
    }

    private static function count_label(array $version, string $field): string {
        $list = array_filter((array) ($version['functionalities'] ?? array()), 'is_array');
        if (! $list) {
            return __('Not reported', 'fides-wallet-catalog');
        }
        $reported = array_filter($list, static function (array $f) use ($field): bool {
            return isset($f[ $field ]);
        });
        if (! $reported) {
            return __('Not reported', 'fides-wallet-catalog');
        }
        $yes = count(array_filter($reported, static function (array $f) use ($field): bool {
            return $f[ $field ] === true;
        }));
        /* translators: 1: number of functionalities, 2: total number of functionalities. */
        return sprintf(__('%1$d of %2$d', 'fides-wallet-catalog'), $yes, count($list));
    }

    private static function provider_html(array $provider): string {
        $d    = 'fides-wallet-catalog';
        $name = (string) ($provider['name'] ?? '');
        $url  = ! empty($provider['organizationId']) ? Fides_Wallet_Design::organization_url_by_id((string) $provider['organizationId']) : '';
        $html = '<span class="fides-cx-eudireg__provider" data-no-translation>' . ($url !== '' ? '<a href="' . esc_url($url) . '">' . esc_html($name) . '</a>' : esc_html($name)) . '</span>';
        if (! empty($provider['registrationIdentifier'])) {
            $html .= '<span class="fides-cx-eudireg__sub" data-no-translation>' . esc_html((string) $provider['registrationIdentifier']) . '</span>';
        }
        $lists = array();
        if (isset($provider['inCandidateProviderList'])) {
            $lists[] = $provider['inCandidateProviderList'] ? __('On the candidate provider list', $d) : __('Not on the candidate provider list', $d);
        }
        if (isset($provider['inTrustedProviderList'])) {
            $lists[] = $provider['inTrustedProviderList'] ? __('On the trusted provider list', $d) : __('Not on the trusted provider list', $d);
        }
        if ($lists) {
            $html .= '<span class="fides-cx-eudireg__sub">' . esc_html(implode(' · ', $lists)) . '</span>';
        }
        return $html;
    }

    private static function mark(?bool $value): string {
        if ($value === null) {
            return '<span class="fides-cx-muted">' . esc_html__('Not reported', 'fides-wallet-catalog') . '</span>';
        }
        return $value
            ? '<span class="fides-cx-mark fides-cx-mark--yes"><span aria-hidden="true">✓</span> <span>' . esc_html__('Yes', 'fides-wallet-catalog') . '</span></span>'
            : '<span class="fides-cx-mark fides-cx-mark--no">' . esc_html__('No', 'fides-wallet-catalog') . '</span>';
    }

    private static function version_html(array $version): string {
        $d    = 'fides-wallet-catalog';
        $rows = self::row(__('Registered version', $d), '<span data-no-translation>' . esc_html((string) ($version['version'] ?? '')) . '</span>')
            . self::row(__('Official status', $d), esc_html(self::register_label((string) ($version['register'] ?? '')) . ': ' . self::status_label($version)));
        if (! empty($version['alternativeNames'])) {
            $rows .= self::row(__('Version name', $d), '<span data-no-translation>' . esc_html(implode(', ', (array) $version['alternativeNames'])) . '</span>');
        }
        if (! empty($version['notes'])) {
            $rows .= self::row(__('Register note', $d), '<span data-no-translation>' . esc_html((string) $version['notes']) . '</span>');
        }
        $rows .= self::row(__('Supported functionalities', $d), esc_html(self::count_label($version, 'supported')));
        $rows .= self::row(__('Certified functionalities', $d), esc_html(self::count_label($version, 'certified')));
        $rows .= self::row(__('Wallet provider', $d), ! empty($version['walletProvider'])
            ? self::provider_html((array) $version['walletProvider'])
            : '<span class="fides-cx-muted">' . esc_html__('Not reported', $d) . '</span>');
        $pid = array_map(static function ($provider): string {
            return '<li>' . self::provider_html((array) $provider) . '</li>';
        }, (array) ($version['pidProviders'] ?? array()));
        $rows .= self::row(__('PID provider', $d), $pid
            ? '<ul class="fides-cx-eudireg__list">' . implode('', $pid) . '</ul>'
            : '<span class="fides-cx-muted">' . esc_html__('Not reported', $d) . '</span>');
        $rows .= self::row(__('Certification details', $d), empty($version['certificationDetails'])
            ? '<span class="fides-cx-muted">' . esc_html__('None published', $d) . '</span>'
            : esc_html__('Published in the official register; see the source below.', $d));

        $html   = '<dl class="fides-cx-spec__rows">' . $rows . '</dl>';
        $labels = self::functionality_labels();
        $list   = array_filter((array) ($version['functionalities'] ?? array()), 'is_array');
        if ($list) {
            $body = '';
            foreach ($list as $f) {
                $id    = (string) ($f['id'] ?? '');
                $body .= '<tr><th scope="row">' . esc_html($labels[ $id ] ?? $id) . '</th>'
                    . '<td data-label="' . esc_attr__('Supported', $d) . '">' . self::mark($f['supported'] ?? null) . '</td>'
                    . '<td data-label="' . esc_attr__('Certified', $d) . '">' . self::mark($f['certified'] ?? null) . '</td></tr>';
            }
            /* translators: %d: number of functionalities. */
            $summary = sprintf(__('Show all %d functionalities', $d), count($list));
            $html   .= '<details class="fides-cx-eudireg__functions"><summary>' . esc_html($summary) . '</summary>'
                . '<table><thead><tr><th scope="col">' . esc_html__('Functionality', $d) . '</th><th scope="col">' . esc_html__('Supported', $d) . '</th><th scope="col">' . esc_html__('Certified', $d) . '</th></tr></thead>'
                . '<tbody>' . $body . '</tbody></table></details>';
        }
        return $html;
    }

    public static function section_title(): string {
        return __('European Digital Identity Wallet', 'fides-wallet-catalog');
    }

    public static function section_html(array $wallet): string {
        $data = self::data($wallet);
        if ($data === null) {
            return '';
        }
        $d        = 'fides-wallet-catalog';
        $versions = self::versions($data);
        $badge    = self::badge($wallet);
        $listing  = (string) ($data['listingStatus'] ?? 'unknown');
        $check    = (string) ($data['certifiedListCheck'] ?? 'unknown');

        // The state of the list the wallet is on: an active candidate version must not hide a suspended certification.
        $state = self::listing_state($data);
        if ($badge !== '') {
            $status = self::badge_html($wallet);
        } else {
            $text = $listing === 'not_listed'
                ? __('No longer on the official lists', $d)
                : ($state === '' ? __('Not verified', $d) : self::status_label(array('statusCode' => $state, 'upstreamStatus' => $state)));
            $status = '<span class="fides-cx-eudireg-badge">' . esc_html($text) . '</span>';
        }

        $explain = '';
        if ($listing === 'candidate') {
            $explain = __('Candidate wallets are registered with the European Commission. This registration does not demonstrate eIDAS certification. On the candidate list, "Active" covers versions that hold a valid certification or are still undergoing certification.', $d);
            if ($state === 'suspended') {
                $explain = __('This registration is suspended on the candidate wallet list, so no EUDI badge is shown.', $d) . ' ' . $explain;
            } elseif ($state === 'withdrawn') {
                $explain = __('This registration is withdrawn on the candidate wallet list, so no EUDI badge is shown.', $d) . ' ' . $explain;
            }
        } elseif ($listing === 'certified') {
            if ($state === 'active') {
                $explain = __('This wallet solution is on the European Commission list of certified wallets. The certification applies to the registered versions marked "Certified wallet list: Active" below.', $d);
            } elseif ($state === 'suspended') {
                $explain = __('The certification of this wallet solution is suspended on the certified wallet list, so no EUDI badge is shown.', $d);
            } elseif ($state === 'withdrawn') {
                $explain = __('The certification of this wallet solution is withdrawn on the certified wallet list, so no EUDI badge is shown.', $d);
            } else {
                $explain = __('This wallet solution is on the certified wallet list with a status this catalog does not recognise, so no EUDI badge is shown.', $d);
            }
        } elseif ($listing === 'not_listed') {
            $explain = __('This solution was registered before and is no longer on the candidate or certified wallet list. The details below are the last published ones.', $d);
        }

        $certification = array(
            'listed'     => __('On the certified wallet list', $d),
            'not_listed' => __('Not on the certified wallet list', $d),
            'unknown'    => __('Not verified', $d),
        );
        $certified_text = $certification[ $check ] ?? $certification['unknown'];
        if ($check === 'listed' && ($state === 'suspended' || $state === 'withdrawn')) {
            $certified_text .= ': ' . self::status_label(array('statusCode' => $state));
        }
        $head = self::row(__('Certification', $d), esc_html($certified_text));
        if (! empty($data['officialName'])) {
            $head .= self::row(__('Official solution name', $d), '<span data-no-translation>' . esc_html((string) $data['officialName']) . '</span>');
        }
        $head .= self::row(__('Wallet solution identifier', $d), '<span data-no-translation>' . esc_html((string) $data['solutionId']) . '</span>');

        $html = '<section class="fides-cx-section fides-cx-section--eudireg" id="eudi-wallet" aria-labelledby="eudi-wallet-title">'
            . '<div class="fides-cx-eudireg">'
            . '<h2 class="fides-cx-h2" id="eudi-wallet-title">' . esc_html(self::section_title()) . '</h2>'
            . '<p class="fides-cx-eudireg__status">' . $status . '</p>'
            . ($explain !== '' ? '<p class="fides-cx-eudireg__explain">' . esc_html($explain) . '</p>' : '');
        if (($data['freshness'] ?? '') !== 'current') {
            /* translators: %s: date of the last successful check. */
            $stale = sprintf(__('The official register could not be refreshed. Showing the data checked on %s.', $d), self::date_label((string) ($data['lastVerifiedAt'] ?? '')));
            $html .= '<p class="fides-cx-eudireg__stale" role="note">' . esc_html($stale) . '</p>';
        }
        $html .= '<dl class="fides-cx-spec__rows">' . $head . '</dl>';

        foreach ($versions as $index => $version) {
            if ($index === 0) {
                $html .= self::version_html($version);
                continue;
            }
            $label = sprintf('%s %s (%s: %s)', __('Version', $d), (string) ($version['version'] ?? ''), self::register_label((string) ($version['register'] ?? '')), self::status_label($version));
            $html .= '<details class="fides-cx-eudireg__version"><summary>' . esc_html($label) . '</summary>' . self::version_html($version) . '</details>';
        }

        $sources = '';
        foreach ((array) ($data['sources'] ?? array()) as $source) {
            $trust = ($source['anchoring'] ?? '') === 'awl'
                ? __('Signature verified. The list is anchored in the EU Anchor Wallet List.', $d)
                : __('Signature verified against a pinned European Commission certificate. The list is not anchored in the EU Anchor Wallet List.', $d);
            if (empty($source['signatureVerified'])) {
                $trust = __('Signature not verified.', $d);
            }
            /* translators: %s: date of the last successful check. */
            $checked  = sprintf(__('Last checked %s', $d), self::date_label((string) ($source['lastVerifiedAt'] ?? '')));
            $sources .= '<li>' . self::link((string) ($source['url'] ?? ''), self::register_label((string) ($source['register'] ?? '')) . ' (JSON)')
                . '<span class="fides-cx-eudireg__sub">' . esc_html($trust . ' ' . $checked . '.') . '</span></li>';
        }
        $html .= '<div class="fides-cx-eudireg__sources"><h3 class="fides-cx-spec__title">' . esc_html__('Source: European Commission', $d) . '</h3>'
            . '<p>' . self::link((string) ($data['dashboardUrl'] ?? ''), __('View on the eIDAS Dashboard', $d)) . '</p>'
            . '<ul class="fides-cx-eudireg__list">' . $sources . '</ul></div>';

        return $html . '</div></section>';
    }
}
