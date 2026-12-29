<?php
/**
 * Regression: the sign-in return_to value must keep every query parameter of the local wallet URL.
 *
 * Usage: php scripts/test-return-to.php
 * Needs the local preview WordPress at ../preview/wp, or WP_LOAD.
 */

$load = getenv('WP_LOAD') ?: dirname(__DIR__, 2) . '/preview/wp/wp-load.php';
if (! is_readable($load)) {
    fwrite(STDERR, "WordPress bootstrap not found: {$load}\n");
    exit(1);
}

$_SERVER['HTTP_HOST']   = 'pilot.example';
$_SERVER['REQUEST_URI'] = '/wallet/?wallet=credenco-wallet&from=usecase%3Aalpha';
$_SERVER['HTTPS']       = 'off';
require $load;

$expected = 'http://pilot.example/wallet/?wallet=credenco-wallet&from=usecase%3Aalpha';
add_filter('pre_option_universal_openid4vp_options', static function () {
    return array('loginUrl' => 'https://pilot.example/signin/');
});

$login = Fides_Wallet_Catalog_Submission_Forms::form_login_url();
$query = (string) wp_parse_url($login, PHP_URL_QUERY);
parse_str($query, $parsed);

$fail = array();
if (strpos($login, 'return_to=') === false) {
    $fail[] = 'login URL has no return_to: ' . $login;
}
if (preg_match('/[?&]from=/', $login)) {
    $fail[] = 'second query parameter leaked onto the login URL: ' . $login;
}
if (array_keys($parsed) !== array('return_to')) {
    $fail[] = 'login query keys are ' . implode(',', array_keys($parsed)) . ' in ' . $login;
}
if (($parsed['return_to'] ?? '') !== $expected) {
    $fail[] = 'return_to is ' . ($parsed['return_to'] ?? '') . ', expected ' . $expected;
}
if (strpos($login, 'return_to=' . rawurlencode($expected)) === false) {
    $fail[] = 'return_to is not encoded as one value: ' . $login;
}

// A login URL that already has a query string must keep that parameter and still encode return_to.
remove_all_filters('pre_option_universal_openid4vp_options');
add_filter('pre_option_universal_openid4vp_options', static function () {
    return array('loginUrl' => 'https://pilot.example/signin/?mode=wallet');
});
$login2 = Fides_Wallet_Catalog_Submission_Forms::form_login_url();
parse_str((string) wp_parse_url($login2, PHP_URL_QUERY), $parsed2);
if (($parsed2['mode'] ?? '') !== 'wallet' || ($parsed2['return_to'] ?? '') !== $expected || isset($parsed2['from'])) {
    $fail[] = 'existing login query was not preserved: ' . $login2;
}

if ($fail) {
    foreach ($fail as $line) {
        fwrite(STDERR, "FAIL {$line}\n");
    }
    exit(1);
}

echo "OK return_to keeps the full local wallet URL\n";
echo $login . "\n";
