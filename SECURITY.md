# Security policy

## Supported versions

| Version | Supported |
|---|---|
| 0.19.x | Yes |
| Older | No |

Only the latest minor release receives security fixes. Upgrade before reporting.

## Reporting a vulnerability

Do not open a public issue for a security problem.

Report it privately through [GitHub security advisories](https://github.com/thzero/library_common_service/security/advisories/new). Include:

- the version of `@thzero/library_common_service` affected
- a description of the problem and its impact
- steps or code to reproduce it

You should get an acknowledgment within 7 days. Once a fix is released the advisory is published with credit to the reporter, unless you ask otherwise.

## Deployment notes

- This package holds the abstract base services. It has no network, storage or crypto code of its own; the security behavior comes from the config, logger and validation services an app plugs in.
- `BaseValidationService.check` accepts every value. Inject a real validation service before trusting validated input.
- Keep it on the same minor version as `library_common`.
