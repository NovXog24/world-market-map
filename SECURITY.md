# Security

## How it is built

- **This computer only.** The server listens on `127.0.0.1`. There is no setting to open it to a network. Do not put it behind a tunnel or a public proxy; it has no sign-in, because it needs none here.
- **Other websites are refused.** It checks the `Host` header (against DNS rebinding) and `Sec-Fetch-Site`, and sends no cross-origin permission.
- **Read only.** It answers GET and HEAD. Nothing sent by a browser is saved.
- **No paths from the web.** Page files are loaded into memory at start. A web address is never turned into a file name.
- **Nothing from outside in the page.** All scripts are in this repository. A strict content security policy blocks everything else, and names from outside services are escaped before they are shown.
- **Fixed packages.** `requirements.lock` holds exact versions and SHA-256 checksums. The start files install ready-made builds only and refuse anything that does not match.
- **Its own folder.** The program writes to `.cache` and `.venv` inside this folder and nowhere else. It asks for no administrator rights.
- **No secrets.** There is no account, key or password to lose.

## Where it connects

`query1.finance.yahoo.com`, `query2.finance.yahoo.com`, `fc.yahoo.com`, `finance.yahoo.com`, and in Europe `consent.yahoo.com` and `guce.yahoo.com` (all through yfinance), `api.coingecko.com`, `api.worldbank.org`, `open.er-api.com`. The first start also downloads packages from `pypi.org` and `files.pythonhosted.org`.

## What was checked

On 24 December 2026: 21 automatic tests, including wrong host names, requests from other websites, writing, and files outside the page folder. A browser test (`tests/hostile_names.js`) replaced every name the outside services send with hostile HTML; none of it ran in any view.

## Report a problem

Please use **Report a vulnerability** on the Security tab of this repository. That message is private. Do not open a public issue for a security problem.
