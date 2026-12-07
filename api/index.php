<?php
// API van Project Kull. Eén ingang; de actie staat in ?actie=...
// Alle antwoorden zijn JSON. Wijzigende verzoeken (POST) vereisen de
// CSRF-sleutel uit "sessie" in de kop X-CSRF.

declare(strict_types=1);

require __DIR__ . '/lib/kern.php';
require __DIR__ . '/lib/totp.php';
require __DIR__ . '/lib/mutaties.php';
require __DIR__ . '/lib/opslag.php';

set_exception_handler(function (Throwable $e): void {
    if ($e instanceof ApiFout) {
        antwoord(['fout' => $e->getMessage()], $e->status);
    }
    error_log('[kull] ' . $e::class . ': ' . $e->getMessage() . ' in ' . $e->getFile() . ':' . $e->getLine());
    antwoord(['fout' => 'Er ging iets mis op de server. Probeer het later opnieuw.'], 500);
});

if (!function_exists('sodium_crypto_secretbox')) {
    throw new ApiFout('De PHP-extensie sodium ontbreekt op deze server. Vraag de hoster om die aan te zetten.', 500);
}

config();
startSessie();

$methode = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$actie = (string)($_GET['actie'] ?? '');
$posts = [
    'installeren', 'inloggen', 'totp_start', 'totp_bevestigen', 'totp', 'wachtwoord', 'uitloggen', 'opslaan',
    'gebruiker_toevoegen', 'gebruiker_wijzigen', 'gebruiker_herstel',
    'wens_indienen', 'wens_status', 'gebruiker_verwijderen', 'terugzetten',
    'afschriften_opslaan', 'afschriften_verwijderen', 'afschriften_leegmaken',
];
$gets = ['sessie', 'sessie_status', 'laad', 'historie', 'versie', 'gebruikers', 'gebeurtenissen', 'wensen', 'afschriften'];

if (in_array($actie, $posts, true)) {
    if ($methode !== 'POST') {
        throw new ApiFout('Methode niet toegestaan.', 405);
    }
    controleerCsrf();
    vereisHttps();
    $in = invoer();
} elseif (in_array($actie, $gets, true)) {
    if ($methode !== 'GET') {
        throw new ApiFout('Methode niet toegestaan.', 405);
    }
    $in = [];
} else {
    throw new ApiFout('Onbekende actie.', 404);
}

$naam = config()['app_naam'] ?? 'Project Kull';

switch ($actie) {
    // -----------------------------------------------------------------------
    // Inloggen
    // -----------------------------------------------------------------------
    case 'sessie':
        $aantal = (int)eenRij('SELECT COUNT(*) AS n FROM kull_gebruikers')['n'];
        $g = huidigeGebruiker();
        $stap = $aantal === 0 ? 'installeren' : ($g ? ($_SESSION['stap'] ?? 'inloggen') : 'inloggen');
        antwoord([
            'stap' => $stap,
            'csrf' => $_SESSION['csrf'],
            'gebruiker' => ($g && $stap === 'klaar') ? publiekeGebruiker($g) : null,
            'app_naam' => $naam,
            'omgeving' => omgeving(),
        ]);

    // W-025: is de sessie nog geldig? Telt niet als activiteit (zie startSessie),
    // zodat het regelmatig nagaan de sessie niet verlengt.
    case 'sessie_status':
        $g = huidigeGebruiker();
        antwoord(['ingelogd' => (bool)$g && ($_SESSION['stap'] ?? '') === 'klaar']);

    case 'installeren':
        // Eerste beheerder aanmaken. Alleen mogelijk zolang er nog geen
        // gebruikers zijn, en alleen met de installatiecode uit config.php.
        controleerBlokkade('installatie');
        $code = tekstVeld($in, 'code', 200);
        if (!hash_equals((string)config()['installatie_code'], $code)) {
            registreerMislukt('installatie');
            throw new ApiFout('De installatiecode klopt niet.', 403);
        }
        $email = geldigEmail(tekstVeld($in, 'email'));
        $gebruikersnaam = tekstVeld($in, 'naam', 100);
        $wachtwoord = (string)($in['wachtwoord'] ?? '');
        if ($gebruikersnaam === '') {
            throw new ApiFout('Vul je naam in.');
        }
        controleerNieuwWachtwoord($wachtwoord, $email);
        $hash = password_hash($wachtwoord, PASSWORD_DEFAULT);
        startSchrijven();
        try {
            if ((int)eenRij('SELECT COUNT(*) AS n FROM kull_gebruikers')['n'] > 0) {
                throw new ApiFout('De installatie is al gedaan.', 409);
            }
            voerUit(
                'INSERT INTO kull_gebruikers (email, naam, rol, wachtwoord_hash, moet_wachtwoord_wijzigen, aangemaakt_op) VALUES (?, ?, ?, ?, 0, ?)',
                [$email, $gebruikersnaam, 'beheerder', $hash, time()]
            );
            $id = (int)db()->lastInsertId();
            stopSchrijven(true);
        } catch (Throwable $e) {
            stopSchrijven(false);
            throw $e;
        }
        logGebeurtenis($id, 'installatie', "Eerste beheerder aangemaakt: $email");
        vernieuwSessie();
        $_SESSION['gebruiker_id'] = $id;
        $_SESSION['sessie_versie'] = 0;
        $_SESSION['begonnen'] = time();
        $_SESSION['stap'] = 'totp_instellen';
        antwoord(['stap' => 'totp_instellen', 'csrf' => $_SESSION['csrf']]);

    case 'inloggen':
        $email = mb_strtolower(tekstVeld($in, 'email'));
        $wachtwoord = (string)($in['wachtwoord'] ?? '');
        controleerBlokkade($email);
        $g = $email !== '' ? eenRij('SELECT * FROM kull_gebruikers WHERE email = ?', [$email]) : null;
        if (!$g) {
            nepVerificatie($wachtwoord);
        }
        if (!$g || !(int)$g['actief'] || !password_verify($wachtwoord, $g['wachtwoord_hash'])) {
            registreerMislukt($email);
            logGebeurtenis($g ? (int)$g['id'] : null, 'inloggen_mislukt', "Mislukte inlogpoging voor $email");
            throw new ApiFout('E-mailadres of wachtwoord klopt niet.', 401);
        }
        if (password_needs_rehash($g['wachtwoord_hash'], PASSWORD_DEFAULT)) {
            voerUit('UPDATE kull_gebruikers SET wachtwoord_hash = ? WHERE id = ?', [password_hash($wachtwoord, PASSWORD_DEFAULT), $g['id']]);
        }
        vernieuwSessie();
        $_SESSION['gebruiker_id'] = (int)$g['id'];
        $_SESSION['sessie_versie'] = (int)$g['sessie_versie'];
        $_SESSION['begonnen'] = time();
        $_SESSION['stap'] = $g['totp_geheim'] ? 'totp' : 'totp_instellen';
        antwoord(['stap' => $_SESSION['stap'], 'csrf' => $_SESSION['csrf']]);

    case 'totp_start':
        $g = huidigeGebruiker();
        if (!$g || ($_SESSION['stap'] ?? '') !== 'totp_instellen') {
            throw new ApiFout('Log eerst in.', 401);
        }
        $_SESSION['totp_nieuw'] ??= nieuwTotpGeheim();
        antwoord(['geheim' => $_SESSION['totp_nieuw'], 'uri' => totpUri($_SESSION['totp_nieuw'], $g['email'], $naam)]);

    case 'totp_bevestigen':
    case 'totp':
        $g = huidigeGebruiker();
        $verwacht = $actie === 'totp' ? 'totp' : 'totp_instellen';
        if (!$g || ($_SESSION['stap'] ?? '') !== $verwacht) {
            throw new ApiFout('Log eerst in.', 401);
        }
        controleerBlokkade($g['email']);
        $geheim = $actie === 'totp' ? ontsleutel($g['totp_geheim']) : ($_SESSION['totp_nieuw'] ?? '');
        if ($geheim === '') {
            throw new ApiFout('Begin opnieuw met het koppelen van de app.', 400);
        }
        $stap = controleerTotp($geheim, tekstVeld($in, 'code', 20), (int)$g['totp_laatste_stap']);
        if ($stap === null) {
            registreerMislukt($g['email']);
            logGebeurtenis((int)$g['id'], 'code_mislukt', 'Onjuiste code uit de authenticator-app');
            throw new ApiFout('De code klopt niet of is verlopen. Probeer de volgende code.', 401);
        }
        if ($actie === 'totp_bevestigen') {
            voerUit('UPDATE kull_gebruikers SET totp_geheim = ?, totp_laatste_stap = ? WHERE id = ?', [versleutel($geheim), $stap, $g['id']]);
            unset($_SESSION['totp_nieuw']);
            logGebeurtenis((int)$g['id'], 'tweestaps_ingesteld', 'Authenticator-app gekoppeld');
        } else {
            voerUit('UPDATE kull_gebruikers SET totp_laatste_stap = ? WHERE id = ?', [$stap, $g['id']]);
        }
        voerUit('UPDATE kull_gebruikers SET laatste_login = ? WHERE id = ?', [time(), $g['id']]);
        wisPogingen($g['email']);
        logGebeurtenis((int)$g['id'], 'ingelogd', 'Ingelogd');
        vernieuwSessie();
        $_SESSION['stap'] = (int)$g['moet_wachtwoord_wijzigen'] ? 'wachtwoord_wijzigen' : 'klaar';
        antwoord(['stap' => $_SESSION['stap'], 'csrf' => $_SESSION['csrf']]);

    case 'wachtwoord':
        $g = huidigeGebruiker();
        $stap = $_SESSION['stap'] ?? '';
        if (!$g || ($stap !== 'klaar' && $stap !== 'wachtwoord_wijzigen')) {
            throw new ApiFout('Log eerst in.', 401);
        }
        if ($stap === 'klaar') {
            controleerBlokkade($g['email']);
            if (!password_verify((string)($in['huidig'] ?? ''), $g['wachtwoord_hash'])) {
                registreerMislukt($g['email']);
                throw new ApiFout('Je huidige wachtwoord klopt niet.', 401);
            }
        }
        $nieuw = (string)($in['nieuw'] ?? '');
        controleerNieuwWachtwoord($nieuw, $g['email']);
        if (password_verify($nieuw, $g['wachtwoord_hash'])) {
            throw new ApiFout('Kies een ander wachtwoord dan het huidige.');
        }
        $versie = (int)$g['sessie_versie'] + 1;
        voerUit(
            'UPDATE kull_gebruikers SET wachtwoord_hash = ?, moet_wachtwoord_wijzigen = 0, sessie_versie = ? WHERE id = ?',
            [password_hash($nieuw, PASSWORD_DEFAULT), $versie, $g['id']]
        );
        logGebeurtenis((int)$g['id'], 'wachtwoord_gewijzigd', 'Wachtwoord gewijzigd');
        vernieuwSessie();
        $_SESSION['sessie_versie'] = $versie; // andere sessies van deze gebruiker vervallen
        $_SESSION['stap'] = 'klaar';
        antwoord(['stap' => 'klaar', 'csrf' => $_SESSION['csrf']]);

    case 'uitloggen':
        if (!empty($_SESSION['gebruiker_id'])) {
            logGebeurtenis((int)$_SESSION['gebruiker_id'], 'uitgelogd', 'Uitgelogd');
        }
        beeindigSessie();
        antwoord(['ok' => true]);

    // -----------------------------------------------------------------------
    // Gegevens (W-031): één actuele stand; elke opslag is één datamutatie
    // die alleen vastlegt wat er veranderde.
    // -----------------------------------------------------------------------
    case 'laad':
        vereisIngelogd();
        zorgVoorStand();
        $stand = leesStand();
        antwoord(['versie' => $stand['mutatie_id'], 'data' => $stand['data'], 'app_versie' => appVersie()]);

    case 'opslaan':
        $g = vereisRol(['beheerder', 'eigenaar']);
        $data = $in['data'] ?? null;
        foreach (['leners', 'leningen', 'ontvangsten'] as $lijst) {
            if (!is_array($data) || !isset($data[$lijst]) || !is_array($data[$lijst]) || !array_is_list($data[$lijst])) {
                throw new ApiFout('Ongeldige gegevens.');
            }
        }
        $vorige = $in['vorige'] ?? null;
        if (!is_int($vorige) || $vorige < 0) {
            throw new ApiFout('Ongeldige versie.');
        }
        $reden = tekstVeld($in, 'reden', 200);
        zorgVoorStand();
        startSchrijven(); // één opslag tegelijk
        try {
            $stand = leesStand();
            if ($stand['mutatie_id'] !== $vorige) {
                throw new ApiFout('conflict: iemand anders heeft intussen iets opgeslagen.', 409);
            }
            $id = slaMutatieOp($stand, json_decode(canoniek($data), true), $g, 'wijziging', $reden);
            stopSchrijven(true);
        } catch (Throwable $e) {
            stopSchrijven(false);
            throw $e;
        }
        antwoord(['versie' => $id]);

    case 'historie':
        // W-031 punt 2: alle datamutaties zijn te doorlopen, per 100.
        vereisIngelogd();
        zorgVoorStand();
        $voor = (int)($_GET['voor'] ?? 0);
        $rijen = $voor > 0
            ? alleRijen('SELECT id, tijd, door_naam, app_versie, soort, omschrijving FROM kull_mutaties WHERE id < ? ORDER BY id DESC LIMIT 101', [$voor])
            : alleRijen('SELECT id, tijd, door_naam, app_versie, soort, omschrijving FROM kull_mutaties ORDER BY id DESC LIMIT 101');
        $meer = count($rijen) > 100;
        antwoord(['meer' => $meer, 'versies' => array_map(fn ($r) => [
            'versie' => (int)$r['id'],
            'opgeslagen_op' => gmdate('c', (int)$r['tijd']),
            'door' => $r['door_naam'],
            'app_versie' => $r['app_versie'],
            'soort' => $r['soort'],
            'omschrijving' => $r['omschrijving'],
        ], array_slice($rijen, 0, 100))]);

    case 'versie':
        vereisIngelogd();
        zorgVoorStand();
        $doel = (int)($_GET['id'] ?? 0);
        if ($doel <= 0) {
            throw new ApiFout('Deze versie bestaat niet.', 404);
        }
        antwoord(['data' => standOp($doel)]);

    case 'terugzetten':
        // W-031 punt 5: terug naar de stand van vlak na een eerdere
        // datamutatie. Het terugzetten is zelf ook een datamutatie, dus weer
        // ongedaan te maken; niets gaat verloren.
        $g = vereisRol(['beheerder', 'eigenaar']);
        $doel = $in['naar'] ?? null;
        $vorige = $in['vorige'] ?? null;
        if (!is_int($doel) || $doel <= 0 || !is_int($vorige)) {
            throw new ApiFout('Ongeldige gegevens.');
        }
        zorgVoorStand();
        startSchrijven();
        try {
            $stand = leesStand();
            if ($stand['mutatie_id'] !== $vorige) {
                throw new ApiFout('conflict: iemand anders heeft intussen iets opgeslagen.', 409);
            }
            $data = standOp($doel);
            $id = slaMutatieOp($stand, $data, $g, 'terugzetten', "Teruggezet naar de stand na datamutatie $doel");
            stopSchrijven(true);
        } catch (Throwable $e) {
            stopSchrijven(false);
            throw $e;
        }
        logGebeurtenis((int)$g['id'], 'teruggezet', "Gegevens teruggezet naar datamutatie $doel");
        antwoord(['versie' => $id, 'data' => leesStand()['data']]);

    // -----------------------------------------------------------------------
    // W-004/V-20: tijdelijke tabel met ingelezen dagafschriften. Alleen
    // beheerder en bewerken (V-07). De browser leest de zip en stuurt de
    // dagafschriften als gegevens; de server leest zelf geen bankbestanden.
    // -----------------------------------------------------------------------
    case 'afschriften':
        vereisRol(['beheerder', 'eigenaar']);
        $rijen = alleRijen('SELECT inhoud, geladen_op, geladen_door FROM kull_afschriften ORDER BY datum, id');
        antwoord(['dagafschriften' => array_map(function ($r) {
            $d = json_decode($r['inhoud'], true);
            $d['geladen_op'] = gmdate('c', (int)$r['geladen_op']);
            $d['geladen_door'] = $r['geladen_door'];
            return $d;
        }, $rijen)]);

    case 'afschriften_opslaan':
        $g = vereisRol(['beheerder', 'eigenaar']);
        $lijst = $in['dagafschriften'] ?? null;
        if (!is_array($lijst) || !array_is_list($lijst) || count($lijst) > 1000) {
            throw new ApiFout('Ongeldige gegevens.');
        }
        zorgVoorStand();
        $stand = leesStand()['data'] ?? [];
        $eigen = [];
        foreach (($stand['geldgevers'] ?? []) as $gg) {
            foreach (($gg['rekeningen'] ?? []) as $r) {
                $eigen[strtoupper(preg_replace('/\s+/', '', (string)$r))] = true;
            }
        }
        $verwerkt = [];
        foreach (($stand['afschriften'] ?? []) as $a) {
            if (($a['verwerkt'] ?? true) !== false) {
                $verwerkt[(string)($a['id'] ?? '')] = true;
            }
        }
        $opgeslagen = 0;
        $overgeslagen = 0;
        startSchrijven();
        try {
            foreach ($lijst as $dag) {
                $dag = controleerDagafschrift($dag);
                if (!isset($eigen[$dag['iban']])) {
                    throw new ApiFout('Een afschrift hoort niet bij een eigen rekening onder Instellingen.');
                }
                if (isset($verwerkt[$dag['code']]) || eenRij('SELECT id FROM kull_afschriften WHERE code = ?', [$dag['code']])) {
                    $overgeslagen++;
                    continue;
                }
                voerUit(
                    'INSERT INTO kull_afschriften (code, rekening, datum, inhoud, geladen_op, geladen_door) VALUES (?, ?, ?, ?, ?, ?)',
                    [$dag['code'], $dag['iban'], $dag['datum'], canoniek($dag), time(), $g['naam']]
                );
                $opgeslagen++;
            }
            stopSchrijven(true);
        } catch (Throwable $e) {
            stopSchrijven(false);
            throw $e;
        }
        if ($opgeslagen) {
            logGebeurtenis((int)$g['id'], 'afschriften', "$opgeslagen dagafschriften ingelezen in de tijdelijke tabel");
        }
        antwoord(['opgeslagen' => $opgeslagen, 'overgeslagen' => $overgeslagen]);

    case 'afschriften_verwijderen':
        // Alleen dagafschriften die in de administratie als verwerkt staan.
        vereisRol(['beheerder', 'eigenaar']);
        $codes = $in['codes'] ?? null;
        if (!is_array($codes) || !array_is_list($codes) || count($codes) > 1000) {
            throw new ApiFout('Ongeldige gegevens.');
        }
        zorgVoorStand();
        $verwerkt = [];
        foreach ((leesStand()['data']['afschriften'] ?? []) as $a) {
            if (($a['verwerkt'] ?? true) !== false) {
                $verwerkt[(string)($a['id'] ?? '')] = true;
            }
        }
        $weg = 0;
        foreach ($codes as $c) {
            if (is_string($c) && isset($verwerkt[$c])) {
                voerUit('DELETE FROM kull_afschriften WHERE code = ?', [$c]);
                $weg++;
            }
        }
        antwoord(['verwijderd' => $weg]);

    case 'afschriften_leegmaken':
        $g = vereisRol(['beheerder']);
        $n = (int)eenRij('SELECT COUNT(*) AS n FROM kull_afschriften')['n'];
        voerUit('DELETE FROM kull_afschriften');
        logGebeurtenis((int)$g['id'], 'afschriften', "Tijdelijke tabel leeggemaakt ($n dagafschriften)");
        antwoord(['verwijderd' => $n]);

    // -----------------------------------------------------------------------
    // Gebruikersbeheer (alleen beheerder)
    // -----------------------------------------------------------------------
    case 'gebruikers':
        vereisRol(['beheerder']);
        $rijen = alleRijen('SELECT id, naam, email, rol, actief, totp_geheim, moet_wachtwoord_wijzigen, laatste_login FROM kull_gebruikers ORDER BY naam');
        antwoord(['gebruikers' => array_map(fn ($r) => [
            'id' => (int)$r['id'],
            'naam' => $r['naam'],
            'email' => $r['email'],
            'rol' => $r['rol'],
            'actief' => (bool)$r['actief'],
            'tweestaps' => $r['totp_geheim'] !== null,
            'moet_wachtwoord_wijzigen' => (bool)$r['moet_wachtwoord_wijzigen'],
            'laatste_login' => $r['laatste_login'] ? gmdate('c', (int)$r['laatste_login']) : null,
        ], $rijen)]);

    case 'gebruiker_toevoegen':
        $beheerder = vereisRol(['beheerder']);
        $email = geldigEmail(tekstVeld($in, 'email'));
        $gebruikersnaam = tekstVeld($in, 'naam', 100);
        $rol = tekstVeld($in, 'rol', 20);
        if ($gebruikersnaam === '' || !in_array($rol, ROLLEN, true)) {
            throw new ApiFout('Vul een naam in en kies een rol.');
        }
        if (eenRij('SELECT id FROM kull_gebruikers WHERE email = ?', [$email])) {
            throw new ApiFout('Er is al een gebruiker met dit e-mailadres.', 409);
        }
        $tijdelijk = tijdelijkWachtwoord();
        voerUit(
            'INSERT INTO kull_gebruikers (email, naam, rol, wachtwoord_hash, moet_wachtwoord_wijzigen, aangemaakt_op) VALUES (?, ?, ?, ?, 1, ?)',
            [$email, $gebruikersnaam, $rol, password_hash($tijdelijk, PASSWORD_DEFAULT), time()]
        );
        logGebeurtenis((int)$beheerder['id'], 'gebruiker_toegevoegd', "Gebruiker toegevoegd: $email ($rol)");
        antwoord(['tijdelijk_wachtwoord' => $tijdelijk]);

    case 'gebruiker_wijzigen':
        $beheerder = vereisRol(['beheerder']);
        $doel = eenRij('SELECT * FROM kull_gebruikers WHERE id = ?', [(int)($in['id'] ?? 0)]);
        if (!$doel) {
            throw new ApiFout('Gebruiker niet gevonden.', 404);
        }
        $gebruikersnaam = tekstVeld($in, 'naam', 100) ?: $doel['naam'];
        $rol = tekstVeld($in, 'rol', 20) ?: $doel['rol'];
        $actief = array_key_exists('actief', $in) ? (bool)$in['actief'] : (bool)$doel['actief'];
        if (!in_array($rol, ROLLEN, true)) {
            throw new ApiFout('Onbekende rol.');
        }
        if ((int)$doel['id'] === (int)$beheerder['id'] && ($rol !== 'beheerder' || !$actief)) {
            throw new ApiFout('Je kunt je eigen rol niet verlagen en jezelf niet blokkeren.');
        }
        // W-008: controle en wijziging in één schrijfslot, zodat twee
        // beheerders die elkaar tegelijk verlagen niet samen op nul uitkomen.
        startSchrijven();
        try {
            $huidig = eenRij('SELECT * FROM kull_gebruikers WHERE id = ?', [$doel['id']]);
            if ($huidig['rol'] === 'beheerder' && ($rol !== 'beheerder' || !$actief)) {
                $overig = (int)eenRij("SELECT COUNT(*) AS n FROM kull_gebruikers WHERE rol = 'beheerder' AND actief = 1 AND id <> ?", [$doel['id']])['n'];
                if ($overig === 0) {
                    throw new ApiFout('Er moet minstens één actieve beheerder overblijven.');
                }
            }
            $versie = (int)$huidig['sessie_versie'] + (($rol !== $huidig['rol'] || $actief !== (bool)$huidig['actief']) ? 1 : 0);
            voerUit(
                'UPDATE kull_gebruikers SET naam = ?, rol = ?, actief = ?, sessie_versie = ? WHERE id = ?',
                [$gebruikersnaam, $rol, $actief ? 1 : 0, $versie, $doel['id']]
            );
            stopSchrijven(true);
        } catch (Throwable $e) {
            stopSchrijven(false);
            throw $e;
        }
        logGebeurtenis((int)$beheerder['id'], 'gebruiker_gewijzigd', "Gebruiker {$doel['email']}: rol $rol, " . ($actief ? 'actief' : 'geblokkeerd'));
        antwoord(['ok' => true]);

    case 'gebruiker_herstel':
        $beheerder = vereisRol(['beheerder']);
        $doel = eenRij('SELECT * FROM kull_gebruikers WHERE id = ?', [(int)($in['id'] ?? 0)]);
        if (!$doel) {
            throw new ApiFout('Gebruiker niet gevonden.', 404);
        }
        if ((int)$doel['id'] === (int)$beheerder['id']) {
            throw new ApiFout('Herstel je eigen account niet hier; gebruik "Wachtwoord wijzigen".');
        }
        $uit = ['ok' => true];
        $versie = (int)$doel['sessie_versie'] + 1;
        if (!empty($in['wachtwoord'])) {
            $tijdelijk = tijdelijkWachtwoord();
            voerUit('UPDATE kull_gebruikers SET wachtwoord_hash = ?, moet_wachtwoord_wijzigen = 1 WHERE id = ?', [password_hash($tijdelijk, PASSWORD_DEFAULT), $doel['id']]);
            $uit['tijdelijk_wachtwoord'] = $tijdelijk;
            logGebeurtenis((int)$beheerder['id'], 'wachtwoord_hersteld', "Tijdelijk wachtwoord voor {$doel['email']}");
        }
        if (!empty($in['tweestaps'])) {
            voerUit('UPDATE kull_gebruikers SET totp_geheim = NULL, totp_laatste_stap = 0 WHERE id = ?', [$doel['id']]);
            logGebeurtenis((int)$beheerder['id'], 'tweestaps_hersteld', "Authenticator-app ontkoppeld voor {$doel['email']}");
        }
        voerUit('UPDATE kull_gebruikers SET sessie_versie = ? WHERE id = ?', [$versie, $doel['id']]);
        voerUit('DELETE FROM kull_pogingen WHERE sleutel = ?', ['account:' . $doel['email']]);
        antwoord($uit);

    case 'gebeurtenissen':
        vereisRol(['beheerder']);
        $rijen = alleRijen(
            'SELECT e.tijd, e.soort, e.omschrijving, e.ip, g.naam, v.naam AS verwijderd_naam FROM kull_gebeurtenissen e
             LEFT JOIN kull_gebruikers g ON g.id = e.gebruiker_id
             LEFT JOIN kull_verwijderde_gebruikers v ON v.id = e.gebruiker_id ORDER BY e.id DESC LIMIT 200'
        );
        antwoord(['gebeurtenissen' => array_map(fn ($r) => [
            'tijd' => gmdate('c', (int)$r['tijd']),
            'soort' => $r['soort'],
            'omschrijving' => $r['omschrijving'],
            'ip' => $r['ip'],
            'naam' => $r['naam'] ?? ($r['verwijderd_naam'] !== null ? $r['verwijderd_naam'] . ' (verwijderd)' : null),
        ], $rijen)]);

    // W-020: alleen de beheerder verwijdert een gebruiker; niet zichzelf en
    // niet de laatste actieve beheerder (zelfde regels als bij blokkeren).
    case 'gebruiker_verwijderen':
        $beheerder = vereisRol(['beheerder']);
        $id = $in['id'] ?? null;
        if (!is_int($id)) {
            throw new ApiFout('Ongeldige gegevens.');
        }
        if ($id === (int)$beheerder['id']) {
            throw new ApiFout('Je kunt je eigen account niet verwijderen.');
        }
        startSchrijven();
        try {
            $doel = eenRij('SELECT * FROM kull_gebruikers WHERE id = ?', [$id]);
            if (!$doel) {
                throw new ApiFout('Gebruiker niet gevonden.', 404);
            }
            if ($doel['rol'] === 'beheerder' && (int)$doel['actief']) {
                $overig = (int)eenRij("SELECT COUNT(*) AS n FROM kull_gebruikers WHERE rol = 'beheerder' AND actief = 1 AND id <> ?", [$id])['n'];
                if ($overig === 0) {
                    throw new ApiFout('Er moet minstens één actieve beheerder overblijven.');
                }
            }
            voerUit('DELETE FROM kull_verwijderde_gebruikers WHERE id = ?', [$id]);
            voerUit('INSERT INTO kull_verwijderde_gebruikers (id, naam, verwijderd_op) VALUES (?, ?, ?)', [$id, $doel['naam'], time()]);
            voerUit('DELETE FROM kull_gebruikers WHERE id = ?', [$id]);
            stopSchrijven(true);
        } catch (Throwable $e) {
            stopSchrijven(false);
            throw $e;
        }
        logGebeurtenis((int)$beheerder['id'], 'gebruiker_verwijderd', "Gebruiker {$doel['naam']} verwijderd");
        antwoord(['ok' => true]);

    // -----------------------------------------------------------------------
    // Wensen (W-006): iedereen mag indienen, alleen beheerders zien ze.
    // -----------------------------------------------------------------------
    case 'wens_indienen':
        $g = vereisIngelogd();
        $tekst = tekstVeld($in, 'tekst', 2000);
        if (mb_strlen($tekst) < 5) {
            throw new ApiFout('Beschrijf je wens in ten minste een paar woorden.');
        }
        $recent = (int)eenRij('SELECT COUNT(*) AS n FROM kull_wensen WHERE gebruiker_id = ? AND tijd >= ?', [$g['id'], time() - 86400])['n'];
        if ($recent >= MAX_WENSEN_PER_DAG) {
            throw new ApiFout('Je hebt vandaag al veel wensen ingediend. Probeer het morgen opnieuw.', 429);
        }
        voerUit('INSERT INTO kull_wensen (tijd, gebruiker_id, naam, tekst, status) VALUES (?, ?, ?, ?, ?)', [time(), $g['id'], $g['naam'], $tekst, 'nieuw']);
        logGebeurtenis((int)$g['id'], 'wens', 'Wens ingediend');
        antwoord(['ok' => true]);

    case 'wensen':
        vereisRol(['beheerder']);
        $rijen = alleRijen('SELECT id, tijd, naam, tekst, status FROM kull_wensen ORDER BY id DESC LIMIT 300');
        antwoord(['wensen' => array_map(fn ($r) => [
            'id' => (int)$r['id'],
            'tijd' => gmdate('c', (int)$r['tijd']),
            'naam' => $r['naam'],
            'tekst' => $r['tekst'],
            'status' => $r['status'],
        ], $rijen)]);

    case 'wens_status':
        $g = vereisRol(['beheerder']);
        $status = tekstVeld($in, 'status', 20);
        $id = $in['id'] ?? null;
        if (!is_int($id) || !in_array($status, WENS_STATUSSEN, true)) {
            throw new ApiFout('Ongeldige gegevens.');
        }
        if (!eenRij('SELECT id FROM kull_wensen WHERE id = ?', [$id])) {
            throw new ApiFout('Deze wens bestaat niet.', 404);
        }
        voerUit('UPDATE kull_wensen SET status = ?, gewijzigd_op = ? WHERE id = ?', [$status, time(), $id]);
        antwoord(['ok' => true]);
}
