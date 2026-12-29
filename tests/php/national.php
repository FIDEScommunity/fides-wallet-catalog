<?php
/**
 * National EUDI wallet classification. Run from the repo root: php tests/php/national.php
 */

declare(strict_types=1);

if (! defined('ABSPATH')) {
    define('ABSPATH', __DIR__ . '/');
}

require dirname(__DIR__, 2) . '/wordpress-plugin/fides-wallet-catalog/includes/class-fides-wallet-design.php';

$tracker = array('status' => 'x');
$cases = array(
    'flag without any source data'      => array(array('id' => 'hr', 'nationalEudiWallet' => true), true, false),
    'flag and tracker data'             => array(array('id' => 'es', 'nationalEudiWallet' => true, 'eudiTracker' => $tracker), true, true),
    'older catalog with tracker data'   => array(array('id' => 'at', 'eudiTracker' => $tracker), true, true),
    'private wallet'                    => array(array('id' => 'certilia-wallet'), false, false),
    'register data alone is not enough' => array(array('id' => 'private', 'eudiRegistry' => array('versions' => array())), false, false),
    'string flag is not accepted'       => array(array('id' => 'x', 'nationalEudiWallet' => 'false'), false, false),
    'Commission reference wallet'       => array(array('id' => 'eudi-reference-personal-wallet', 'nationalEudiWallet' => true, 'eudiTracker' => $tracker), false, false),
);
$failures = 0;
foreach ($cases as $label => list($wallet, $national, $landscape)) {
    $ok = Fides_Wallet_Design::is_national_eudi_wallet($wallet) === $national
        && Fides_Wallet_Design::has_eudi_landscape($wallet) === $landscape;
    $failures += $ok ? 0 : 1;
    echo ($ok ? 'ok ' : 'FAIL '), $label, "\n";
}
echo count($cases) - $failures, ' passed, ', $failures, " failed\n";
exit($failures === 0 ? 0 : 1);
