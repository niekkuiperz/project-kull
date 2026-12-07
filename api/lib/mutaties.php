<?php
// W-031: datamutaties. De database bewaart één actuele stand van de gegevens;
// elke opslag legt alleen vast wat er veranderde (oude en nieuwe inhoud per
// onderdeel). Terugzetten naar een eerder moment rekent de datamutaties sinds
// dat moment terug.
//
// Deze functies zijn puur (geen database), zodat ze los te testen zijn
// (tests/mutaties_test.php).

declare(strict_types=1);

// Onderdelen die per id worden vergeleken, met de naam in de omschrijving.
const MUTATIE_ONDERDELEN = [
    'geldgevers' => ['geldgever', 'geldgevers'],
    'leners' => ['lener', 'leners'],
    'leningen' => ['lening', 'leningen'],
    'ontvangsten' => ['ontvangst', 'ontvangsten'],
    'afschriftboekingen' => ['inleesbeslissing', 'inleesbeslissingen'],
    'inleesstand' => ['inleesstand van een rekening', 'inleesstanden van rekeningen'],
    'geen_lening_ibans' => ['onthouden IBAN (geen lening)', 'onthouden IBAN\'s (geen lening)'],
];

/** Vaste tekstvorm van de gegevens; ook de basis voor het controlegetal. */
function canoniek(mixed $data): string
{
    return json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR);
}

function standHash(mixed $data): string
{
    return hash('sha256', canoniek($data));
}

/** Een lijst van objecten die elk een uniek id hebben. */
function isCollectie(mixed $v): bool
{
    if (!is_array($v) || !array_is_list($v)) {
        return false;
    }
    $gezien = [];
    foreach ($v as $item) {
        if (!is_array($item) || !array_key_exists('id', $item) || !(is_string($item['id']) || is_int($item['id']))) {
            return false;
        }
        $sleutel = (string)$item['id'];
        if (isset($gezien[$sleutel])) {
            return false;
        }
        $gezien[$sleutel] = true;
    }
    return true;
}

function idsVan(array $lijst): array
{
    return array_map(fn ($i) => (string)$i['id'], $lijst);
}

/**
 * Volgorde na toevoegen en verwijderen: begin met de oude volgorde, haal de
 * verwijderde weg en voeg de nieuwe in op hun plaats.
 */
function afgeleideVolgorde(array $begin, array $weg, array $erbij): array
{
    $weg = array_flip($weg);
    $lijst = array_values(array_filter($begin, fn ($id) => !isset($weg[$id])));
    ksort($erbij);
    foreach ($erbij as $positie => $id) {
        array_splice($lijst, min($positie, count($lijst)), 0, [$id]);
    }
    return $lijst;
}

/** Wat er veranderde van $oud naar $nieuw (beide de volledige gegevens). */
function berekenMutatie(mixed $oud, mixed $nieuw): array
{
    $oud = is_array($oud) ? $oud : [];
    $nieuw = is_array($nieuw) ? $nieuw : [];
    $wijzigingen = [];
    $volgorde = [];
    $sleutels = array_values(array_unique(array_merge(array_keys($nieuw), array_keys($oud))));
    foreach ($sleutels as $k) {
        $heeftOud = array_key_exists($k, $oud);
        $heeftNieuw = array_key_exists($k, $nieuw);
        $vo = $oud[$k] ?? null;
        $vn = $nieuw[$k] ?? null;
        if ($heeftOud && $heeftNieuw && isCollectie($vo) && isCollectie($vn)) {
            $mapOud = [];
            foreach ($vo as $i => $item) {
                $mapOud[(string)$item['id']] = [$i, $item];
            }
            $mapNieuw = [];
            foreach ($vn as $i => $item) {
                $mapNieuw[(string)$item['id']] = [$i, $item];
            }
            $weg = [];
            $wegPos = [];
            foreach ($mapOud as $id => [$i, $item]) {
                if (!isset($mapNieuw[$id])) {
                    $wijzigingen[] = ['soort' => $k, 'id' => $item['id'], 'oud' => $item, 'nieuw' => null, 'positie' => $i];
                    $weg[] = (string)$id;
                    $wegPos[$i] = (string)$id;
                }
            }
            $erbij = [];
            foreach ($mapNieuw as $id => [$i, $item]) {
                if (!isset($mapOud[$id])) {
                    $wijzigingen[] = ['soort' => $k, 'id' => $item['id'], 'oud' => null, 'nieuw' => $item, 'positie' => $i];
                    $erbij[$i] = (string)$id;
                } elseif (canoniek($mapOud[$id][1]) !== canoniek($item)) {
                    $wijzigingen[] = ['soort' => $k, 'id' => $item['id'], 'oud' => $mapOud[$id][1], 'nieuw' => $item];
                }
            }
            $idsOud = idsVan($vo);
            $idsNieuw = idsVan($vn);
            $vooruitKlopt = afgeleideVolgorde($idsOud, $weg, $erbij) === $idsNieuw;
            $terugKlopt = afgeleideVolgorde($idsNieuw, array_values($erbij), $wegPos) === $idsOud;
            if (!$vooruitKlopt || !$terugKlopt) {
                $volgorde[$k] = ['oud' => $idsOud, 'nieuw' => $idsNieuw];
            }
        } elseif (!$heeftOud || !$heeftNieuw || canoniek($vo) !== canoniek($vn)) {
            $wijzigingen[] = [
                'soort' => 'veld', 'sleutel' => $k,
                'oud' => $vo, 'nieuw' => $vn, 'had_oud' => $heeftOud, 'heeft_nieuw' => $heeftNieuw,
            ];
        }
    }
    $m = ['wijzigingen' => $wijzigingen];
    if ($volgorde) {
        $m['volgorde'] = $volgorde;
    }
    if (array_keys($oud) !== array_keys($nieuw)) {
        $m['sleutels'] = ['oud' => array_keys($oud), 'nieuw' => array_keys($nieuw)];
    }
    return $m;
}

function isLeeg(array $mutatie): bool
{
    return !$mutatie['wijzigingen'] && empty($mutatie['volgorde']) && empty($mutatie['sleutels']);
}

/** Past een mutatie toe ($vooruit) of draait hem terug (!$vooruit). */
function pasMutatieToe(mixed $stand, array $mutatie, bool $vooruit): array
{
    $stand = is_array($stand) ? $stand : [];
    $van = $vooruit ? 'oud' : 'nieuw';
    $naar = $vooruit ? 'nieuw' : 'oud';
    $perOnderdeel = [];
    foreach ($mutatie['wijzigingen'] as $w) {
        if ($w['soort'] === 'veld') {
            $heeftDoel = $vooruit ? $w['heeft_nieuw'] : $w['had_oud'];
            if ($heeftDoel) {
                $stand[$w['sleutel']] = $w[$naar];
            } else {
                unset($stand[$w['sleutel']]);
            }
            continue;
        }
        $perOnderdeel[$w['soort']][] = $w;
    }
    foreach ($perOnderdeel as $k => $lijst) {
        $huidig = $stand[$k] ?? [];
        $map = [];
        foreach ($huidig as $item) {
            $map[(string)$item['id']] = $item;
        }
        $ids = idsVan($huidig);
        $weg = [];
        $erbij = [];
        foreach ($lijst as $w) {
            $id = (string)$w['id'];
            if ($w[$naar] === null) {
                unset($map[$id]);
                $weg[] = $id;
            } elseif ($w[$van] === null) {
                $map[$id] = $w[$naar];
                $erbij[$w['positie']] = $id;
            } else {
                $map[$id] = $w[$naar];
            }
        }
        $volgorde = isset($mutatie['volgorde'][$k]) ? $mutatie['volgorde'][$k][$naar] : afgeleideVolgorde($ids, $weg, $erbij);
        $stand[$k] = array_map(fn ($id) => $map[$id], $volgorde);
    }
    foreach (($mutatie['volgorde'] ?? []) as $k => $v) {
        if (!isset($perOnderdeel[$k]) && isset($stand[$k])) {
            $map = [];
            foreach ($stand[$k] as $item) {
                $map[(string)$item['id']] = $item;
            }
            $stand[$k] = array_map(fn ($id) => $map[$id], $v[$naar]);
        }
    }
    if (isset($mutatie['sleutels'])) {
        $geordend = [];
        foreach ($mutatie['sleutels'][$naar] as $s) {
            if (array_key_exists($s, $stand)) {
                $geordend[$s] = $stand[$s];
            }
        }
        $stand = $geordend;
    }
    return $stand;
}

/**
 * W-031 punt 7: een vastgelegde mutatie moet precies de nieuwe stand opleveren,
 * en teruggedraaid precies de oude.
 */
function mutatieKlopt(mixed $oud, mixed $nieuw, array $mutatie): bool
{
    $oud = is_array($oud) ? $oud : [];
    $nieuw = is_array($nieuw) ? $nieuw : [];
    return canoniek(pasMutatieToe($oud, $mutatie, true)) === canoniek($nieuw)
        && canoniek(pasMutatieToe($nieuw, $mutatie, false)) === canoniek($oud);
}

/** Korte automatische opsomming van wat er veranderde. */
function vatSamen(array $mutatie): string
{
    $tellers = [];
    $labels = [];
    foreach ($mutatie['wijzigingen'] as $w) {
        if ($w['soort'] === 'veld') {
            $tellers['instellingen']['gewijzigd'] = ($tellers['instellingen']['gewijzigd'] ?? 0) + 1;
            continue;
        }
        $actie = $w['oud'] === null ? 'toegevoegd' : ($w['nieuw'] === null ? 'verwijderd' : 'gewijzigd');
        $tellers[$w['soort']][$actie] = ($tellers[$w['soort']][$actie] ?? 0) + 1;
        $item = $w['nieuw'] ?? $w['oud'];
        if ($w['soort'] === 'leningen' && !empty($item['nummer'])) {
            $labels[$w['soort']][$actie][] = (string)$item['nummer'];
        }
    }
    $delen = [];
    foreach ($tellers as $soort => $perActie) {
        foreach ($perActie as $actie => $n) {
            if ($soort === 'instellingen') {
                $delen[] = 'instellingen gewijzigd';
                continue;
            }
            [$enkel, $meer] = MUTATIE_ONDERDELEN[$soort] ?? [$soort, $soort];
            $naam = $n === 1 ? $enkel : "$n $meer";
            $extra = isset($labels[$soort][$actie]) && count($labels[$soort][$actie]) <= 3 ? ' ' . implode(', ', $labels[$soort][$actie]) : '';
            $delen[] = "$naam$extra $actie";
        }
    }
    if ((!empty($mutatie['volgorde']) || !empty($mutatie['sleutels'])) && !$delen) {
        $delen[] = 'volgorde gewijzigd';
    }
    return $delen ? implode('; ', $delen) : 'geen wijziging';
}

/**
 * W-004/V-05: van een ontvangst uit een afschrift komen datum, bedrag en IBAN
 * van de bank; die mogen niet veranderen (verwijderen mag wel, V-04).
 * Geeft een foutmelding of null.
 */
function vergrendeldGeschonden(array $mutatie): ?string
{
    foreach ($mutatie['wijzigingen'] as $w) {
        if ($w['soort'] !== 'ontvangsten' || $w['oud'] === null || $w['nieuw'] === null) {
            continue;
        }
        if (($w['oud']['bron'] ?? '') !== 'afschrift') {
            continue;
        }
        foreach (['bron', 'datum', 'bedrag', 'tegenrekening', 'afschrift_kenmerk'] as $veld) {
            if (canoniek($w['oud'][$veld] ?? null) !== canoniek($w['nieuw'][$veld] ?? null)) {
                return 'Datum, bedrag en IBAN van een ontvangst uit een afschrift komen van de bank en kunnen niet worden gewijzigd.';
            }
        }
    }
    return null;
}
