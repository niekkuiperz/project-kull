<?php
// Kopieer dit bestand naar kull-config.php in de map BOVEN de webroot
// (bij Plesk: naast httpdocs) en vul het in. Alleen als dat bij je hoster
// niet kan: api/config.php. Zet het ingevulde bestand NOOIT in GitHub.
// Gebruik in de waarden geen aanhalingsteken (') en geen backslash.

return [
    // Database. MySQL (bij vrijwel elke Nederlandse webhoster):
    'db_dsn' => 'mysql:host=localhost;dbname=NAAM_VAN_DE_DATABASE;charset=utf8mb4',
    'db_gebruiker' => 'GEBRUIKERSNAAM_VAN_DE_DATABASE',
    'db_wachtwoord' => 'WACHTWOORD_VAN_DE_DATABASE',
    // Of SQLite (geen database aanmaken nodig; het bestand komt in api/data/):
    // 'db_dsn' => 'sqlite:' . __DIR__ . '/data/kull.sqlite',

    // Lange willekeurige tekst (minstens 32 tekens), bijvoorbeeld uit je
    // wachtwoordbeheerder. Hiermee worden de geheimen van de authenticator-apps
    // versleuteld. Bewaar hem ook in je wachtwoordbeheerder: gaat hij verloren,
    // dan moet iedereen de app opnieuw koppelen.
    'sleutel' => 'VERVANG_DOOR_EEN_LANGE_WILLEKEURIGE_TEKST',

    // Eenmalige code (minstens 12 tekens) om de eerste beheerder aan te maken. Na de installatie
    // mag je hem laten staan; hij werkt alleen zolang er nog geen gebruikers zijn.
    'installatie_code' => 'VERVANG_DOOR_EEN_EIGEN_CODE',

    // Alleen op true zetten als de app ondanks https meldt dat inloggen alleen
    // via een beveiligde verbinding kan. Dat gebeurt bij hosters die https
    // afhandelen in een proxy vóór de webserver.
    'achter_proxy' => false,

    // Naam die in de authenticator-app verschijnt.
    'app_naam' => 'Project Kull',

    // Alleen voor de testomgeving (zie README, Testomgeving): zet beide aan.
    // Een site waarvan het adres met test. begint, start alleen met
    // 'omgeving' => 'test'; met 'hosts' draait de app alleen op die adressen.
    // 'omgeving' => 'test',
    // 'hosts' => ['test.jouwdomein.nl'],
];
