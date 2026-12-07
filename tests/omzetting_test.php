<?php
// W-031: eenmalige omzetting van Versiebeheer (volledige kopie per opslag) naar
// datamutaties, op een tijdelijke SQLite-database met verzonnen gegevens.
// Gebruik: php tests/omzetting_test.php   (uitvoer: OK/FOUT per test)

declare(strict_types=1);

$map = sys_get_temp_dir() . '/kuparium-omzetting-' . bin2hex(random_bytes(4));
mkdir($map);
$config = "$map/config.php";
file_put_contents($config, "<?php\nreturn ['db_dsn' => 'sqlite:$map/db.sqlite', 'sleutel' => 'alleen-voor-lokale-tests-0123456789abcdef', 'installatie_code' => 'geheim-install-123'];\n");
putenv("KULL_CONFIG=$config");

require __DIR__ . '/../api/lib/kern.php';
require __DIR__ . '/../api/lib/mutaties.php';
require __DIR__ . '/../api/lib/opslag.php';

$fouten = 0;
function check(string $naam, bool $ok, string $info = ''): void
{
    global $fouten;
    if (!$ok) {
        $fouten++;
    }
    echo ($ok ? 'OK   ' : 'FOUT ') . $naam . ($ok ? '' : "  -> $info") . "\n";
}

// Een reeks oude versies zoals 1.5.0 ze opsloeg (verzonnen gegevens).
$data = ['versie' => 1, 'geldgevers' => [['id' => 'prive', 'naam' => 'Privé'], ['id' => 'bv', 'naam' => 'BV']], 'leners' => [], 'leningen' => [], 'ontvangsten' => []];
$oud = [];
for ($i = 1; $i <= 40; $i++) {
    if ($i % 5 === 1) {
        $data['leners'][] = ['id' => "p$i", 'naam' => "Fictief $i", 'tegenrekeningen' => []];
    }
    if ($i % 4 === 2) {
        $data['leningen'][] = ['id' => "l$i", 'nummer' => sprintf('L-9%02d', $i), 'hoofdsom' => 1000 * $i, 'wijzigingen' => []];
    }
    if ($i % 3 === 0 && $data['leningen']) {
        $data['ontvangsten'][] = ['id' => "o$i", 'datum' => sprintf('2026-%02d-01', ($i % 12) + 1), 'bedrag' => $i * 12.5];
    }
    if ($i === 30) {
        array_shift($data['ontvangsten']);
        $data['geldgevers'][1]['naam'] = 'Fictief BV';
    }
    $json = json_encode($data, JSON_UNESCAPED_UNICODE);
    voerUit('INSERT INTO kull_versies (data, opgeslagen_op, opgeslagen_door, opgeslagen_door_naam) VALUES (?, ?, ?, ?)', [$json, 1764000000 + $i * 60, 1, 'Beheer']);
    $oud[(int)db()->lastInsertId()] = canoniek(json_decode($json, true));
}

zorgVoorStand();
$stand = leesStand();
check('W-031: omzetting: stand is gelijk aan de laatste oude versie', canoniek($stand['data']) === end($oud) && $stand['mutatie_id'] === 40);
$mut = alleRijen('SELECT id, tijd, door_naam, soort, app_versie FROM kull_mutaties ORDER BY id');
check('W-031: omzetting: elke oude versie wordt één datamutatie met hetzelfde nummer, tijd en naam',
    count($mut) === 40 && (int)$mut[39]['id'] === 40 && (int)$mut[0]['tijd'] === 1764000060 && $mut[0]['door_naam'] === 'Beheer' && $mut[0]['soort'] === 'omzetting');
$allesGelijk = true;
foreach ($oud as $id => $verwacht) {
    if (canoniek(standOp($id)) !== $verwacht) {
        $allesGelijk = false;
    }
}
check('W-031: omzetting: terugrekenen geeft elke oude versie precies terug', $allesGelijk);
check('W-031: omzetting: de oude tabel blijft onaangeroerd staan', (int)eenRij('SELECT COUNT(*) AS n FROM kull_versies')['n'] === 40);
check('W-031: volledige kopie bij een nieuwe app-versie', (int)eenRij('SELECT COUNT(*) AS n FROM kull_kopieen WHERE app_versie = ?', [appVersie()])['n'] === 1 && appVersie() !== 'onbekend');
zorgVoorStand();
check('W-031: omzetting gebeurt maar één keer', (int)eenRij('SELECT COUNT(*) AS n FROM kull_mutaties')['n'] === 40 && (int)eenRij('SELECT COUNT(*) AS n FROM kull_kopieen')['n'] === 1);

// Verder werken na de omzetting.
$nieuw = $stand['data'];
$nieuw['leners'][0]['naam'] = 'Fictief gewijzigd';
startSchrijven();
$id = slaMutatieOp($stand, $nieuw, ['id' => 1, 'naam' => 'Beheer'], 'wijziging', 'Lener opgeslagen');
stopSchrijven(true);
$rij = eenRij('SELECT omschrijving, app_versie FROM kull_mutaties WHERE id = ?', [$id]);
check('W-031: nieuwe datamutatie na de omzetting krijgt het volgende nummer, de app-versie en een omschrijving',
    $id === 41 && $rij['app_versie'] === appVersie() && $rij['omschrijving'] === 'Lener opgeslagen (lener gewijzigd)', json_encode($rij));
check('W-031: terugrekenen werkt over de omzetting heen', canoniek(standOp(12)) === $oud[12]);


array_map('unlink', glob("$map/*"));
rmdir($map);
exit($fouten ? 1 : 0);
