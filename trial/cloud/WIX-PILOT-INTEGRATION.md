# Handos Prospecting S · React integration

The Wix Studio 2 design at revision 67a961e and its React patch target the original prospecting-studio baseline b01b3ec. The local port preserves the newer assistant and its tests. No Wix runtime, sample tenant, billing, or delivery integration is included.

| Workspace feature          | Implementation                                                                                                                                                                                                             |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Access and company profile | /signup, /login, /workspace and /profile retain the Worker session and owner checks.                                                                                                                                       |
| Assistant                  | The imported prompt and profile chips use /plan. Apply a proposal before confirming /search. The directory fallback uses pilot-criteria.ts. Questions, workspace shortcuts and local rewrite tools remain available.       |
| Board                      | Search, exclusions, contact filters and sorting feed list, map and split views. Leaflet uses numeric coordinates and opens records by lead ID. Registry results stay in list view. Saved searches use /filter and /forget. |
| Lead drawer                | /assess supplies evidence and uncertainty for analyzed matches. Scores measure fit only. /manual, /update and /bulk preserve lead identity, draft overrides and enrollment checks.                                         |
| Campaigns and sequences    | /create, /sequence, /run and /event retain the three A/B steps, merge fields, suppression rules and simulated activity. The writing companion can rewrite locally, undo or restore a saved template.                       |
| Analytics                  | The date and campaign filters use workspace events. Results represent simulated activity.                                                                                                                                  |

See [local setup](../../README.md) and [verification](REVIEW.md). Use http://localhost:8792 for review. Browser checks create fictional accounts only in the local simulator.
