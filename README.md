# WhatsApp Baileys API Server

This project serves as a server for interfacing with the WhatsApp Baileys API.

## Baileys 7 / LID

Individual recipients informed by phone number are validated with `onWhatsApp()` and resolved to their LID JID before sending text, media or documents. Group JIDs and LID JIDs already informed by the caller are preserved. If LID resolution is unavailable, the service falls back to the phone-number JID.

Before deploying an upgrade, back up the persistent `auth_info_baileys` volume. The existing session may migrate automatically, but be prepared to pair the WhatsApp account again by QR code if the session is rejected.
