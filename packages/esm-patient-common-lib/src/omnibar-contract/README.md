# Omnibar provider contract

Everything an app needs to add results to the O3 omnibar: the types, `withProviderBoundary`, and the helpers the host uses too. The full contract is in the omnibar repo, `docs/design/omnibar-provider-contract.md`.

**Import from `@openmrs/esm-patient-common-lib`; bump only with the host.**

- Import what you need from `@openmrs/esm-patient-common-lib` instead of keeping your own copy of this folder. Don't edit this folder. Fix the original in esm-omnibar-app and sync it here.
- It imports only `react`, `react-i18next` and `@openmrs/esm-framework`, so it needs no new dependency.
- Declare the contract you were built against in your provider's `routes.json` meta: `"contract": 1`. A host that supports a lower major version won't mount your provider.
- The version changes only when the omnibar host changes it. New optional fields keep the same number, so a provider must work without them.

**Query results views.** The folder also has the types for views in `omnibar-query-results-slot` (`OmnibarViewProps`, `OmnibarViewMeta`) and `withViewBoundary`. An app built against a release of the library from before they were added needs to update it to write a view.
