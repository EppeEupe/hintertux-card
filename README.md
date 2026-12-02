# Hintertux Card

Eén Home Assistant-dashboardkaart voor een wintersportvakantie in Hintertux:

- **Webcams** — de feratel-camera's van de Hintertuxer Gletscher in een loop (Gefrorene Wand, Tuxer Fernerhaus, Rastkogel, Sommerberg), met naamlabel. **Swipe** links/rechts voor een andere camera.
- **Aftellen** — "Nog 32 dagen", "Morgen vertrek!", "Op wintersport", …
- **Sneeuw & temperatuur** — sneeuwhoogte en temperatuur op vier hoogtes.
- **Verwachte sneeuwval** — komende 7 en 16 dagen, eerste sneeuwdag en een grafiek van 16 dagen (sneeuwval + temperatuur, je vakantie gemarkeerd). Tik op een dag voor de details.

Geen andere kaarten, sensoren of YAML-pakketten nodig: de kaart haalt de webcambeelden en het weer zelf op. Werkt met elk thema, licht en donker. Tekst in het Nederlands of Engels (volgt je Home Assistant-taal).

## Installeren via HACS

1. Open **HACS** in Home Assistant.
2. Rechtsboven **⋮ → Aangepaste repositories** (*Custom repositories*).
3. Repository: `https://github.com/EppeEupe/hintertux-card`, type: **Dashboard**. Klik **Toevoegen**.
4. Zoek **Hintertux Card** in HACS, open hem en klik **Downloaden**.
5. Herlaad de pagina (of de app) als HACS daarom vraagt.

<details>
<summary>Handmatig installeren (zonder HACS)</summary>

1. Zet `hintertux-card.js` in je Home Assistant-map `config/www/`.
2. **Instellingen → Dashboards → ⋮ → Bronnen → Bron toevoegen**: URL `/local/hintertux-card.js`, type **JavaScript-module**.
3. Herlaad de pagina.
</details>

## Gebruiken

Dashboard bewerken → **Kaart toevoegen** → zoek *Hintertux Card*, of plak in de YAML-editor:

```yaml
type: custom:hintertux-card
departure: "2027-01-03"
return: "2027-01-10"
destination: Hintertux
```

Zet datums tussen aanhalingstekens.

### Opties

| Optie | Standaard | Wat het doet |
|---|---|---|
| `departure` | – | Vertrekdatum (`"JJJJ-MM-DD"`). Zonder datum geen aftellen. |
| `return` | – | Terugreisdatum. Tussen vertrek en terugreis: "Op wintersport"; daarna "Weer thuis". |
| `destination` | – | Tekst onder het aftellen, bijv. `Hotel Alpenrose, Hintertux`. |
| `title` | – | Titel boven de kaart. |
| `plain` | `false` | `true`: geen eigen achtergrond en rand, handig in een pop-up. |
| `start_cam` | eerste cam | Camera om mee te beginnen, bijv. `5553`. |
| `max_seconds` | hele clip (~50 s) | Maximaal zoveel seconden per camera. |
| `cams` | 4 Hintertux-cams | Eigen lijst feratel-camera's (zie hieronder). |
| `snow_points` | 4 Hintertux-hoogtes | Eigen punten voor de sneeuwtabel (zie hieronder). |
| `forecast_point` | Tuxer Fernerhaus | Welk punt de sneeuwverwachting gebruikt: naam of nummer (0 = eerste). |
| `show_webcam`, `show_countdown`, `show_snow`, `show_forecast` | `true` | Zet een onderdeel uit met `false`. |
| `language` | taal van HA | `nl` of `en`. |

### In een Bubble Card-pop-up

```yaml
type: vertical-stack
cards:
  - type: custom:bubble-card
    card_type: pop-up
    hash: "#hintertux"
    name: Hintertux
  - type: custom:hintertux-card
    plain: true
    departure: "2027-01-03"
    return: "2027-01-10"
    destination: Hintertux
```

### Andere camera's of een ander skigebied

Elke feratel-webcam heeft een nummer: dat staat in de link van de feratel-speler (`…/webtv/?cam=5553`). Voorbeeld:

```yaml
type: custom:hintertux-card
cams:
  - id: 5552
    name: Gefrorene Wand
    elevation: 3250
  - id: 5553
    name: Tuxer Fernerhaus
    elevation: 2660
snow_points:
  - name: Gletscher
    latitude: 47.07
    longitude: 11.68
    elevation: 3250
  - name: Dorp
    latitude: 47.106
    longitude: 11.681
    elevation: 1500
```

## Goed om te weten

- feratel heeft geen livestream: de kaart speelt steeds de nieuwste clip van ~50 seconden. Zo'n clip is ongeveer **40 MB** en wordt niet bewaard, dus elke wissel kost data. De kaart speelt en downloadt alleen zolang hij in beeld is (niet in een gesloten pop-up, een andere view of met het scherm uit). Op mobiele data: overweeg `max_seconds` of minder camera's.
- Sneeuwhoogte en verwachting zijn modelwaarden van Open-Meteo, geen gemeten pistewaarden. Ze worden elk halfuur ververst.

## Bronnen en rechten

- Webcambeelden: [feratel](https://www.feratel.com/) en de Hintertuxer Gletscher. De kaart speelt de openbare clips uit de feratel-speler af. Alle rechten op de beelden liggen bij de eigenaars.
- Weerdata: [Open-Meteo.com](https://open-meteo.com/) (CC BY 4.0), gratis voor niet-commercieel gebruik.
- Deze kaart is niet verbonden aan feratel, de Hintertuxer Gletscher of Open-Meteo.

---

**English:** a single Home Assistant card for a ski holiday in Hintertux: a swipeable loop of the feratel webcams, a countdown to departure, snow depth and temperature at four elevations and a 16-day snowfall forecast (Open-Meteo). Install through HACS as a custom repository (type *Dashboard*), then add `type: custom:hintertux-card` with `departure`/`return` dates. All options are in the table above; the card follows your Home Assistant language (`nl`/`en`).

Licence: MIT.
