<?php
// W-031: tests voor het berekenen, toepassen en terugdraaien van datamutaties.
// Gebruik: php tests/mutaties_test.php   (uitvoer: OK/FOUT per test)
// Alle gegevens zijn verzonnen.

declare(strict_types=1);
require __DIR__ . '/../api/lib/mutaties.php';

$fouten = 0;
function check(string $naam, bool $ok, string $info = ''): void
{
    global $fouten;
    if (!$ok) {
        $fouten++;
    }
    echo ($ok ? 'OK   ' : 'FOUT ') . $naam . ($ok ? '' : "  -> $info") . "\n";
}

$leeg = ['versie' => 1, 'geldgevers' => [['id' => 'prive', 'naam' => 'Privé'], ['id' => 'bv', 'naam' => 'BV']], 'leners' => [], 'leningen' => [], 'ontvangsten' => []];
$a = $leeg;
$a['leners'][] = ['id' => 'p1', 'naam' => 'A. Fictief', 'tegenrekeningen' => []];
$a['leningen'][] = ['id' => 'l1', 'nummer' => 'L-901', 'lener_ids' => ['p1'], 'hoofdsom' => 10000, 'rente' => 3.5, 'wijzigingen' => []];

$m = berekenMutatie($leeg, $a);
check('W-031: alleen de veranderde onderdelen worden vastgelegd', count($m['wijzigingen']) === 2, json_encode($m));
check('W-031: mutatie levert precies de nieuwe stand en teruggedraaid de oude', mutatieKlopt($leeg, $a, $m));
check('W-031: omschrijving noemt wat er veranderde', vatSamen($m) === 'lener toegevoegd; lening L-901 toegevoegd', vatSamen($m));

$b = $a;
$b['leningen'][0]['rente'] = 4.0;
$b['ontvangsten'][] = ['id' => 'o1', 'datum' => '2026-02-01', 'bedrag' => 437.5, 'regels' => [['lening_id' => 'l1', 'bedrag' => 437.5]]];
$m2 = berekenMutatie($a, $b);
check('W-031: wijziging bewaart oude en nieuwe inhoud van het onderdeel', $m2['wijzigingen'][0]['oud']['rente'] === 3.5 && $m2['wijzigingen'][0]['nieuw']['rente'] === 4.0, json_encode($m2));
check('W-031: gewijzigde lening en nieuwe ontvangst kloppen in beide richtingen', mutatieKlopt($a, $b, $m2));
check('W-031: zonder verschil een lege mutatie', isLeeg(berekenMutatie($b, $b)));

$c = $b;
array_splice($c['ontvangsten'], 0, 0, [['id' => 'o0', 'datum' => '2026-01-15', 'bedrag' => 10]]);
unset($c['leners'][0]);
$c['leners'] = array_values($c['leners']);
check('W-031: invoegen vooraan en verwijderen behouden de volgorde', mutatieKlopt($b, $c, berekenMutatie($b, $c)));

$d = $c;
$d['ontvangsten'] = array_reverse($d['ontvangsten']);
$md = berekenMutatie($c, $d);
check('W-031: alleen een andere volgorde wordt ook vastgelegd', !isLeeg($md) && mutatieKlopt($c, $d, $md), json_encode($md));

$e = ['ontvangsten' => $d['ontvangsten'], 'versie' => 1, 'leners' => [], 'extra' => ['x' => 1]];
check('W-031: andere sleutels en volgorde van sleutels kloppen', mutatieKlopt($d, $e, berekenMutatie($d, $e)));
check('W-031: van niets naar gegevens en terug', mutatieKlopt(null, $a, berekenMutatie(null, $a)) && mutatieKlopt($a, [], berekenMutatie($a, [])));

$f = $a;
$f['leners'][] = ['id' => 'p1', 'naam' => 'dubbel'];
check('W-031: lijst met een dubbel id wordt als geheel vastgelegd', mutatieKlopt($a, $f, berekenMutatie($a, $f)));
check('W-031: controlegetal hangt af van de inhoud', standHash($a) !== standHash($b) && standHash($a) === standHash(json_decode(canoniek($a), true)));

// Willekeurige reeks: terugzetten naar elk willekeurig moment geeft precies de stand van toen.
mt_srand(20261207);
$stand = $leeg;
$standen = [canoniek($stand)];
$mutaties = [];
$alleKloppen = true;
for ($stap = 0; $stap < 300; $stap++) {
    $nieuw = $stand;
    $soort = ['leners', 'leningen', 'ontvangsten', 'afschriftboekingen'][mt_rand(0, 3)];
    $nieuw[$soort] ??= [];
    $actie = mt_rand(0, 9);
    $n = count($nieuw[$soort]);
    if ($actie < 4 || $n === 0) {
        $item = ['id' => "$soort-$stap", 'bedrag' => mt_rand(1, 99999) / 100, 'tekst' => "fictief é $stap"];
        array_splice($nieuw[$soort], mt_rand(0, $n), 0, [$item]);
    } elseif ($actie < 7) {
        $i = mt_rand(0, $n - 1);
        $nieuw[$soort][$i]['bedrag'] = mt_rand(1, 99999) / 100;
        $nieuw[$soort][$i]['regels'] = [['nr' => $stap]];
    } elseif ($actie < 9) {
        array_splice($nieuw[$soort], mt_rand(0, $n - 1), 1);
    } else {
        shuffle($nieuw[$soort]);
    }
    if (mt_rand(0, 20) === 0) {
        $nieuw['instelling'] = ['stap' => $stap];
    }
    $m = berekenMutatie($stand, $nieuw);
    if (!mutatieKlopt($stand, $nieuw, $m)) {
        $alleKloppen = false;
    }
    $mutaties[] = json_decode(json_encode($m), true); // zoals uit de database
    $stand = json_decode(canoniek($nieuw), true);
    $standen[] = canoniek($stand);
}
check('W-031: 300 willekeurige wijzigingen kloppen elk in beide richtingen', $alleKloppen);
$terugOk = true;
$huidig = $stand;
for ($i = count($mutaties) - 1; $i >= 0; $i--) {
    $huidig = pasMutatieToe($huidig, $mutaties[$i], false);
    if (canoniek($huidig) !== $standen[$i]) {
        $terugOk = false;
        break;
    }
}
check('W-031: terugzetten naar elk willekeurig moment geeft precies de stand van toen', $terugOk);
$grootte = array_sum(array_map(fn ($m) => strlen(canoniek($m)), $mutaties)) / count($mutaties);
check('W-031: een datamutatie is klein (gemiddeld minder dan 2 kB)', $grootte < 2000, (string)$grootte);

exit($fouten ? 1 : 0);
