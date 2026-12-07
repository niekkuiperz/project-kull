"""W-025: sessie verloopt na inactiviteit; nagaan telt niet als activiteit.

Gebruik (met een LEGE testdatabase en 'sessie_inactief' => 4 in de configuratie):
    KULL_CONFIG=/pad/naar/sessie-config.php php -S 127.0.0.1:8797 -t .
    python3 tests/sessie_test.py http://127.0.0.1:8797/api/index.php
"""

import base64
import hashlib
import hmac
import http.cookiejar
import json
import struct
import sys
import time
import urllib.error
import urllib.request

BASIS = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8797/api/index.php'
resultaten = []


def totp(geheim):
    sleutel = base64.b32decode(geheim + '=' * (-len(geheim) % 8))
    h = hmac.new(sleutel, struct.pack('>Q', int(time.time()) // 30), hashlib.sha1).digest()
    o = h[19] & 15
    return '%06d' % ((struct.unpack('>I', h[o:o + 4])[0] & 0x7FFFFFFF) % 1000000)


class Client:
    def __init__(self):
        self.opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
        self.csrf = None

    def get(self, actie):
        return self._doe(urllib.request.Request(f'{BASIS}?actie={actie}'))

    def post(self, actie, data=None):
        req = urllib.request.Request(f'{BASIS}?actie={actie}', data=json.dumps(data or {}).encode(), method='POST')
        req.add_header('Content-Type', 'application/json')
        req.add_header('X-CSRF', self.csrf or '')
        return self._doe(req)

    def _doe(self, req):
        try:
            with self.opener.open(req) as r:
                s, b = r.status, json.loads(r.read())
        except urllib.error.HTTPError as e:
            s, b = e.code, json.loads(e.read() or b'{}')
        if isinstance(b, dict) and b.get('csrf'):
            self.csrf = b['csrf']
        return s, b


def check(naam, voorwaarde, info=''):
    resultaten.append(bool(voorwaarde))
    print(('OK   ' if voorwaarde else 'FOUT ') + naam + ('' if voorwaarde else f'  -> {info}'))


c = Client()
c.get('sessie')
c.post('installeren', {'code': 'geheim-install-123', 'naam': 'Beheer', 'email': 'beheer@test.nl', 'wachtwoord': 'een lang wachtwoord 1'})
s, r = c.post('totp_start')
s, r = c.post('totp_bevestigen', {'code': totp(r['geheim'])})
check('W-025: ingelogd', s == 200 and r['stap'] == 'klaar', r)
s, r = c.get('sessie_status')
check('W-025: sessie_status meldt ingelogd', s == 200 and r['ingelogd'] is True, r)
for _ in range(4):
    time.sleep(2)
    c.get('sessie')
s, r = c.get('sessie_status')
check('W-025: activiteit binnen de grens houdt de sessie geldig', r.get('ingelogd') is True, r)
for _ in range(6):
    time.sleep(1)
    s, r = c.get('sessie_status')
check('W-025: alleen nagaan of de sessie geldig is, verlengt hem niet', r.get('ingelogd') is False, r)
s, r = c.get('laad')
check('W-025: na verlopen geen toegang tot de gegevens', s == 401, r)

print(f'\n{sum(resultaten)} van {len(resultaten)} controles geslaagd')
sys.exit(0 if all(resultaten) else 1)
