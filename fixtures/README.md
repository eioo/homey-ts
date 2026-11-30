# Discovery fixtures

The manifest currently lists synthetic data only. It does not establish required fields, actual values, status codes, or any firmware contract. Review every proposed regression fixture manually before copying it out of `.probe/`. Never commit raw captures, capture metadata, or the fixture seed. Prefer minimal synthetic reproductions; even redacted payloads can reveal device counts, relationships and combinations of capabilities.
