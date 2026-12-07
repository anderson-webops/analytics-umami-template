# Session location map

Sessions reuse the city, subdivision and country already available in the
restricted session list. Map dots summarize the visible page and use public city
centers rounded to two decimal places. A city without an unambiguous catalog
match is omitted from the map and remains available in the table. This feature
does not collect device coordinates, retain IPs or send session data to a
geocoder. The static catalog is fetched only when the map opens.

Source: [GeoNames](https://www.geonames.org/export/), licensed
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Adapted by keeping
city names, converted subdivision codes and rounded coordinates. The December
7, 2026 snapshot uses the following files from the GeoNames export dump:

| Input                  | SHA-256                                                            |
| ---------------------- | ------------------------------------------------------------------ |
| `cities5000.zip`       | `cee3f1264663dddf767b0e700b0562e23e60ee600cd3d58d47f35d8955ee62a1` |
| `admin1CodesASCII.txt` | `2e4867f5397acb056ea26377601b57af37cb4c81399770225018e9e439e91ad3` |

After reviewing refreshed inputs, extract the city TSV and run
`node scripts/build-city-centers.mjs cities5000.txt admin1CodesASCII.txt`.
The generated catalog is shipped with the release, without a build-time
network dependency.
