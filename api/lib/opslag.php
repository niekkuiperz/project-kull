<?php
// W-031: opslag van de gegevens als één actuele stand plus datamutaties.
// Wordt alleen via api/index.php geladen (na kern.php en mutaties.php).

declare(strict_types=1);

/**
 * W-031 punt 3: de app-versie bepaalt de server zelf, uit js/versie.js naast
 * de api-map. Zo kan de browser geen andere versie opgeven.
 */
function appVersie(): string
{
    static $versie = null;
    if ($versie === null) {
        $bestand = @file_get_contents(dirname(__DIR__, 2) . '/js/versie.js');
        $versie = ($bestand !== false && preg_match("/VERSIE\\s*=\\s*'([0-9A-Za-z.\\-]+)'/", $bestand, $m)) ? $m[1] : 'onbekend';
    }
    return $versie;
}

function leesStand(): array
{
    $rij = eenRij('SELECT data, mutatie_id, hash FROM kull_stand WHERE id = 1');
    if (!$rij) {
        throw new ApiFout('De gegevens zijn nog niet klaargezet.', 500);
    }
    return ['data' => json_decode($rij['data'], true), 'mutatie_id' => (int)$rij['mutatie_id'], 'hash' => $rij['hash']];
}

/**
 * Zorgt dat er een actuele stand is. De eerste keer na de overstap naar
 * datamutaties worden de opgeslagen volledige kopieën (kull_versies) omgezet:
 * het verschil tussen elke twee opeenvolgende kopieën wordt één datamutatie,
 * met hetzelfde nummer, dezelfde tijd en dezelfde naam. Daarna wordt
 * gecontroleerd dat terugrekenen elke oude kopie precies teruggeeft; anders
 * gaat de omzetting niet door en blijft alles zoals het was.
 * Bij een nieuwe app-versie komt er één volledige kopie bij (punt 6).
 */
function zorgVoorStand(): void
{
    if (!eenRij('SELECT id FROM kull_stand WHERE id = 1')) {
        startSchrijven();
        try {
            if (!eenRij('SELECT id FROM kull_stand WHERE id = 1')) {
                zetOm();
            }
            stopSchrijven(true);
        } catch (Throwable $e) {
            stopSchrijven(false);
            throw $e;
        }
    }
    $versie = appVersie();
    if (!eenRij('SELECT id FROM kull_kopieen WHERE app_versie = ?', [$versie])) {
        startSchrijven();
        try {
            if (!eenRij('SELECT id FROM kull_kopieen WHERE app_versie = ?', [$versie])) {
                $s = eenRij('SELECT data, mutatie_id FROM kull_stand WHERE id = 1');
                voerUit('INSERT INTO kull_kopieen (app_versie, mutatie_id, tijd, data) VALUES (?, ?, ?, ?)', [$versie, (int)$s['mutatie_id'], time(), $s['data']]);
            }
            stopSchrijven(true);
        } catch (Throwable $e) {
            stopSchrijven(false);
            throw $e;
        }
    }
}

function zetOm(): void
{
    $ids = array_map(fn ($r) => (int)$r['id'], alleRijen('SELECT id FROM kull_versies ORDER BY id'));
    $vorige = null;
    $mutaties = [];
    $kopieen = [];
    foreach ($ids as $id) {
        $rij = eenRij('SELECT data, opgeslagen_op, opgeslagen_door, opgeslagen_door_naam FROM kull_versies WHERE id = ?', [$id]);
        $data = json_decode($rij['data'], true);
        $m = berekenMutatie($vorige, $data);
        if (!mutatieKlopt($vorige, $data, $m)) {
            throw new ApiFout("De omzetting naar datamutaties is gestopt: versie $id kon niet precies worden vastgelegd. Er is niets veranderd.", 500);
        }
        $kopieen[$id] = canoniek($data);
        $mutaties[$id] = $m;
        voerUit(
            'INSERT INTO kull_mutaties (id, tijd, door, door_naam, app_versie, soort, omschrijving, inhoud, hash_na) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
            [$id, (int)$rij['opgeslagen_op'], $rij['opgeslagen_door'], $rij['opgeslagen_door_naam'], 'vóór 2.0.0', 'omzetting',
             'Omgezet uit Versiebeheer (versie ' . $id . '): ' . vatSamen($m), canoniek($m), standHash($data)]
        );
        $vorige = $data;
    }
    // Controle: terugrekenen vanaf de laatste stand geeft elke oude kopie terug.
    $stand = $vorige;
    for ($i = count($ids) - 1; $i >= 0; $i--) {
        if (canoniek($stand) !== $kopieen[$ids[$i]]) {
            throw new ApiFout('De omzetting naar datamutaties is gestopt: terugrekenen gaf niet precies de oude versie ' . $ids[$i] . '. Er is niets veranderd.', 500);
        }
        $stand = pasMutatieToe($stand, json_decode(canoniek($mutaties[$ids[$i]]), true), false);
    }
    $laatste = $ids ? end($ids) : 0;
    voerUit('INSERT INTO kull_stand (id, data, mutatie_id, hash) VALUES (1, ?, ?, ?)', [canoniek($vorige), $laatste, standHash($vorige)]);
    if ($ids) {
        logGebeurtenis(null, 'omzetting', count($ids) . ' versies omgezet naar datamutaties');
    }
}

/**
 * Legt één datamutatie vast en werkt de stand bij. Moet binnen
 * startSchrijven() worden aangeroepen. Geeft het nummer van de nieuwe
 * datamutatie terug, of het huidige nummer als er niets veranderde.
 */
function slaMutatieOp(array $stand, mixed $nieuw, array $gebruiker, string $soort, string $reden): int
{
    $m = berekenMutatie($stand['data'], $nieuw);
    if (isLeeg($m)) {
        return $stand['mutatie_id'];
    }
    if ($soort === 'wijziging' && ($fout = vergrendeldGeschonden($m)) !== null) {
        throw new ApiFout($fout);
    }
    // Punt 7: weiger als de vastgelegde mutatie niet precies de nieuwe stand oplevert.
    if (!mutatieKlopt($stand['data'], $nieuw, $m)) {
        throw new ApiFout('Opslaan geweigerd: de wijziging kon niet precies worden vastgelegd. Er is niets veranderd.', 500);
    }
    $samenvatting = vatSamen($m);
    $omschrijving = $reden !== '' ? "$reden ($samenvatting)" : $samenvatting;
    voerUit(
        'INSERT INTO kull_mutaties (tijd, door, door_naam, app_versie, soort, omschrijving, inhoud, hash_na) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        [time(), $gebruiker['id'], $gebruiker['naam'], appVersie(), $soort, mb_substr($omschrijving, 0, 1000), canoniek($m), standHash($nieuw)]
    );
    $id = (int)db()->lastInsertId();
    voerUit('UPDATE kull_stand SET data = ?, mutatie_id = ?, hash = ? WHERE id = 1', [canoniek($nieuw), $id, standHash($nieuw)]);
    return $id;
}

/**
 * De stand van vlak na datamutatie $doel, door de latere datamutaties in
 * omgekeerde volgorde terug te rekenen. Controleert het controlegetal.
 */
function standOp(int $doel): mixed
{
    $stand = leesStand();
    if ($doel === $stand['mutatie_id']) {
        return $stand['data'];
    }
    $verwacht = null;
    if ($doel > 0) {
        $rij = eenRij('SELECT hash_na FROM kull_mutaties WHERE id = ?', [$doel]);
        if (!$rij) {
            throw new ApiFout('Deze datamutatie bestaat niet.', 404);
        }
        $verwacht = $rij['hash_na'];
    }
    $data = $stand['data'];
    $st = db()->prepare('SELECT inhoud FROM kull_mutaties WHERE id > ? ORDER BY id DESC');
    $st->execute([$doel]);
    while ($rij = $st->fetch()) {
        $data = pasMutatieToe($data, json_decode($rij['inhoud'], true), false);
    }
    if ($verwacht !== null && standHash($data) !== $verwacht) {
        throw new ApiFout('Terugrekenen gaf niet precies de stand van toen (controlegetal klopt niet). Er is niets veranderd.', 500);
    }
    return $doel === 0 ? null : $data;
}

/** W-004: controle op de vorm van een dagafschrift uit de browser. */
function controleerDagafschrift(mixed $d): array
{
    $fout = fn () => throw new ApiFout('Ongeldig dagafschrift.');
    if (!is_array($d)) {
        $fout();
    }
    $tekst = function ($v, int $max) use ($fout): string {
        if (!is_string($v) || mb_strlen($v) > $max) {
            $fout();
        }
        return $v;
    };
    $datum = function ($v) use ($fout): string {
        if (!is_string($v) || !preg_match('/^\d{4}-\d{2}-\d{2}$/', $v)) {
            $fout();
        }
        return $v;
    };
    $geheel = function ($v) use ($fout): int {
        if (!is_int($v)) {
            $fout();
        }
        return $v;
    };
    $boekingen = $d['boekingen'] ?? null;
    if (!is_array($boekingen) || !array_is_list($boekingen) || count($boekingen) > 2000) {
        $fout();
    }
    $uit = [
        'code' => $tekst($d['code'] ?? null, 100),
        'iban' => strtoupper(preg_replace('/\s+/', '', $tekst($d['iban'] ?? null, 40))),
        'datum' => $datum($d['datum'] ?? null),
        'beginsaldo' => $geheel($d['beginsaldo'] ?? null),
        'eindsaldo' => $geheel($d['eindsaldo'] ?? null),
        'boekingen' => [],
    ];
    if ($uit['code'] === '' || $uit['iban'] === '') {
        $fout();
    }
    foreach ($boekingen as $b) {
        if (!is_array($b) || !in_array($b['richting'] ?? null, ['bij', 'af'], true)) {
            $fout();
        }
        $uit['boekingen'][] = [
            'nr' => $geheel($b['nr'] ?? null),
            'kenmerk' => $tekst($b['kenmerk'] ?? '', 100),
            'richting' => $b['richting'],
            'bedrag' => $geheel($b['bedrag'] ?? null),
            'boekdatum' => $datum($b['boekdatum'] ?? null),
            'valutadatum' => $datum($b['valutadatum'] ?? null),
            'bankcode' => $tekst($b['bankcode'] ?? '', 40),
            'naam' => $tekst($b['naam'] ?? '', 200),
            'iban' => $tekst($b['iban'] ?? '', 40),
            'omschrijving' => $tekst($b['omschrijving'] ?? '', 1000),
        ];
    }
    return $uit;
}
