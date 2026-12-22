# AI Call Cloud

AI Call Cloud je hybridná aplikácia:

- statický frontend na GitHub Pages,
- samostatný Node.js backend s Twilio,
- SQLite databáza,
- lokálna slovenská AI logika,
- voliteľná OpenAI-kompatibilná AI služba,
- povinný súhlas a denný limit pre reálne hovory.

Frontend zostáva bezpečný simulátor aj bez backendu. Reálne telefonovanie sa aktivuje iba po dôslednej konfigurácii backendu a Twilio účtu.

## Náklady

Realne telefonovanie má náklady. Twilio trial alebo platený Twilio účet môže účtovať:

- cenu prijatého slovenského čísla,
- cenu odchádzajúceho hovoru za minútu,
- Twilio AI/ML a STT/TTS využitie, ak ho účet poskytuje,
- hosting backendu mimo GitHub Pages.

OpenAI alebo iná AI služba sa účtuje podľa svojho samostatného cenového modelu. Lokálny režim AI je bezplatný. GitHub Pages a SQLite hosting môžu byť v bezplatných trial/tier režimoch, ale limity sa líšia podľa poskytovateľa.

## Lokálne spustenie

Frontend:

```bash
python3 -m http.server 8080
```

Backend:

```bash
npm install
cp .env.example .env
npm start
```

Backend štandardne počúva na porte `3000`. Upravte `.env` podľa `.env.example`.

## Nastavenie Twilio

1. Vytvorte Twilio účet a overte účet.
2. Získajte `TWILIO_ACCOUNT_SID` a `TWILIO_AUTH_TOKEN`.
3. Kúpte Twilio hlasové číslo alebo aktivujte overené odchádzajúce voice číslo.
4. Overte odchádzajúce a prichádzajúce čísla na Twilio trial účte.
5. Nastavte `TWILIO_FROM_NUMBER` vo formáte E.164, napríklad `+421...`.
6. Pre Slovensko overte, či Twilio účet a vozový číslo povoľujú E.164 slovenské hovory.

Webhooky backendu:

- Answer: `/webhooks/twilio/answer`
- Conversational Gather: `/webhooks/twilio/gather`
- Stav hovoru: `/webhooks/twilio/status`

Backend si generuje answer URL automaticky z `PUBLIC_BASE_URL`.

`PUBLIC_BASE_URL` musí byť verejná HTTPS adresa backendu bez lomítka na konci.
Twilio webhooky overujú X-Twilio-Signature.

## Voliteľné AI API

Lokálny systém pravidiel funguje bez API kľúča. Pre lepšiu konverzáciu nastavte OpenAI-kompatibilné endpoint premenné:

```text
AI_API_URL=https://provider.example/v1/chat/completions
AI_API_KEY=server-only-key
AI_MODEL=provider-model-name
```

Kľúč sa ukladajú len do backendových environment premenných, nikdy do `script.js` alebo GitHub Pages.

## Nasadenie backendu na Render

Projekt obsahuje `Dockerfile` a `render.yaml`.

1. Nahrajte repozitár na GitHub.
2. V Renderi vytvorte Blueprint z repozitára.
3. Nastavte environment premenné.
4. Nastavte persistent disk `/data` pre SQLite databázu.
5. Po nasadení skopírujte HTTPS URL ako `PUBLIC_BASE_URL`.
6. Nastavte `ALLOWED_ORIGIN` na presnú GitHub Pages URL.

Backend bez Twilio premenných ostane v bezpečnom stave a neuskutoční skutočné hovory.

## GitHub Pages

1. Nahrajte súbory vetvy `main`.
2. Otvorte **Settings → Pages**.
3. Nastavte `Deploy from a branch`.
4. Vyberte `main` a `/ (root)`.
5. Dashboard sa objaví na GitHub Pages URL.

Frontend reálne hovory smie používať iba backend URL a admin token, ktorý používateľ zadá ručne. Admin token sa neukladá do repozitára ani LocalStorage. Backend URL sa môže uložiť lokálne.

## Bezpečnostné pravidlá

- Žiadne hovory bez uloženého súhlasu.
- Len slovenské čísla vo formáte `+421` a deväť číslic po predvoľbe.
- Denný limit hovorov cez `DAILY_CALL_LIMIT`.
- Maximálny čas cez `MAX_CALL_SECONDS`.
- Okamžitý stop cez API alebo dashboard.
- Twilio webhooky sú overované podpisom.
- Hovor informuje príjemcu o automatizovanom AI.
- Žiadny spoofing alebo obchádanie telekomunikačných pravidiel.
- API kľúče patria iba serveru.

## REST API

Všetky `/api` zápisové a administračné endpointy používajú header:

```text
X-Admin-Token: <ADMIN_API_TOKEN>
```

- `GET /api/health` — stav backendu
- `POST /api/contacts` — uloženie overeného súhlasu
- `POST /api/calls` — vytvorenie hovoru
- `GET /api/calls` — história
- `POST /api/calls/:id/end` — ukončenie hovoru
