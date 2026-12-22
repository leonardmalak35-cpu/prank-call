# AI Call Cloud

Bezpečný, moderný simulátor AI hlasových hovorov v čistom HTML, CSS a JavaScripte.

## Funkcie

- Dashboard so simuláciami, celkovým časom a poslednou AI
- Výber dostupného systémového hlasu a nastavenie rýchlosti reči
- Rozhlasová súťaž, doručovacia služba, vtipný rozhovor, vesmírna správa a vlastný scenár
- Lokálne AI reakcie na textové odpovede
- Voliteľné rozpoznávanie reči pomocou Web Speech Recognition
- Simulovaný prichádzajúci hovor, časovač, opakovanie a ukončenie
- Generátor identifikátorov vo formáte `DEMO-SK-XXXX`
- LocalStorage pre nastavenia a históriu
- Responzívny dizajn pre počítače, tablety a telefóny

## Spustenie lokálne

Otvorte `index.html` priamo alebo spustite jednoduchý lokálny server:

```bash
python3 -m http.server 8080
```

Potom navštívte `http://localhost:8080`.

## Publikovanie cez GitHub Pages

1. Nahrajte všetky súbory do vetvy `main` repozitára.
2. Otvorte **Settings** → **Pages**.
3. V časti **Build and deployment** nastavte **Source** na `Deploy from a branch`.
4. Vyberte vetvu `main` a priečinok `/ (root)`.
5. Kliknite na **Save**.
6. Po nasadení použite URL zobrazenej v časti GitHub Pages.

Pre tento projekt nie je potrebný backend ani build proces.

## Bezpečnosť

Aplikácia nikdy nevolá skutočné telefónne čísla, neodosiela odpovede na server a negeneruje reálne telefonické kontakty. Demo identifikátory nie sú telefónne čísla. Mikrofón sa aktivuje iba explicitným kliknutím používateľa.
