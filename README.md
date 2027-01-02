> **Aktueller Stand 3.4s:** Jakobsstein (bisher Dorfbahn St. Jakob) – Umbenennung ohne neue Anlage oder neues Personal, Kartenkorrektur 8a enthalten. [START-HIER-3.4s.txt](START-HIER-3.4s.txt).

> **Aktueller Stand 3.4r:** Piste 8a Steineralm, Anschluss Piste 11, Kartenbezeichnung Dorfbahn. [START-HIER-3.4r.txt](START-HIER-3.4r.txt).

> **Aktueller Stand 3.4q:** Dorfbahn St. Jakob, Pistenplan 11b / Seppl’s Gaudi, sechs neue Festangestellte, Personalfahrt mit Vorrang, Betriebs- und Verbindungsplanung. [START-HIER-3.4q.txt](START-HIER-3.4q.txt).

> **Aktueller Stand 3.4p:** Tagesplanung: reguläre Liftöffnungszeiten ohne fälschliche Pistensperrung; mehrere Prognosefenster auch für Pisten. [START-HIER-3.4p.txt](START-HIER-3.4p.txt).

> **Aktueller Stand 3.4l:** Durchgängiges Viertelstunden-Windmodell, manuelle Anlagenaufträge, kompakteres Funkbuch, korrigierter Begrüßungstext und getrennte Verbindungsdiagnose. Edge Function operations neu deployen; keine neue SQL-Migration. [START-HIER-3.4l.txt](START-HIER-3.4l.txt).

> **Aktueller Stand 3.4k:** 14-Uhr-Regel, maximal 30 Minuten Wetterunterbrechung mit FBM auf der Strecke bis zur vorgesehenen Garagierung, höchstens eine erneute Beschickung, getrennte Abstellphasen und Wetterbereitschaft, Winddiagramm und zeitlich begrenzte Betriebsempfehlungen. Edge Function operations neu deployen; keine neue SQL-Migration. [START-HIER-3.4k.txt](START-HIER-3.4k.txt).

> **Aktueller Stand 3.4j:** Eigener Funkbuch-Reiter für den Pisten- und Rettungsdienst. Routineaufträge werden aus den wichtigen Meldungen und der Betriebszentrale ausgefiltert; Rettungseinsätze und sicherheitskritische Meldungen bleiben sichtbar. Aktuellster Pistenplan enthalten. Keine neue SQL-Migration und kein Edge-Deployment.

> **Aktueller Stand 3.4h:** Automatische Öffnungsempfehlung für Piste 2b und gemeinsame Bewertung mit Piste 2, 4 und Kaiserfelshütte. Keine SQL-Migration.

> **Aktueller Stand 3.4g:** Vollständiges Projektpaket auf Basis 3.4f. Piste 2b heißt Kaiserfelsabfahrt; überflüssiger Schwierigkeitsmarker entfernt. [START-HIER-3.4g.txt](START-HIER-3.4g.txt). Keine neue SQL-Migration.

# Skigebietsplattform – GitHub Pages + Supabase

Starterprojekt mit drei Bereichen:
- `map.html`: interaktiver SVG-Pistenplan
- `status.html`: öffentliche Statustafel
- `admin.html`: Admin-Anmeldung und Verwaltung

## 1. Supabase einrichten
1. Erstelle ein Projekt unter https://supabase.com/.
2. Öffne **Project Settings → API** und kopiere Project URL und anon/public key.
3. Trage beide Werte in `js/config.js` ein.
4. Öffne den SQL Editor in Supabase und führe `supabase/schema.sql` vollständig aus.
5. Lege unter **Authentication → Users** deinen Benutzer mit E-Mail und Passwort an.
6. Kopiere die UUID dieses Benutzers und füge sie im SQL Editor ein:

   ```sql
   insert into public.admin_users (user_id)
   values ('DEINE-USER-UUID');
   ```

   Nur diese UUID erhält Schreibrechte. Die öffentliche anon-Verbindung darf Daten lesen, aber nicht ändern.

## 2. Auf GitHub Pages veröffentlichen
1. Erstelle ein GitHub-Repository, z. B. `skigebiet`.
2. Lade den Inhalt dieses Ordners in das Repository hoch (nicht den ZIP-Ordner selbst).
3. Öffne **Settings → Pages**.
4. Wähle **Deploy from a branch**, Branch `main`, Ordner `/ (root)`.
5. Nach der Veröffentlichung sind die Seiten typischerweise unter diesen Adressen erreichbar:
   - `https://DEINNAME.github.io/skigebiet/map.html`
   - `https://DEINNAME.github.io/skigebiet/status.html`
   - `https://DEINNAME.github.io/skigebiet/admin.html`

## 3. Einbetten
Pistenplan:
```html
<iframe src="https://DEINNAME.github.io/skigebiet/map.html"
        width="100%" height="700" style="border:0" loading="lazy"></iframe>
```

Statustafel:
```html
<iframe src="https://DEINNAME.github.io/skigebiet/status.html"
        width="100%" height="650" style="border:0" loading="lazy"></iframe>
```

## 4. Erste Inhalte
Nach dem Einrichten kannst du dich unter `admin.html` anmelden und Lifte, Pisten, Hütten und Angebote anlegen.
Die SVG-Karte enthält zunächst beispielhafte Elemente. Für eine echte Karte müssen deren SVG-Pfade und Element-IDs an den Grundriss deines fiktiven Skigebiets angepasst werden.

## Sicherheit
- Niemals den `service_role`-Key in diese Website eintragen.
- Nur den `anon`/publishable Key in `js/config.js` verwenden.
- Adminrechte werden serverseitig durch RLS und `admin_users` geprüft.
- GitHub Pages ist öffentlich. `admin.html` darf öffentlich erreichbar sein; ohne Anmeldung und Admin-UUID sind keine Änderungen möglich.
